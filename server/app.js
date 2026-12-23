// Ticketing System API — Express + PostgreSQL.
// Exposes a full read snapshot at GET /api/state plus mutation endpoints.
// Hardened with helmet, compression, a CORS allow-list, sessions, rate limits,
// CSRF double-submit tokens, Cloudflare Turnstile and Stripe (test) checkout —
// modeled on the kkrgenai security stack.
import "dotenv/config";
import crypto from "node:crypto";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import compression from "compression";
import cookieParser from "cookie-parser";
import session from "express-session";
import pgSession from "connect-pg-simple";
import { pool, query, transact } from "./db/pool.js";
import { reserveTicketReferences, upgradeTicketsInTransaction } from "./db/ticket-references.js";
import { reserveOrderReference, upgradeOrderReferences } from "./db/order-references.js";
import * as csrf from "./security/csrf.js";
import { globalLimiter, strictLimiter, checkinLimiter, doorUnlockLimiter } from "./security/rate-limit.js";
import { requireTurnstile } from "./security/turnstile.js";
import { accounts, accountRoute, currentUser, demoSignInEnabled, hashAccountPassword } from "./security/accounts.js";
import { newPasswordProblem } from "../src/lib/password.js";
import { validContactPhone } from "../src/lib/contactPhone.js";
import { MAX_DESCRIPTION_LENGTH, MAX_NAME_LENGTH, validEventDate, validInteger, validPromoCode, validSlug, validText, validWebsite } from "../src/lib/formValidation.js";
import { stripe, stripeEnabled } from "./security/stripe.js";
import {
  encryptionReady, encryptSecret, decryptSecret, maskAccount, DEFAULT_FEE_PERCENT,
  validFeePercent, resolveFeePercent, buildBalance, validateBankDetails,
} from "./security/payouts.js";
import { newBookingAccess, newTicketAccess, bookingDigest, verifyBookingPin, bookingAccessStatus } from "./security/booking-access.js";
import { mailEnabled, publicLink, supportRecipient, validEmail } from "./mail/delivery.js";
import { drainEmailOutbox, initOutbox, queueEmail } from "./mail/outbox.js";
import { parseEventForm, prepareEventCover, saveEventCover } from "./event-covers.js";
import { accountEmail, bookingEmail, bookingRecoveryEmail, contactEmail as contactMessage, eventEmail, organizationEmail, payoutEmail, ticketRecoveryEmail } from "./mail/templates.js";

const isProd = process.env.NODE_ENV === "production";
const isVercel = process.env.VERCEL === "1";
// Split hosting (frontend and API on different origins) needs cross-site
// cookies: SameSite=None + Secure. Single-origin hosting keeps Lax.
const crossSite = process.env.CROSS_SITE === "true";
const cookieSecure = isProd || process.env.NODE_SECURE === "true" || crossSite;
const cookieSameSite = crossSite ? "none" : "lax";
const testPaymentEnabled = !isProd && process.env.ENABLE_TEST_PAYMENT === "true";
const localTestPayment = (req) => testPaymentEnabled && /^(::1|(::ffff:)?127\.0\.0\.1)$/.test(req.ip);
// Demo checkout: an opt-in "book without paying" option that stays available in
// a live/production deployment (unlike ENABLE_TEST_PAYMENT, which is loopback +
// dev only). Orders it creates are marked is_test=true so they stay out of real
// sales figures, but their tickets are fully viewable and admittable so the demo
// experience is complete. Keep it OFF for a real commercial deployment.
const demoCheckoutEnabled = process.env.DEMO_CHECKOUT === "true";
// True where test/demo tickets may be shown, recovered and checked in.
const allowTestTickets = (req) => demoCheckoutEnabled || localTestPayment(req);
if (isProd && !process.env.SESSION_SECRET?.trim()) throw new Error("Set SESSION_SECRET before running in production.");
const app = express();
app.disable("x-powered-by");

// Never serve dotfiles such as .env.
app.use((req, res, next) => (req.url.includes(".env") ? res.status(403).send("Forbidden") : next()));

// Secure headers + response compression.
app.use(helmet({ crossOriginResourcePolicy: false }));
app.use(compression());
app.set("trust proxy", isVercel ? 1 : "loopback");

// CORS allow-list with credentials (needed for the session + CSRF cookie).
const allowed = (process.env.CORS_ORIGINS || "http://localhost:5173,http://127.0.0.1:5173")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);
for (const host of [process.env.VERCEL_URL, process.env.VERCEL_PROJECT_PRODUCTION_URL]) {
  if (isVercel && host) allowed.push(`https://${host}`);
}
// In development Vite may fall back to another port (5174, 5175, …) when 5173 is
// taken, so trust any localhost/127.0.0.1 origin on any port. In production only
// the explicit CORS_ORIGINS list is trusted.
const LOCAL_ORIGIN = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i;
app.use(
  cors({
    credentials: true,
    origin(origin, cb) {
      // Allow non-browser clients (no Origin) and any allow-listed origin.
      if (!origin || allowed.includes(origin)) return cb(null, true);
      if (!isProd && LOCAL_ORIGIN.test(origin)) return cb(null, true);
      return cb(null, false);
    },
  })
);

// ---------- Stripe webhook (BEFORE express.json: needs the raw body) ----------
app.post(
  "/api/stripe/webhook",
  express.raw({ type: "application/json", limit: "1mb" }),
  async (req, res) => {
    const secret = String(process.env.STRIPE_WEBHOOK_SECRET || "").trim();
    if (!stripeEnabled() || !secret)
      return res.status(503).json({ received: false, message: "Webhook not configured" });
    let event;
    try {
      event = stripe.webhooks.constructEvent(req.body, req.headers["stripe-signature"], secret);
    } catch (err) {
      return res.status(400).send(`Webhook signature error: ${err.message}`);
    }
    try {
      if (
        event.type === "checkout.session.completed" ||
        event.type === "checkout.session.async_payment_succeeded"
      ) {
        await recordStripePayment(event.data.object);
      } else if (event.type === "checkout.session.expired" && event.data.object.metadata?.checkout_cart_id) {
        await ensureStripeCheckoutCarts();
        await query("DELETE FROM stripe_checkout_carts WHERE id=$1", [event.data.object.metadata.checkout_cart_id]);
      }
    } catch (err) {
      console.error("stripe webhook handler:", err.message);
      return res.status(500).json({ received: false });
    }
    res.json({ received: true });
  }
);

// ---------- Body parsing, cookies, session ----------
app.use(express.json({ limit: "256kb" }));
app.use(cookieParser());
app.use(
  session({
    store: new (pgSession(session))({ pool, createTableIfMissing: true, ...(isVercel && { pruneSessionInterval: false }) }),
    secret: process.env.SESSION_SECRET || "dev-insecure-session-secret-change-me",
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      sameSite: cookieSameSite,
      secure: cookieSecure,
      maxAge: 1000 * 60 * 60 * 24,
    },
  })
);

// Until the database has finished connecting and migrating, answer API calls
// with a fast, retryable 503 instead of leaving requests to hang or the port
// refusing connections (which, behind the dev proxy, shows as an endless
// "Loading…" in the browser). Clients auto-retry this during startup.
let dbReady = false;
app.use("/api", (req, res, next) => {
  if (dbReady) return next();
  res.set("Retry-After", "1");
  return res.status(503).json({ error: "The server is starting. Please try again in a moment.", code: "STARTING" });
});

// Coarse rate limit for the whole API.
app.use("/api", globalLimiter);

// CSRF: page fetches a token from GET /api/csrf-token and echoes it in the
// "x-csrf-token" header on every state-changing request. Safe methods pass.
app.get("/api/csrf-token", csrf.tokenRoute);
app.use("/api", csrf.protect);

// ---------- helpers ----------
const uid = (p = "id") => `${p}_${crypto.randomBytes(12).toString("hex")}`;

const slugify = (t) =>
  (t || "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60).replace(/-+$/g, "");

// row -> camelCase mappers
const mapOrg = (r, includeContactPhone = false) => ({
  id: r.id, name: r.name, slug: r.slug, description: r.description,
  contactEmail: r.contact_email, website: r.website, status: r.status,
  ...(includeContactPhone && { contactPhone: r.contact_phone || "", reviewNote: r.review_note || "" }),
  createdAt: r.created_at,
});
const mapUser = (r) => ({ id: r.id, email: r.email, name: r.name, role: r.role, orgId: r.org_id });
const mapEvent = (r) => ({
  id: r.id, orgId: r.org_id, slug: r.slug, title: r.title, description: r.description,
  category: r.category, venue: r.venue, address: r.address, date: r.event_date,
  contactEmail: r.contact_email, contactPhone: r.contact_phone,
  status: r.status, capacity: r.capacity, coverColor: r.cover_color,
  createdAt: r.created_at,
  coverImage: r.cover_version ? `/api/events/${encodeURIComponent(r.id)}/cover/${r.cover_version}` : null,
});
const mapTier = (r) => ({
  id: r.id, eventId: r.event_id, name: r.name, description: r.description,
  priceCents: r.price_cents, inventory: r.inventory, sold: r.sold,
  maxPerOrder: r.max_per_order, active: r.active,
});
const mapTicket = (r) => ({
  id: r.id, reference: r.ticket_number ?? r.id, orderId: r.order_id, eventId: r.event_id, tierId: r.tier_id,
  guestName: r.guest_name, status: r.status, usedAt: r.used_at, usedDoor: r.used_door,
});
const mapAdmission = (r) => ({ ...mapTicket(r), usedBy: r.used_by_name });
const mapIssuedTicket = (r) => ({ ...mapTicket(r), code: r.code });
const mapPromo = (r) => ({
  id: r.id, orgId: r.org_id, code: r.code, percentOff: r.percent_off,
  uses: r.uses, maxUses: r.max_uses, active: r.active,
});
const mapPin = (r) => ({ id: r.id, orgId: r.org_id, label: r.label, active: r.active });
const mapPayoutAccount = (r) => (r ? {
  orgId: r.org_id, region: r.region, accountHolder: r.account_holder, bankName: r.bank_name,
  accountMasked: maskAccount(r.account_last4), accountLast4: r.account_last4,
  accountType: r.account_type, ifsc: r.ifsc, upiId: r.upi_id, swift: r.swift,
  routingNumber: r.routing_number, country: r.country, currency: r.currency, updatedAt: r.updated_at,
} : null);
const mapPayoutRequest = (r) => ({
  id: r.id, orgId: r.org_id, amountCents: r.amount_cents, currency: r.currency, status: r.status,
  note: r.note, adminNote: r.admin_note, accountHolder: r.account_holder, accountLast4: r.account_last4,
  requestedAt: r.requested_at, decidedAt: r.decided_at, paidReference: r.paid_reference, paidAt: r.paid_at,
});

// The platform-wide default fee (admins can change it); falls back to the env default.
async function platformFeePercent(client = { query }) {
  const { rows: [row] } = await client.query("SELECT payout_fee_percent FROM platform_settings WHERE id=1");
  return row ? Number(row.payout_fee_percent) : DEFAULT_FEE_PERCENT;
}

// Earnings basis: online, paid, non-test orders, minus the effective platform fee,
// minus amounts already committed to pending/approved/paid requests.
async function orgBalances(scopeAll, orgId, feeGlobal, client = { query }) {
  const scope = [Boolean(scopeAll), orgId || null];
  const [gross, committed, orgs] = await Promise.all([
    client.query(`SELECT org_id, COALESCE(SUM(total_cents),0)::bigint AS gross FROM orders
      WHERE status='paid' AND NOT is_test AND channel='online' AND ($1 OR org_id=$2) GROUP BY org_id`, scope),
    client.query(`SELECT org_id, COALESCE(SUM(amount_cents),0)::bigint AS committed FROM payout_requests
      WHERE status IN ('pending','approved','processing','paid') AND ($1 OR org_id=$2) GROUP BY org_id`, scope),
    client.query("SELECT id, payout_fee_override FROM organizations WHERE $1 OR id=$2", scope),
  ]);
  const grossBy = Object.fromEntries(gross.rows.map((r) => [r.org_id, Number(r.gross)]));
  const commitBy = Object.fromEntries(committed.rows.map((r) => [r.org_id, Number(r.committed)]));
  const balances = {};
  for (const o of orgs.rows) {
    const fee = resolveFeePercent(o.payout_fee_override, feeGlobal);
    balances[o.id] = { ...buildBalance(grossBy[o.id] || 0, commitBy[o.id] || 0, fee), feeOverride: o.payout_fee_override === null ? null : Number(o.payout_fee_override) };
  }
  return balances;
}

const wrap = (fn) => (req, res) =>
  Promise.resolve(fn(req, res)).catch((err) => {
    console.error("Ticketing API request failed", req.path, err.code || err.name);
    const message = {
      23505: "A record with those details already exists.",
      23503: "The selected record does not exist or is in use.",
      23514: "A value is outside its allowed range.",
      "22P02": "Enter valid values for all fields.",
      "22003": "A number is outside its allowed range.",
      "22007": "Enter a valid date and time.",
    }[err.code] || err.message;
    res.status(err.code === "TICKETS_UNAVAILABLE" ? 409 : 400).json({ error: message, ...(err.code === "TICKETS_UNAVAILABLE" && { code: err.code }) });
  });

app.use("/api/auth", accounts);

function manage(owner) {
  return accountRoute(async (req, res, next) => {
    const actor = req.actor || await currentUser(req);
    if (!actor) return res.status(401).json({ error: "Sign in to continue." });
    if (actor.role !== "platform" && !(owner && actor.role === "organizer" && actor.org_id && await owner(req) === actor.org_id)) {
      return res.status(403).json({ error: "You don’t have access to manage this record." });
    }
    // Organizers may only make changes once their organization is approved
    // (active). Platform admins are exempt. This is the single enforcement point
    // for every organizer write (events, tiers, promos, doors, team, payouts).
    if (actor.role === "organizer") {
      const { rows: [o] } = await query("SELECT status FROM organizations WHERE id=$1", [actor.org_id]);
      if (o?.status !== "active") {
        return res.status(403).json({
          error: "Your organization isn’t active yet. An administrator must approve it before you can make changes.",
          code: "ORG_NOT_ACTIVE",
        });
      }
    }
    req.actor = actor;
    next();
  });
}

const ownerBy = (sql) => async (req) => (await query(sql, [req.params.id])).rows[0]?.org_id;
const eventOwner = ownerBy("SELECT org_id FROM events WHERE id=$1");
const tierOwner = ownerBy("SELECT e.org_id FROM ticket_tiers t JOIN events e ON e.id=t.event_id WHERE t.id=$1");
const orderOwner = ownerBy("SELECT org_id FROM orders WHERE id=$1");
const memberOwner = ownerBy("SELECT org_id FROM app_users WHERE id=$1 AND role <> 'platform'");
const promoOwner = ownerBy("SELECT org_id FROM promos WHERE id=$1");
const pinOwner = ownerBy("SELECT org_id FROM door_pins WHERE id=$1");
const bodyOwner = (req) => req.body.orgId;

const allowEventUpload = accountRoute(async (req, res, next) => {
  const actor = await currentUser(req);
  if (!actor || !["organizer", "platform"].includes(actor.role)) {
    return res.status(actor ? 403 : 401).json({ error: "Sign in as an organizer or administrator." });
  }
  req.actor = actor;
  next();
});

// ---------- full snapshot ----------
app.get(
  "/api/state",
  wrap(async (req, res) => {
    res.set("Cache-Control", "no-store");
    const actor = await currentUser(req);
    const scope = [actor?.role === "platform", actor?.org_id || null];
    const management = [scope[0], actor?.role === "organizer" ? actor.org_id : null];
    const [orgs, users, events, tiers, orders, items, tickets, promos, pins, payoutAccounts, payoutRequests, feeGlobal] =
      await Promise.all([
        query("SELECT * FROM organizations WHERE status='active' OR $1 OR id=$2 ORDER BY created_at DESC", scope),
        query("SELECT id,email,name,role,org_id FROM app_users WHERE $1 OR org_id=$2 ORDER BY name", management),
        query(`SELECT e.*,c.version AS cover_version FROM events e JOIN organizations o ON o.id=e.org_id
          LEFT JOIN event_covers c ON c.event_id=e.id
          WHERE (e.status='published' AND o.status='active') OR $1 OR e.org_id=$2 ORDER BY e.event_date`, scope),
        query(`SELECT t.* FROM ticket_tiers t JOIN events e ON e.id=t.event_id JOIN organizations o ON o.id=e.org_id
          WHERE (e.status='published' AND o.status='active' AND t.active) OR $1 OR e.org_id=$2 ORDER BY t.sort_order,t.name`, scope),
        query("SELECT * FROM orders WHERE $1 OR org_id=$2 ORDER BY created_at DESC", management),
        query("SELECT i.* FROM order_items i JOIN orders o ON o.id=i.order_id WHERE $1 OR o.org_id=$2", management),
        query(`SELECT t.id,t.ticket_number,t.order_id,t.event_id,t.tier_id,t.guest_name,t.status,t.used_at,t.used_door,t.used_by_name
          FROM tickets t JOIN events e ON e.id=t.event_id WHERE $1 OR e.org_id=$2 ORDER BY t.event_id,t.seat_number,t.id`, scope),
        query("SELECT * FROM promos WHERE $1 OR org_id=$2 ORDER BY code", management),
        query("SELECT id, org_id, label, active FROM door_pins WHERE $1 OR org_id=$2 ORDER BY label", management),
        query("SELECT * FROM payout_accounts WHERE $1 OR org_id=$2", management),
        query("SELECT * FROM payout_requests WHERE $1 OR org_id=$2 ORDER BY requested_at DESC", management),
        platformFeePercent(),
      ]);

    const balances = await orgBalances(management[0], management[1], feeGlobal);

    const itemsByOrder = {};
    items.rows.forEach((i) => {
      (itemsByOrder[i.order_id] ||= []).push({ tierId: i.tier_id, qty: i.qty });
    });

    res.json({
      organizations: orgs.rows.map((org) => mapOrg(org, management[0] || management[1] === org.id)),
      users: users.rows.map(mapUser),
      events: events.rows.map(mapEvent),
      tiers: tiers.rows.map(mapTier),
      orders: orders.rows.map((o) => ({
        id: o.id, reference: o.order_number ?? o.id, eventId: o.event_id, orgId: o.org_id, buyerName: o.buyer_name,
        buyerEmail: o.buyer_email, totalCents: o.total_cents, status: o.status,
        channel: o.channel, isTest: o.is_test, createdAt: o.created_at, items: itemsByOrder[o.id] || [],
        accessStatus: bookingAccessStatus(o), accessLockedUntil: o.access_locked_until, accessRevokedAt: o.access_revoked_at,
      })),
      tickets: tickets.rows.map(mapAdmission),
      promos: promos.rows.map(mapPromo),
      doorPins: pins.rows.map(mapPin),
      payoutAccounts: payoutAccounts.rows.map(mapPayoutAccount),
      payoutRequests: payoutRequests.rows.map(mapPayoutRequest),
      payoutBalances: balances,
      payoutSettings: { feePercent: Number(feeGlobal), encryptionReady: encryptionReady() },
    });
  })
);

const ticketDetailsQuery = `SELECT t.*, e.title, e.event_date, e.venue, e.org_id, e.status AS event_status,
            tt.name AS tier_name, o.status AS order_status, o.order_number, o.is_test, o.access_revoked_at
       FROM tickets t
       JOIN events e ON e.id = t.event_id
       JOIN ticket_tiers tt ON tt.id = t.tier_id
       JOIN orders o ON o.id = t.order_id`;

function publicTicket(ticket, req) {
  return {
    ...mapTicket(ticket),
    orderReference: ticket.order_number ?? ticket.order_id,
    isTest: ticket.is_test,
    status: ticket.order_status !== "paid" ? ticket.order_status
      : ticket.event_status === "cancelled" ? "cancelled" : ticket.status,
    admissionToken: ticket.order_status === "paid" && ticket.event_status !== "cancelled" && (!ticket.is_test || allowTestTickets(req)) ? ticket.admission_token : null,
    event: { id: ticket.event_id, title: ticket.title, date: ticket.event_date, venue: ticket.venue, orgId: ticket.org_id },
    tierName: ticket.tier_name,
  };
}

app.get("/api/tickets/:code", wrap(async (req, res) => {
  res.set("Cache-Control", "no-store");
  const { rows: [ticket] } = await query(`${ticketDetailsQuery} WHERE t.code = $1`, [req.params.code]);
  if (!ticket) return res.status(404).json({ error: "No ticket found for that link." });
  if (ticket.access_revoked_at) return res.status(410).json({ code: "ACCESS_REVOKED", error: "Ticket access has been revoked. Contact the organizer for a new link." });
  res.json(publicTicket(ticket, req));
}));

function accessProblem(order) {
  if (!order) return { status: 404, code: "ACCESS_NOT_FOUND", error: "This booking link is invalid or has been replaced." };
  if (order.access_revoked_at) return { status: 410, code: "ACCESS_REVOKED", error: "This booking link has been revoked. Contact the organizer for a new link." };
  if (bookingAccessStatus(order) === "locked") return { status: 423, code: "ACCESS_LOCKED", error: "Three incorrect PIN attempts. Booking access is locked for 30 minutes.", lockedUntil: order.access_locked_until, scope: order.access_ticket_id ? "ticket" : "booking" };
  return null;
}

const accessTokenDigest = (token) => /^P1\.[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(token) ? bookingDigest(token) : null;
const accessOrderQuery = `SELECT o.*, t.id AS access_ticket_id FROM orders o
  LEFT JOIN tickets t ON t.order_id=o.id AND t.access_digest=$1
  WHERE o.org_id=$2 AND (o.access_digest=$1 OR t.id IS NOT NULL)`;

async function findAccessOrder(client, digest, orgId, lock) {
  const { rows: [order] } = await client.query(`${accessOrderQuery} ${lock}`, [digest, orgId]);
  // Recheck the individual link after taking the order lock in case credentials
  // were replaced while this request waited for the lock.
  if (order?.access_ticket_id && order.access_digest !== digest) {
    const current = await client.query("SELECT id FROM tickets WHERE id=$1 AND access_digest=$2", [order.access_ticket_id, digest]);
    if (!current.rowCount) return null;
  }
  return order;
}

app.get("/api/booking-access/:orgId/:token", wrap(async (req, res) => {
  res.set("Cache-Control", "no-store");
  const digest = accessTokenDigest(req.params.token);
  const result = await transact(async (client) => {
    const order = await findAccessOrder(client, digest, req.params.orgId, "FOR SHARE OF o");
    const problem = accessProblem(order);
    if (problem) return problem;
    const previousGrant = req.session.bookingAccess;
    const expiresAt = req.session.bookingAccessGrants?.[digest] || (previousGrant?.digest === digest ? previousGrant.expiresAt : 0);
    if (expiresAt <= Date.now()) return { status: 401, code: "PIN_REQUIRED", error: "Enter the booking PIN from your confirmation email.", scope: order.access_ticket_id ? "ticket" : "booking" };
    const { rows } = await client.query(`${ticketDetailsQuery} WHERE t.order_id=$1 AND ($2::text IS NULL OR t.id=$2) ORDER BY t.seat_number,t.id`, [order.id, order.access_ticket_id]);
    return { status: 200, orderId: order.id, orderReference: order.order_number ?? order.id, tickets: rows.map((ticket) => publicTicket(ticket, req)) };
  });
  res.status(result.status).json(result);
}));

app.post("/api/booking-access/:orgId/:token/unlock", strictLimiter, requireTurnstile, wrap(async (req, res) => {
  res.set("Cache-Control", "no-store");
  const digest = accessTokenDigest(req.params.token);
  const pin = req.body.pin;
  const result = await transact(async (client) => {
    const order = await findAccessOrder(client, digest, req.params.orgId, "FOR UPDATE OF o");
    const problem = accessProblem(order);
    if (problem) return problem;
    const correct = typeof pin === "string" && /^\d{6}$/.test(pin) && await verifyBookingPin(order.access_pin_hash, pin);
    if (correct) {
      await client.query("UPDATE orders SET access_failed_attempts=0, access_locked_until=NULL WHERE id=$1", [order.id]);
      return { status: 200 };
    }
    const attempts = (order.access_locked_until ? 0 : order.access_failed_attempts) + 1;
    const { rows: [updated] } = await client.query(
      `UPDATE orders SET access_failed_attempts=$2, access_locked_until=CASE WHEN $2>=3 THEN now()+interval '30 minutes' ELSE NULL END
        WHERE id=$1 RETURNING access_locked_until`, [order.id, attempts]
    );
    if (attempts >= 3) return accessProblem({ ...order, access_locked_until: updated.access_locked_until });
    return { status: 401, code: "PIN_INCORRECT", error: `Incorrect PIN. ${3 - attempts} attempt${attempts === 2 ? "" : "s"} remaining.`, scope: order.access_ticket_id ? "ticket" : "booking" };
  });
  if (result.status !== 200) return res.status(result.status).json(result);
  const now = Date.now();
  const grants = Object.fromEntries(Object.entries(req.session.bookingAccessGrants || {}).filter(([, expiry]) => expiry > now));
  req.session.bookingAccessGrants = { ...grants, [digest]: now + 30 * 60 * 1000 };
  await new Promise((resolve, reject) => req.session.save((error) => error ? reject(error) : resolve()));
  res.json({ ok: true });
}));

// Consolidated recovery access: one grant (link + PIN) unlocks every paid
// booking a buyer made with the same email for an event. Minted by the
// ticket-recovery verify step after the OTP proves control of the inbox.
const recoveryGrantQuery = "SELECT * FROM recovery_grants WHERE digest=$1 AND org_id=$2";

function recoveryProblem(grant) {
  if (!grant) return { status: 404, code: "ACCESS_NOT_FOUND", error: "This recovery link is invalid or has been replaced. Use Find my tickets to get a new one." };
  if (grant.access_revoked_at) return { status: 410, code: "ACCESS_REVOKED", error: "This recovery link has been revoked. Use Find my tickets to get a new one." };
  if (grant.access_locked_until && new Date(grant.access_locked_until).getTime() > Date.now()) {
    return { status: 423, code: "ACCESS_LOCKED", error: "Three incorrect PIN attempts. Access is locked for 30 minutes.", lockedUntil: grant.access_locked_until, scope: "booking" };
  }
  return null;
}

app.get("/api/recovery-access/:orgId/:token", wrap(async (req, res) => {
  res.set("Cache-Control", "no-store");
  const digest = accessTokenDigest(req.params.token);
  const result = await transact(async (client) => {
    const { rows: [grant] } = await client.query(`${recoveryGrantQuery} FOR SHARE`, [digest, req.params.orgId]);
    const problem = recoveryProblem(grant);
    if (problem) return problem;
    const expiresAt = req.session.bookingAccessGrants?.[digest] || 0;
    if (expiresAt <= Date.now()) return { status: 401, code: "PIN_REQUIRED", error: "Enter the booking PIN from your recovery email.", scope: "booking" };
    const { rows } = await client.query(
      `${ticketDetailsQuery} WHERE o.event_id=$1 AND o.org_id=$2 AND lower(o.buyer_email)=$3 AND o.status='paid'
         AND (NOT o.is_test OR $4) AND o.access_revoked_at IS NULL ORDER BY o.created_at, t.seat_number, t.id`,
      [grant.event_id, grant.org_id, grant.buyer_email, allowTestTickets(req)]);
    return { status: 200, tickets: rows.map((ticket) => publicTicket(ticket, req)) };
  });
  res.status(result.status).json(result);
}));

app.post("/api/recovery-access/:orgId/:token/unlock", strictLimiter, requireTurnstile, wrap(async (req, res) => {
  res.set("Cache-Control", "no-store");
  const digest = accessTokenDigest(req.params.token);
  const pin = req.body.pin;
  const result = await transact(async (client) => {
    const { rows: [grant] } = await client.query(`${recoveryGrantQuery} FOR UPDATE`, [digest, req.params.orgId]);
    const problem = recoveryProblem(grant);
    if (problem) return problem;
    const correct = typeof pin === "string" && /^\d{6}$/.test(pin) && await verifyBookingPin(grant.pin_hash, pin);
    if (correct) {
      await client.query("UPDATE recovery_grants SET access_failed_attempts=0, access_locked_until=NULL WHERE digest=$1", [grant.digest]);
      return { status: 200 };
    }
    const attempts = (grant.access_locked_until ? 0 : grant.access_failed_attempts) + 1;
    const { rows: [updated] } = await client.query(
      `UPDATE recovery_grants SET access_failed_attempts=$2, access_locked_until=CASE WHEN $2>=3 THEN now()+interval '30 minutes' ELSE NULL END
        WHERE digest=$1 RETURNING access_locked_until`, [grant.digest, attempts]
    );
    if (attempts >= 3) return recoveryProblem({ ...grant, access_locked_until: updated.access_locked_until });
    return { status: 401, code: "PIN_INCORRECT", error: `Incorrect PIN. ${3 - attempts} attempt${attempts === 2 ? "" : "s"} remaining.`, scope: "booking" };
  });
  if (result.status !== 200) return res.status(result.status).json(result);
  const now = Date.now();
  const grants = Object.fromEntries(Object.entries(req.session.bookingAccessGrants || {}).filter(([, expiry]) => expiry > now));
  req.session.bookingAccessGrants = { ...grants, [digest]: now + 30 * 60 * 1000 };
  await new Promise((resolve, reject) => req.session.save((error) => error ? reject(error) : resolve()));
  res.json({ ok: true });
}));

app.post("/api/orders/:id/booking-access/revoke", manage(orderOwner), wrap(async (req, res) => {
  const { rowCount } = await query("UPDATE orders SET access_revoked_at=COALESCE(access_revoked_at,now()) WHERE id=$1", [req.params.id]);
  if (!rowCount) return res.status(404).json({ error: "Booking not found." });
  res.json({ ok: true });
}));

async function sendNewBookingAccess(client, order, event) {
  const { rows: tickets } = await client.query("SELECT * FROM tickets WHERE order_id=$1 ORDER BY seat_number,id", [order.id]);
  if (!tickets.length) return false;
  const access = await newBookingAccess();
  await client.query(`UPDATE orders SET access_digest=$2, access_pin_hash=$3, access_revoked_at=NULL,
    access_failed_attempts=0, access_locked_until=NULL WHERE id=$1`, [order.id, access.digest, access.pinHash]);
  const emailTickets = [];
  for (const ticket of tickets) {
    const ticketAccess = newTicketAccess();
    await client.query("UPDATE tickets SET access_digest=$2 WHERE id=$1", [ticket.id, ticketAccess.digest]);
    emailTickets.push({ ...mapIssuedTicket(ticket), accessToken: ticketAccess.token });
  }
  await queueEmail(client, bookingEmail({ buyerEmail: order.buyer_email, buyerName: order.buyer_name, orderId: order.order_number ?? order.id,
    orgId: order.org_id, totalCents: order.total_cents, payment: Boolean(order.stripe_session), isTest: order.is_test, access }, event, emailTickets), `booking-access:${access.digest}`);
  return true;
}

app.post("/api/orders/:id/booking-access/send", strictLimiter, manage(orderOwner), wrap(async (req, res) => {
  if (!mailEnabled) return res.status(503).json({ error: "Email delivery is unavailable." });
  await transact(async (client) => {
    const { rows: [order] } = await client.query("SELECT * FROM orders WHERE id=$1 FOR UPDATE", [req.params.id]);
    if (!order || order.status !== "paid" || !validEmail(order.buyer_email)) throw new Error("A paid booking with a valid email is required.");
    const { rows: [event] } = await client.query("SELECT title,event_date,venue,address FROM events WHERE id=$1", [order.event_id]);
    if (!await sendNewBookingAccess(client, order, event)) throw new Error("No tickets have been issued for this booking.");
  });
  res.json({ ok: true });
}));

const recoveryEventSql = `SELECT e.id,e.org_id,e.title,e.event_date,e.venue,e.address
  FROM events e JOIN organizations org ON org.id=e.org_id
  WHERE e.id=$1 AND e.status='published' AND org.status='active'`;
const recoverableOrdersSql = `SELECT o.* FROM orders o
  WHERE o.event_id=$1 AND o.org_id=$2 AND lower(o.buyer_email)=$3 AND o.status='paid'
    AND (NOT o.is_test OR $4) AND o.access_revoked_at IS NULL
    AND EXISTS (SELECT 1 FROM tickets t WHERE t.order_id=o.id)`;

app.post("/api/events/:eventId/ticket-recovery/request", strictLimiter, requireTurnstile, wrap(async (req, res) => {
  res.set("Cache-Control", "no-store");
  if (!mailEnabled) return res.status(503).json({ error: "Ticket recovery email is temporarily unavailable." });
  const email = typeof req.body.email === "string" ? req.body.email.trim().toLowerCase() : "";
  if (!validEmail(email)) return res.status(400).json({ error: "Enter a valid booking email address." });
  const challengeId = crypto.randomUUID();
  const otp = String(crypto.randomInt(1_000_000)).padStart(6, "0");
  const hash = await hashAccountPassword(otp);
  const sessionDigest = bookingDigest(req.sessionID);
  const id = await transact(async (client) => {
    const { rows: [event] } = await client.query(recoveryEventSql, [req.params.eventId]);
    if (!event) return challengeId;
    const { rowCount } = await client.query(`INSERT INTO ticket_recovery (event_id,buyer_email,id,session_digest,code_hash,expires_at)
      VALUES ($1,$2,$3,$4,$5,now()+interval '10 minutes')
      ON CONFLICT (event_id,buyer_email) DO UPDATE SET id=EXCLUDED.id, session_digest=EXCLUDED.session_digest,
        code_hash=EXCLUDED.code_hash, expires_at=EXCLUDED.expires_at, sent_at=now(), attempts=0, consumed_at=NULL
      WHERE ticket_recovery.sent_at<=now()-interval '1 minute'`,
      [event.id, email, challengeId, sessionDigest, hash]);
    if (!rowCount) {
      const { rows: [existing] } = await client.query(`SELECT id FROM ticket_recovery
        WHERE event_id=$1 AND buyer_email=$2 AND session_digest=$3 AND consumed_at IS NULL AND attempts<5 AND expires_at>now()`,
        [event.id, email, sessionDigest]);
      return existing?.id || challengeId;
    }
    const { rows: [order] } = await client.query(`${recoverableOrdersSql} LIMIT 1`, [event.id, event.org_id, email, allowTestTickets(req)]);
    if (order) await queueEmail(client, ticketRecoveryEmail(order.buyer_email, event, otp), `ticket-recovery:${challengeId}`);
    return challengeId;
  });
  // Same response for a known and unknown booking email.
  res.status(202).json({ challengeId: id });
}));

app.post("/api/events/:eventId/ticket-recovery/verify", strictLimiter, requireTurnstile, wrap(async (req, res) => {
  res.set("Cache-Control", "no-store");
  if (!mailEnabled) return res.status(503).json({ error: "Ticket recovery email is temporarily unavailable." });
  const { challengeId, code } = req.body;
  if (typeof challengeId !== "string" || !/^[0-9a-f-]{36}$/.test(challengeId) || typeof code !== "string" || !/^\d{6}$/.test(code)) {
    return res.status(400).json({ error: "Enter the six-digit verification code." });
  }
  const result = await transact(async (client) => {
    const { rows: [challenge] } = await client.query(`SELECT buyer_email, code_hash FROM ticket_recovery
      WHERE id=$1 AND event_id=$2 AND session_digest=$3 AND consumed_at IS NULL AND attempts<5 AND expires_at>now()
      FOR UPDATE`, [challengeId, req.params.eventId, bookingDigest(req.sessionID)]);
    if (!challenge) return null;
    if (!await verifyBookingPin(challenge.code_hash, code)) {
      await client.query("UPDATE ticket_recovery SET attempts=attempts+1 WHERE id=$1", [challengeId]);
      return null;
    }
    const { rows: [event] } = await client.query(recoveryEventSql, [req.params.eventId]);
    let bookings = 0;
    if (event) {
      // Count every recoverable booking (and its tickets) for this email + event,
      // then mint ONE consolidated grant (single link + PIN) that unlocks them all.
      const { rows: [stats] } = await client.query(
        `SELECT COUNT(DISTINCT o.id)::int AS bookings, COUNT(t.id)::int AS tickets
           FROM orders o JOIN tickets t ON t.order_id=o.id
          WHERE o.event_id=$1 AND o.org_id=$2 AND lower(o.buyer_email)=$3 AND o.status='paid'
            AND (NOT o.is_test OR $4) AND o.access_revoked_at IS NULL`,
        [event.id, event.org_id, challenge.buyer_email, allowTestTickets(req)]);
      bookings = stats.bookings;
      if (bookings > 0) {
        const access = await newBookingAccess();
        await client.query(`INSERT INTO recovery_grants (event_id, buyer_email, org_id, digest, pin_hash)
          VALUES ($1,$2,$3,$4,$5)
          ON CONFLICT (event_id, buyer_email) DO UPDATE SET org_id=EXCLUDED.org_id, digest=EXCLUDED.digest,
            pin_hash=EXCLUDED.pin_hash, access_failed_attempts=0, access_locked_until=NULL,
            access_revoked_at=NULL, created_at=now()`,
          [event.id, challenge.buyer_email, event.org_id, access.digest, access.pinHash]);
        await queueEmail(client, bookingRecoveryEmail(challenge.buyer_email, event, {
          orgId: event.org_id, token: access.token, pin: access.pin, bookingCount: bookings, ticketCount: stats.tickets,
        }), `recovery-grant:${access.digest}`);
      }
    }
    await client.query("UPDATE ticket_recovery SET consumed_at=now() WHERE id=$1", [challengeId]);
    return { sent: bookings > 0, count: bookings };
  });
  if (result === null) return res.status(400).json({ error: "This code is incorrect or expired. Try again or request a new code." });
  res.json(result);
}));

async function resolveContact({ eventId, event, organizer }) {
  const lookup = [eventId, event, organizer];
  if (lookup.some((value) => value !== undefined && (typeof value !== "string" || value.length > 300))) {
    throw new Error("Invalid event contact link.");
  }

  if (eventId || (event && organizer)) {
    const { rows: [contact] } = await query(
      `SELECT e.id, e.title, e.slug, e.venue, e.event_date, e.status, o.name,
              COALESCE(NULLIF(e.contact_email, ''), o.contact_email) AS contact_email,
              e.contact_phone
         FROM events e JOIN organizations o ON o.id = e.org_id
        WHERE o.status = 'active' AND e.status IN ('published', 'cancelled')
          AND (${eventId ? "e.id = $1" : "e.title = $1 AND o.id = $2"})
        ORDER BY e.id LIMIT 1`,
      eventId ? [eventId] : [event, organizer]
    );
    if (contact) return {
      name: contact.name,
      email: contact.contact_email,
      phone: contact.contact_phone,
      event: { id: contact.id, title: contact.title, slug: contact.slug, venue: contact.venue, date: contact.event_date, status: contact.status },
    };
  } else if (organizer && !event) {
    const { rows: [contact] } = await query(
      "SELECT name, contact_email FROM organizations WHERE id = $1 AND status = 'active'",
      [organizer]
    );
    if (contact) return { name: contact.name, email: contact.contact_email };
  }
  return null;
}

app.get("/api/contact/recipient", wrap(async (req, res) => {
  const contact = await resolveContact(req.query);
  if (contact) return res.json(contact);
  res.status(404).json({ error: "This organizer’s contact details aren’t available." });
}));

app.post("/api/contact/message", strictLimiter, requireTurnstile, wrap(async (req, res) => {
  if (!mailEnabled) return res.status(503).json({ error: "Email delivery is temporarily unavailable." });
  const { eventId, event, organizer } = req.body;
  const name = typeof req.body.name === "string" ? req.body.name.trim() : "";
  const from = typeof req.body.email === "string" ? req.body.email.trim() : "";
  const message = typeof req.body.message === "string" ? req.body.message.trim() : "";
  const topic = req.body.topic;
  if (!name || name.length > 120 || !validEmail(from) || !message || message.length > 2000 ||
      !["Tickets", "Payments & refunds", "Hosting events", "Privacy & data", "Other"].includes(topic)) {
    return res.status(400).json({ error: "Enter your name, email, topic and message." });
  }
  const recipient = eventId || event || organizer ? await resolveContact({ eventId, event, organizer }) : { email: supportRecipient };
  if (!validEmail(recipient?.email)) return res.status(404).json({ error: "This recipient’s email is unavailable." });
  await queueEmail(pool, contactMessage({ to: recipient.email, from, name, topic, message, eventTitle: recipient.event?.title }));
  res.status(202).json({ accepted: true });
}));

// ---------- organizations ----------
app.post(
  "/api/organizations",
  strictLimiter,
  requireTurnstile,
  wrap(async (req, res) => {
    const { name, slug, description, website } = req.body;
    const contactEmail = typeof req.body.contactEmail === "string" ? req.body.contactEmail.toLowerCase().trim() : "";
    const contactPhone = typeof req.body.contactPhone === "string" ? req.body.contactPhone.trim() : "";
    if (!validText(name, MAX_NAME_LENGTH, true)) throw new Error("Enter an organization name of up to 120 characters.");
    const s = slug || slugify(name);
    if (!validSlug(s)) throw new Error("Enter a valid URL slug using lowercase letters, numbers and dashes.");
    if (!validText(description, MAX_DESCRIPTION_LENGTH)) throw new Error("Description must contain at most 5000 characters.");
    if (!validText(website, 2048) || !validWebsite(website?.trim())) throw new Error("Enter a valid http or https website URL.");
    if (!validEmail(contactEmail)) throw new Error("Enter a valid organizer contact email.");
    if (!validContactPhone(contactPhone)) throw new Error("Enter a valid contact number with 7–15 digits.");
    const problem = newPasswordProblem(req.body.password);
    if (problem) return res.status(400).json({ error: problem });
    const passwordHash = await hashAccountPassword(req.body.password);
    const id = uid("org");
    const org = await transact(async (client) => {
      const { rows: [created] } = await client.query(
        `INSERT INTO organizations (id, name, slug, description, contact_email, contact_phone, website, status)
         VALUES ($1,$2,$3,$4,$5,$6,$7,'pending') RETURNING *`,
        [id, name.trim(), s, description || "", contactEmail, contactPhone, website?.trim() || ""]
      );
      const member = await client.query(
        `INSERT INTO app_users (id, email, name, role, org_id, password_hash)
         VALUES ($1,$2,$3,'organizer',$4,$5) ON CONFLICT DO NOTHING`,
        [uid("u"), contactEmail, `${name.trim()} Organizer`, id, passwordHash]
      );
      if (!member.rowCount) throw new Error("An account already uses that email address.");
      if (mailEnabled) {
        await queueEmail(client, organizationEmail(created, "pending"), `organization:${id}:registered`);
        if (supportRecipient && supportRecipient !== contactEmail) {
          await queueEmail(client, organizationEmail(created, "admin", supportRecipient), `organization:${id}:review`);
        }
      }
      return created;
    }).catch((error) => {
      if (error.code === "23505") throw new Error("This organization URL slug is already in use.");
      throw error;
    });
    res.json(mapOrg(org, true));
  })
);

app.patch(
  "/api/organizations/:id/status",
  manage(),
  wrap(async (req, res) => {
    if (!["pending", "active", "inactive"].includes(req.body.status)) throw new Error("Choose a valid organization status.");
    await transact(async (client) => {
      // Clear any rejection note when the org becomes active again.
      const { rows: [org] } = await client.query(
        "UPDATE organizations SET status=$1, review_note = CASE WHEN $1='active' THEN '' ELSE review_note END WHERE id=$2 AND status IS DISTINCT FROM $1 RETURNING *",
        [req.body.status, req.params.id]
      );
      if (org && mailEnabled) await queueEmail(client, organizationEmail(org, org.status));
    });
    res.json({ ok: true });
  })
);

// Reject a pending organizer application with a note; the applicant is emailed.
app.post(
  "/api/organizations/:id/reject",
  manage(),
  wrap(async (req, res) => {
    const note = typeof req.body.note === "string" ? req.body.note.trim().slice(0, 1000) : "";
    const ok = await transact(async (client) => {
      const { rows: [org] } = await client.query(
        "UPDATE organizations SET status='rejected', review_note=$2 WHERE id=$1 AND status='pending' RETURNING *",
        [req.params.id, note]
      );
      if (!org) return false;
      if (mailEnabled) await queueEmail(client, organizationEmail(org, "rejected"));
      return true;
    });
    if (!ok) throw new Error("Only a pending application can be rejected.");
    res.json({ ok: true });
  })
);

// ---------- users ----------
app.post(
  "/api/users",
  manage(bodyOwner),
  wrap(async (req, res) => {
    const b = req.body;
    if (!validEmail(b.email) || !validText(b.name, 160, true) || !["platform", "organizer", "door"].includes(b.role)) {
      throw new Error("Name, valid email and role are required.");
    }
    if (req.actor.role !== "platform" && b.role === "platform") return res.sendStatus(403);
    if (b.role === "platform" && b.orgId) throw new Error("platform users have no organization");
    if ((b.role === "organizer" || b.role === "door") && !validText(b.orgId, 128, true))
      throw new Error("organizer and door users need an organization");
    const problem = newPasswordProblem(b.password);
    if (problem) return res.status(400).json({ error: problem });
    const passwordHash = await hashAccountPassword(b.password);
    const user = await transact(async (client) => {
      const { rows: [created] } = await client.query(
        `INSERT INTO app_users (id, email, name, role, org_id, password_hash)
         VALUES ($1,$2,$3,$4,$5,$6) RETURNING id,email,name,role,org_id`,
        [uid("u"), b.email.toLowerCase().trim(), b.name.trim(), b.role, b.orgId || null, passwordHash]
      );
      if (mailEnabled) {
        if (created.org_id) {
          const { rows: [organization] } = await client.query("SELECT name FROM organizations WHERE id=$1", [created.org_id]);
          created.organization_name = organization?.name;
        }
        await queueEmail(client, accountEmail(created, "invited"), `account:${created.id}:invited`);
      }
      return created;
    }).catch((e) => {
      if (e.code === "23505") throw new Error("A user with that email already exists.");
      if (e.code === "23503") throw new Error("Choose an existing organization.");
      throw e;
    });
    res.json(mapUser(user));
  })
);

app.patch(
  "/api/users/:id",
  manage(memberOwner),
  wrap(async (req, res) => {
    const b = req.body;
    if (req.actor.role !== "platform" && (b.role === "platform" || b.orgId !== req.actor.org_id)) return res.sendStatus(403);
    if (!validText(b.name, 160, true)) throw new Error("Enter a valid account name.");
    if (!["platform", "organizer", "door"].includes(b.role) || (b.role !== "platform" && !validText(b.orgId, 128, true))) {
      return res.status(400).json({ error: "Choose a valid role and organization." });
    }
    const r = await query(
      `UPDATE app_users SET name=$1, role=$2, org_id=$3,
        session_version=session_version+CASE WHEN role IS DISTINCT FROM $2 OR org_id IS DISTINCT FROM $3 THEN 1 ELSE 0 END,
        reset_digest=CASE WHEN role IS DISTINCT FROM $2 OR org_id IS DISTINCT FROM $3 THEN NULL ELSE reset_digest END,
        reset_expires=CASE WHEN role IS DISTINCT FROM $2 OR org_id IS DISTINCT FROM $3 THEN NULL ELSE reset_expires END
        WHERE id=$4 RETURNING *`,
      [b.name.trim(), b.role, b.role === "platform" ? null : b.orgId || null, req.params.id]
    ).catch((error) => {
      if (error.code === "23505") throw new Error("An account with this email already exists in the selected role or organization.");
      if (error.code === "23503") throw new Error("Choose an existing organization.");
      throw error;
    });
    if (!r.rowCount) return res.status(404).json({ error: "Account not found." });
    res.json(mapUser(r.rows[0]));
  })
);

app.delete(
  "/api/users/:id",
  manage(memberOwner),
  wrap(async (req, res) => {
    await query("DELETE FROM app_users WHERE id=$1", [req.params.id]);
    res.json({ ok: true });
  })
);

// ---------- events ----------
app.get("/api/events/:id/cover/:version", accountRoute(async (req, res) => {
  const actor = await currentUser(req);
  const { rows: [cover] } = await query(
    `SELECT c.image FROM event_covers c JOIN events e ON e.id=c.event_id
     JOIN organizations o ON o.id=e.org_id
     WHERE e.id=$1 AND c.version::text=$2
       AND ((e.status='published' AND o.status='active') OR $3 OR e.org_id=$4)`,
    [req.params.id, req.params.version, actor?.role === "platform", actor?.org_id || null]
  );
  if (!cover) return res.sendStatus(404);
  res.set("Cache-Control", "private, no-cache");
  res.type("image/webp").send(cover.image);
}));

function eventContactFields(body, required = false) {
  const email = typeof body.contactEmail === "string" ? body.contactEmail.trim() : null;
  const phone = typeof body.contactPhone === "string" ? body.contactPhone.trim() : null;
  if (
    (body.contactEmail !== undefined && email === null) ||
    ((required || email) && !validEmail(email))
  ) throw new Error("Enter a valid public contact email address.");
  if (
    (body.contactPhone !== undefined && phone === null) ||
    ((required || phone) && !validContactPhone(phone))
  ) throw new Error("Enter a valid public contact phone number with 7–15 digits.");
  return { email, phone };
}

function validateEvent(body) {
  if (!validText(body.title, MAX_NAME_LENGTH, true)) throw new Error("Enter an event title of up to 120 characters.");
  if (!validEventDate(body.date)) throw new Error("Choose a valid date and time.");
  if (!validText(body.description, MAX_DESCRIPTION_LENGTH) || !validText(body.category, 120) || !validText(body.venue, 200) || !validText(body.address, 500)) {
    throw new Error("Check the length and format of your event information.");
  }
  if (!validInteger(body.capacity ?? 0)) throw new Error("Capacity must be a non-negative whole number.");
  if (body.status !== undefined && !["draft", "published", "cancelled"].includes(body.status)) throw new Error("Choose a valid event status.");
  if (body.coverColor !== undefined && (typeof body.coverColor !== "string" || !/^#[\da-f]{6}$/i.test(body.coverColor))) throw new Error("Choose a valid cover colour.");
  if (body.removeCover !== undefined && typeof body.removeCover !== "boolean") throw new Error("Invalid event cover selection.");
  if (body.slug && !validSlug(body.slug)) throw new Error("Enter a valid event URL slug.");
}

app.post(
  "/api/events",
  allowEventUpload,
  parseEventForm,
  manage(bodyOwner),
  wrap(async (req, res) => {
    const b = req.body;
    validateEvent(b);
    const { email, phone } = eventContactFields(b, true);
    const image = await prepareEventCover(req.file);
    const id = uid("ev");
    const event = await transact(async (client) => {
      const { rows: [created] } = await client.query(
        `INSERT INTO events (id, org_id, slug, title, description, category, venue, address, event_date, status, capacity, cover_color, contact_email, contact_phone)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING *`,
        [
          id, b.orgId, b.slug || slugify(b.title) || `event-${id.slice(3)}`, b.title.trim(), b.description || "",
          b.category || "", b.venue || "", b.address || "", b.date || new Date().toISOString(),
          b.status || "draft", b.capacity || 0, b.coverColor || "#2b2a24", email, phone,
        ]
      );
      created.cover_version = await saveEventCover(client, id, image, b.removeCover);
      return created;
    });
    res.json(mapEvent(event));
  })
);

app.patch(
  "/api/events/:id",
  manage(eventOwner),
  parseEventForm,
  wrap(async (req, res) => {
    const b = req.body;
    validateEvent(b);
    const { email, phone } = eventContactFields(b);
    const image = await prepareEventCover(req.file);
    const item = await transact(async (client) => {
      const { rows: [before] } = await client.query("SELECT * FROM events WHERE id=$1 FOR UPDATE", [req.params.id]);
      if (!before) throw new Error("Event not found.");
      const { rows: [totals] } = await client.query("SELECT COALESCE(sum(sold),0) AS sold FROM ticket_tiers WHERE event_id=$1", [req.params.id]);
      if (b.capacity > 0 && b.capacity < Number(totals.sold)) throw new Error("Capacity cannot be less than the number of tickets already sold.");
      const { rows: [updated] } = await client.query(
      `UPDATE events SET title=$1, description=$2, category=$3, venue=$4, address=$5,
         event_date=$6, capacity=$7, cover_color=$8, status=COALESCE($9,status), slug=$10,
         contact_email=COALESCE($11,contact_email), contact_phone=COALESCE($12,contact_phone)
       WHERE id=$13 RETURNING *`,
      [
        b.title.trim(), b.description || "", b.category || "", b.venue || "", b.address || "",
        b.date, b.capacity || 0, b.coverColor || "#2b2a24", b.status || null,
        b.slug || slugify(b.title) || before.slug || `event-${crypto.randomBytes(8).toString("hex")}`, email, phone, req.params.id,
      ]
      );
      const changed = ["title", "venue", "address"].some((field) => updated[field] !== before[field]) ||
        updated.event_date.getTime() !== before.event_date.getTime();
      if (before.status !== "cancelled" && updated.status === "cancelled") {
        await notifyBuyers(client, updated, "cancelled");
      } else if (before.status === "published" && updated.status === "published" && changed) {
        await notifyBuyers(client, updated, "updated");
      }
      updated.cover_version = await saveEventCover(client, updated.id, image, b.removeCover);
      return updated;
    });
    res.json(mapEvent(item));
  })
);

app.patch(
  "/api/events/:id/status",
  manage(eventOwner),
  wrap(async (req, res) => {
    if (!["draft", "published", "cancelled"].includes(req.body.status)) throw new Error("Choose a valid event status.");
    await transact(async (client) => {
      const { rows: [event] } = await client.query(
        "UPDATE events SET status=$1 WHERE id=$2 AND status IS DISTINCT FROM $1 RETURNING *",
        [req.body.status, req.params.id]
      );
      if (event?.status === "cancelled") await notifyBuyers(client, event, "cancelled");
    });
    res.json({ ok: true });
  })
);

app.delete(
  "/api/events/:id",
  manage(eventOwner),
  wrap(async (req, res) => {
    await query("DELETE FROM events WHERE id=$1", [req.params.id]);
    res.json({ ok: true });
  })
);

async function notifyBuyers(client, event, status) {
  if (!mailEnabled) return;
  const { rows } = await client.query("SELECT DISTINCT lower(buyer_email) AS email FROM orders WHERE event_id=$1 AND status='paid'", [event.id]);
  for (const { email } of rows) {
    if (validEmail(email)) await queueEmail(client, eventEmail(email, event, status));
  }
}

// ---------- ticket tiers ----------
function validateTier(body) {
  if (!validText(body.name, MAX_NAME_LENGTH, true)) throw new Error("Enter a ticket tier name of up to 120 characters.");
  if (!validText(body.description, MAX_DESCRIPTION_LENGTH)) throw new Error("Enter a valid ticket description.");
  if (!validInteger(body.priceCents ?? 0)) throw new Error("Enter a valid non-negative ticket price.");
  if (!validInteger(body.inventory ?? 0)) throw new Error("Inventory must be a non-negative whole number.");
  if (!validInteger(body.maxPerOrder ?? 10, 1)) throw new Error("Max per order must be a positive whole number.");
  if (body.active !== undefined && typeof body.active !== "boolean") throw new Error("Choose a valid ticket status.");
}

app.post(
  "/api/tiers",
  manage(async (req) => (await query("SELECT org_id FROM events WHERE id=$1", [req.body.eventId])).rows[0]?.org_id),
  wrap(async (req, res) => {
    const b = req.body;
    validateTier(b);
    const r = await query(
      `INSERT INTO ticket_tiers (id, event_id, name, description, price_cents, inventory, sold, max_per_order, active)
       VALUES ($1,$2,$3,$4,$5,$6,0,$7,TRUE) RETURNING *`,
      [uid("t"), b.eventId, b.name.trim(), b.description || "", b.priceCents ?? 0, b.inventory ?? 0, b.maxPerOrder ?? 10]
    );
    res.json(mapTier(r.rows[0]));
  })
);

app.patch(
  "/api/tiers/:id",
  manage(tierOwner),
  wrap(async (req, res) => {
    const b = req.body;
    validateTier(b);
    const r = await query(
      `UPDATE ticket_tiers SET name=$1, description=$2, price_cents=$3, inventory=$4,
         max_per_order=$5, active=COALESCE($6,active) WHERE id=$7 AND sold <= $4 RETURNING *`,
      [b.name.trim(), b.description || "", b.priceCents ?? 0, b.inventory ?? 0, b.maxPerOrder ?? 10,
        b.active ?? null, req.params.id]
    );
    if (!r.rowCount) throw new Error("Inventory cannot be less than the number of tickets already sold.");
    res.json(mapTier(r.rows[0]));
  })
);

app.delete(
  "/api/tiers/:id",
  manage(tierOwner),
  wrap(async (req, res) => {
    await query("DELETE FROM ticket_tiers WHERE id=$1", [req.params.id]);
    res.json({ ok: true });
  })
);

// ---------- checkout ----------
// Shared transaction: creates the order, line items and one ticket per seat,
// and bumps each tier's sold count. Used by the demo route, the Stripe webhook
// and the Stripe return-finalize — all idempotent on stripeSession.
function attendeeNames(items, guests, legacyBuyerName = null) {
  if (!Array.isArray(items) || !items.length || items.some((item) => typeof item?.tierId !== "string" || !item.tierId || !Number.isSafeInteger(item.qty) || item.qty < 1) || new Set(items.map((item) => item.tierId)).size !== items.length) {
    throw new Error("Choose at least one valid ticket.");
  }
  const count = items.reduce((sum, item) => sum + item.qty, 0);
  if (legacyBuyerName !== null) {
    // Pending sessions created by older versions may contain an empty guest list.
    return Array.from({ length: count }, (_, index) =>
      typeof guests?.[index] === "string" && guests[index].trim() ? guests[index].trim() : legacyBuyerName
    );
  }
  if (!Array.isArray(guests) || guests.length !== count || guests.some((name) => !validText(name, MAX_NAME_LENGTH, true))) {
    throw new Error("Enter a name for every selected ticket.");
  }
  return guests.map((name) => name.trim());
}

// Run under the same event lock for every checkout, including paid Stripe returns.
// Lock tier rows too, so inventory edits cannot race ticket issuance.
async function checkAvailability(client, cart) {
  const unavailable = (message) => Object.assign(new Error(message), { code: "TICKETS_UNAVAILABLE" });
  const { rows: [event] } = await client.query(
    `SELECT e.title, e.capacity FROM events e JOIN organizations o ON o.id=e.org_id
      WHERE e.id=$1 AND e.org_id=$2 AND e.status='published' AND o.status='active'
      FOR UPDATE OF e`, [cart.eventId, cart.orgId]
  );
  if (!event) throw unavailable("This event is no longer accepting bookings.");
  const { rows: tiers } = await client.query(
    "SELECT id, name, price_cents, inventory, sold, max_per_order, active FROM ticket_tiers WHERE event_id=$1 ORDER BY id FOR UPDATE",
    [cart.eventId]
  );
  const requested = cart.items.reduce((sum, item) => sum + item.qty, 0);
  const sold = tiers.reduce((sum, tier) => sum + tier.sold, 0);
  if (event.capacity > 0 && requested > event.capacity - sold) throw unavailable("There are not enough seats left for this event. Please select fewer tickets.");
  return cart.items.map(({ tierId, qty }) => {
    const tier = tiers.find((row) => row.id === tierId);
    if (!tier?.active) throw unavailable("A selected ticket type is no longer available.");
    if (qty > tier.max_per_order) throw unavailable(`${tier.name} allows up to ${tier.max_per_order} tickets per order.`);
    if (qty > tier.inventory - tier.sold) throw unavailable(`Only ${Math.max(0, tier.inventory - tier.sold)} ${tier.name} tickets remain. Please update your selection.`);
    return { quantity: qty, price_data: { currency: "usd", unit_amount: tier.price_cents, product_data: { name: `${event.title} — ${tier.name}` } } };
  });
}

let stripeCartTableReady;
function ensureStripeCheckoutCarts() {
  // Additive setup supports databases initialized before checkout carts were stored.
  if (!stripeCartTableReady) {
    stripeCartTableReady = query(`CREATE TABLE IF NOT EXISTS stripe_checkout_carts (
      id TEXT PRIMARY KEY,
      cart JSONB NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )`).catch((error) => {
      stripeCartTableReady = null;
      throw error;
    });
  }
  return stripeCartTableReady;
}

async function performCheckout(data, { stripeSession = null, stripeCartId = null, legacy = false, isTest = false } = {}) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    if (stripeSession) {
      // The webhook and browser return can arrive at the same time.
      await client.query("SELECT pg_advisory_xact_lock(hashtext($1)::bigint)", [stripeSession]);
      const dupe = await client.query("SELECT id,order_number FROM orders WHERE stripe_session=$1", [stripeSession]);
      if (dupe.rowCount > 0) {
        const existing = await client.query("SELECT * FROM tickets WHERE order_id=$1 ORDER BY seat_number, id", [dupe.rows[0].id]);
        await client.query("COMMIT");
        const order = dupe.rows[0];
        return { orderId: order.id, orderReference: order.order_number ?? order.id, tickets: existing.rows.map(mapIssuedTicket), duplicate: true };
      }
    }

    if (stripeCartId) {
      const pending = await client.query("SELECT cart FROM stripe_checkout_carts WHERE id=$1 FOR UPDATE", [stripeCartId]);
      if (!pending.rowCount) throw new Error("The booking details for this payment could not be found.");
      data = { ...pending.rows[0].cart, channel: "online" };
    }

    const {
      eventId, orgId, buyerName, buyerEmail, items, guests,
      channel = "online",
    } = data;
    const names = attendeeNames(items, guests, legacy ? buyerName : null);
    if (!stripeSession && !validEmail(buyerEmail)) throw new Error("Enter a valid booking email.");
    if (!stripeSession && !validText(buyerName, MAX_NAME_LENGTH, true)) throw new Error("Enter your booking name (up to 120 characters).");
    if (typeof buyerName !== "string" || !buyerName.trim()) throw new Error("Enter your booking name.");
    if (!["online", "door"].includes(channel)) throw new Error("Choose a valid sales channel.");
    const available = await checkAvailability(client, data);
    const totalCents = stripeSession ? data.totalCents : available.reduce((sum, item) => sum + item.quantity * item.price_data.unit_amount, 0);
    if (!validInteger(totalCents)) throw new Error("The booking total is too large. Select fewer tickets.");
    const ticketReferences = await reserveTicketReferences(client, eventId, orgId, names.length);
    const orderReference = await reserveOrderReference(client, eventId, ticketReferences[0].reference);
    const orderId = uid("o");
    const access = await newBookingAccess();
    await client.query(
      `INSERT INTO orders (id, event_id, org_id, buyer_name, buyer_email, total_cents, status, channel, stripe_session, is_test, access_digest, access_pin_hash, order_number)
       VALUES ($1,$2,$3,$4,$5,$6,'paid',$7,$8,$9,$10,$11,$12)`,
      [orderId, eventId, orgId, buyerName, buyerEmail, totalCents, channel, stripeSession, isTest, access.digest, access.pinHash, orderReference]
    );
    const created = [];
    const emailTickets = [];
    let g = 0;
    for (const { tierId, qty } of items) {
      const tier = await client.query("UPDATE ticket_tiers SET sold = sold + $1 WHERE id=$2 AND event_id=$3", [qty, tierId, eventId]);
      if (!tier.rowCount) throw new Error("One of the selected tickets does not belong to this event.");
      await client.query(`INSERT INTO order_items (id, order_id, tier_id, qty) VALUES ($1,$2,$3,$4)`, [
        uid("oi"), orderId, tierId, qty,
      ]);
      for (let i = 0; i < qty; i++) {
        const { reference, seat } = ticketReferences[g];
        const ticketAccess = newTicketAccess();
        const { rows } = await client.query(
          `INSERT INTO tickets (id, code, order_id, event_id, tier_id, guest_name, status, ticket_number, seat_number, access_digest)
           VALUES ($1,$2,$3,$4,$5,$6,'valid',$7,$8,$9) RETURNING *`,
          [`tk_${crypto.randomUUID()}`, `P1.${crypto.randomUUID()}`, orderId, eventId, tierId, names[g], reference, seat, ticketAccess.digest]
        );
        const issued = mapIssuedTicket(rows[0]);
        created.push(issued);
        emailTickets.push({ ...issued, accessToken: ticketAccess.token });
        g++;
      }
    }
    if (stripeCartId) {
      await client.query("DELETE FROM stripe_checkout_carts WHERE id=$1", [stripeCartId]);
    }
    if (mailEnabled && validEmail(buyerEmail)) {
      const { rows: [event] } = await client.query("SELECT title, event_date, venue, address FROM events WHERE id=$1", [eventId]);
      const receipt = bookingEmail({ buyerEmail, buyerName, orderId: orderReference, orgId, totalCents, payment: Boolean(stripeSession), isTest, access }, event, emailTickets);
      await queueEmail(client, receipt, `booking:${orderId}`);
    }
    await client.query("COMMIT");
    return { orderId, orderReference, tickets: created };
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
  }
}

// Demo checkout (no real payment). Captcha-guarded and rate-limited.
app.post(
  "/api/checkout",
  strictLimiter,
  requireTurnstile,
  wrap(async (req, res) => {
    if (stripeEnabled()) return res.status(409).json({ error: "Complete your booking through Stripe Checkout." });
    const result = await performCheckout({ ...req.body, channel: req.body.channel || "online" });
    res.json(result);
  })
);

app.post("/api/payments/simulate-success", strictLimiter, (req, res, next) => {
  if (!allowTestTickets(req)) return res.status(403).json({ error: "Demo checkout is disabled." });
  next();
}, requireTurnstile, wrap(async (req, res) => {
  res.json(await performCheckout({ ...req.body, channel: "online" }, { isTest: true }));
}));

// ---------- Stripe checkout ----------
// Store complete checkout details in PostgreSQL and pass only the cart
// identifier in Stripe metadata, preserving the full attendee list.
app.post(
  "/api/payments/create-checkout-session",
  strictLimiter,
  requireTurnstile,
  wrap(async (req, res) => {
    const b = req.body;
    if (!stripeEnabled()) return res.json({ mode: "demo" });
    if (!validEmail(b.buyerEmail)) throw new Error("Enter a valid booking email.");

    const origin = req.headers.origin && (allowed.includes(req.headers.origin) || (!isProd && LOCAL_ORIGIN.test(req.headers.origin)))
      ? req.headers.origin : new URL(publicLink("/")).origin;
    const cart = {
      eventId: b.eventId, orgId: b.orgId, buyerName: b.buyerName,
      buyerEmail: b.buyerEmail, items: b.items, guests: attendeeNames(b.items, b.guests),
      totalCents: b.totalCents, eventTitle: b.eventTitle,
    };

    if (!validText(cart.buyerName, MAX_NAME_LENGTH, true)) throw new Error("Enter your booking name (up to 120 characters).");
    const line_items = await transact((client) => checkAvailability(client, cart));

    cart.totalCents = line_items.reduce((sum, item) => sum + item.quantity * item.price_data.unit_amount, 0);
    if (!validInteger(cart.totalCents)) throw new Error("The booking total is too large. Select fewer tickets.");
    await ensureStripeCheckoutCarts();
    const cartId = crypto.randomUUID();
    await query("INSERT INTO stripe_checkout_carts (id, cart) VALUES ($1,$2::jsonb)", [cartId, JSON.stringify(cart)]);

    const checkout = await stripe.checkout.sessions.create({
      mode: "payment",
      customer_email: b.buyerEmail,
      line_items,
      success_url: `${origin}/payment/return?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: b.eventId ? `${origin}/events/${encodeURIComponent(b.eventSlug || "event")}/${encodeURIComponent(b.eventId)}?checkout=cancelled` : `${origin}/events`,
      metadata: { checkout_cart_id: cartId },
    });

    res.json({ mode: "stripe", url: checkout.url, sessionId: checkout.id });
  })
);

// Finalize from the browser return (works with Stripe test keys without a
// webhook relay). Idempotent via stripe_session.
app.post(
  "/api/payments/finalize",
  wrap(async (req, res) => {
    if (!stripeEnabled()) return res.status(400).json({ error: "Stripe not configured" });
    const s = await stripe.checkout.sessions.retrieve(req.body.sessionId);
    if (s.payment_status !== "paid" && s.payment_status !== "no_payment_required")
      return res.status(402).json({ error: "Payment not completed" });
    try {
      res.json(await recordStripePayment(s));
    } catch (error) {
      if (error.code !== "TICKETS_UNAVAILABLE") throw error;
      res.status(409).json({ code: "TICKETS_UNAVAILABLE", error: "Payment was received, but the selected tickets are no longer available. Contact support with your payment reference for assistance." });
    }
  })
);

// Shared by the webhook and the return-finalize.
async function recordStripePayment(s) {
  if (s.payment_status !== "paid" && s.payment_status !== "no_payment_required") return { skipped: true };
  if (s.metadata?.checkout_cart_id) {
    await ensureStripeCheckoutCarts();
    return performCheckout({}, { stripeSession: s.id, stripeCartId: s.metadata.checkout_cart_id });
  }
  // Preserve fulfillment of sessions created before checkout carts were stored.
  const cart = JSON.parse(s.metadata?.cart || "{}");
  if (!cart.eventId) return { skipped: true };
  return performCheckout({ ...cart, channel: "online" }, { stripeSession: s.id, legacy: true });
}

// ---------- door check-in ----------
app.post("/api/door/unlock", doorUnlockLimiter, wrap(async (req, res) => {
  const { userId, pin } = req.body;
  const actor = await currentUser(req);
  if (actor?.role !== "door" || actor.id !== userId) return res.status(401).json({ error: "Sign in as door staff to continue." });
  if (typeof userId !== "string" || typeof pin !== "string" || !/^\d{4,8}$/.test(pin)) {
    return res.status(400).json({ error: "Enter a valid door PIN." });
  }
  const { rows } = await query(
    `SELECT p.id, p.label FROM door_pins p
       JOIN app_users u ON u.org_id = p.org_id
       JOIN organizations org ON org.id = p.org_id
      WHERE u.id = $1 AND u.role = 'door' AND org.status = 'active'
        AND p.active AND p.pin = $2
      ORDER BY p.id LIMIT 1`,
    [userId, pin]
  );
  const door = rows[0];
  if (!door) return res.status(403).json({ error: "PIN not recognized for your organization." });
  req.session.door = { userId, pinId: door.id };
  res.json({ id: door.id, label: door.label });
}));

app.post("/api/door/lock", (req, res) => {
  if (req.body.doorId === req.session.door?.pinId) delete req.session.door;
  res.sendStatus(204);
});

const scannerLocked = (res) => res.status(403).json({ error: "Open the scanner with your door PIN.", code: "DOOR_LOCKED" });

async function scannerDoor(req) {
  const sessionDoor = req.session.door;
  const actor = await currentUser(req);
  if (!sessionDoor || actor?.id !== sessionDoor.userId || req.body.doorId !== sessionDoor.pinId) return null;
  const { rows: [door] } = await query(
    `SELECT p.org_id, p.label, u.name AS staff_name FROM door_pins p
       JOIN app_users u ON u.org_id = p.org_id
       JOIN organizations org ON org.id = p.org_id
      WHERE p.id = $1 AND p.active AND u.id = $2 AND u.role = 'door' AND org.status = 'active'`,
    [sessionDoor.pinId, sessionDoor.userId]
  );
  if (!door) delete req.session.door;
  return door;
}

function scannerTicketInput(value) {
  const code = typeof value === "string" ? value.trim() : "";
  if (/^T1\.[\da-f-]{36}$/.test(code)) return { column: "admission_token", value: code, referenceOnly: false };
  if (/^[\p{L}\p{N}]+-[A-Z]-\d-\d{2}-\d{2}-\d{2}-\d{4,}$/iu.test(code) && code.length <= 128) return { column: "ticket_number", value: code.toUpperCase(), referenceOnly: true };
  if (/^[a-z\d]+(?:-[a-z\d]+){2}$/i.test(code) && code.length <= 40) return { column: "code", value: code.toUpperCase(), referenceOnly: false };
  return null;
}

app.post("/api/door/related-tickets", checkinLimiter, wrap(async (req, res) => {
  res.set("Cache-Control", "no-store");
  const door = await scannerDoor(req);
  if (!door) return scannerLocked(res);
  const lookup = scannerTicketInput(req.body.code);
  if (!lookup) return res.status(404).json({ error: "No matching ticket found for this entrance." });
  const { rows: [order] } = await query(
    `SELECT o.id, o.order_number, o.buyer_name, o.created_at, o.status, o.is_test, e.title, e.venue, e.event_date, t.id AS matched_ticket_id
       FROM tickets t JOIN orders o ON o.id=t.order_id AND o.event_id=t.event_id
       JOIN events e ON e.id=t.event_id AND e.org_id=o.org_id
      WHERE t.${lookup.column}=$1 AND e.org_id=$2`, [lookup.value, door.org_id]
  );
  if (!order) return res.status(404).json({ error: "No matching ticket found for this entrance." });
  const { rows: tickets } = await query(
    `SELECT t.id,t.ticket_number,t.order_id,t.event_id,t.tier_id,t.guest_name,t.status,t.used_at,t.used_door,t.used_by_name,tt.name AS tier_name
       FROM tickets t JOIN orders o ON o.id=t.order_id JOIN ticket_tiers tt ON tt.id=t.tier_id
      WHERE o.id=$1 AND o.org_id=$2 ORDER BY t.seat_number,t.id`, [order.id, door.org_id]
  );
  res.json({ orderId: order.id, orderReference: order.order_number ?? order.id, buyerName: order.buyer_name, bookedAt: order.created_at, status: order.status, isTest: order.is_test,
    eventTitle: order.title, eventVenue: order.venue, eventDate: order.event_date, matchedTicketId: order.matched_ticket_id,
    tickets: tickets.map((ticket) => ({ ...mapAdmission(ticket), tierName: ticket.tier_name })) });
}));

app.post(
  "/api/checkin",
  checkinLimiter,
  wrap(async (req, res) => {
    const door = await scannerDoor(req);
    if (!door) return scannerLocked(res);
    const lookup = scannerTicketInput(req.body.code);
    if (!lookup) return res.json({ result: "invalid" });

    // Lock the matching ticket until the first scan has stored the admission.
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const { rows: matches } = await client.query(
        `SELECT t.*, e.title AS event_title, e.venue AS event_venue, e.status AS event_status,
                tt.name AS tier_name, o.status AS order_status, o.is_test
           FROM tickets t
           JOIN events e ON e.id = t.event_id
           JOIN ticket_tiers tt ON tt.id = t.tier_id AND tt.event_id = e.id
           JOIN orders o ON o.id = t.order_id AND o.event_id = e.id AND o.org_id = e.org_id
          WHERE t.${lookup.column} = $1
            AND e.org_id = $2
          FOR UPDATE OF t`,
        [lookup.value, door.org_id]
      );
      const ticket = matches[0];
      let result = { result: "invalid" };
      if (ticket) {
        const used = ticket.status === "used";
        let reason = null;
        if (!used) {
          if (lookup.referenceOnly) reason = "Ticket found. Scan its QR code or enter its unique admission token to check in.";
          else if (ticket.event_status !== "published") reason = "This event is not accepting admissions.";
          else if (ticket.order_status !== "paid") reason = `This booking is ${ticket.order_status}.`;
          else if (ticket.is_test && !allowTestTickets(req)) reason = "This test ticket is available for test check-in only.";
        }
        const updated = used || reason ? ticket : (await client.query(
          "UPDATE tickets SET status='used', used_at=now(), used_door=$1, used_by_name=$2 WHERE id=$3 RETURNING *",
          [door.label, door.staff_name, ticket.id]
        )).rows[0];
        result = { result: used ? "used" : reason ? "invalid" : "admitted", reason, ticket: mapAdmission(updated), eventTitle: ticket.event_title, eventVenue: ticket.event_venue, tierName: ticket.tier_name };
      }
      await client.query("COMMIT");
      res.json(result);
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  })
);

// ---------- promos ----------
app.post(
  "/api/promos",
  manage(bodyOwner),
  wrap(async (req, res) => {
    const b = req.body;
    if (typeof b.code !== "string" || !validPromoCode(b.code.trim())) throw new Error("Enter a promo code using letters, numbers, underscores or dashes.");
    if (!validInteger(b.percentOff, 1, 100)) throw new Error("Discount must be a whole number from 1 to 100.");
    if (!validInteger(b.maxUses ?? 0)) throw new Error("Max uses must be a non-negative whole number.");
    const r = await query(
      `INSERT INTO promos (id, org_id, code, percent_off, uses, max_uses, active)
       VALUES ($1,$2,$3,$4,0,$5,TRUE) RETURNING *`,
      [uid("pr"), b.orgId, b.code.trim().toUpperCase(), b.percentOff, b.maxUses ?? 0]
    ).catch((error) => {
      if (error.code === "23505") throw new Error("This promo code already exists for your organization.");
      throw error;
    });
    res.json(mapPromo(r.rows[0]));
  })
);

app.patch(
  "/api/promos/:id/toggle",
  manage(promoOwner),
  wrap(async (req, res) => {
    await query("UPDATE promos SET active = NOT active WHERE id=$1", [req.params.id]);
    res.json({ ok: true });
  })
);

// ---------- door pins ----------
app.get("/api/door-pins/:id/reveal", manage(pinOwner), wrap(async (req, res) => {
  res.set("Cache-Control", "no-store");
  const { rows: [door] } = await query(
    "SELECT pin FROM door_pins WHERE id=$1 AND ($2 OR org_id=$3)",
    [req.params.id, req.actor.role === "platform", req.actor.org_id]
  );
  if (!door) return res.status(404).json({ error: "Door not found." });
  res.json({ pin: door.pin });
}));

app.post(
  "/api/door-pins",
  manage(bodyOwner),
  wrap(async (req, res) => {
    const b = req.body;
    if (!validText(b.label, MAX_NAME_LENGTH, true) || typeof b.pin !== "string" || !/^\d{4,8}$/.test(b.pin)) {
      return res.status(400).json({ error: "Enter a door name and a PIN containing 4–8 digits." });
    }
    const door = await transact(async (client) => {
      const org = await client.query("SELECT id FROM organizations WHERE id=$1 FOR UPDATE", [b.orgId]);
      if (!org.rowCount) throw new Error("Choose an existing organization.");
      const duplicate = await client.query("SELECT 1 FROM door_pins WHERE org_id=$1 AND pin=$2 LIMIT 1", [b.orgId, b.pin]);
      if (duplicate.rowCount) throw new Error("This PIN is already assigned to a door in your organization.");
      const { rows: [created] } = await client.query(
        `INSERT INTO door_pins (id, org_id, label, pin, active) VALUES ($1,$2,$3,$4,TRUE) RETURNING *`,
        [uid("dp"), b.orgId, b.label.trim(), b.pin]
      );
      return created;
    });
    res.json(mapPin(door));
  })
);

app.patch(
  "/api/door-pins/:id/toggle",
  manage(pinOwner),
  wrap(async (req, res) => {
    await query("UPDATE door_pins SET active = NOT active WHERE id=$1", [req.params.id]);
    res.json({ ok: true });
  })
);

// ---------- payouts ----------
const payoutRequestOwner = ownerBy("SELECT org_id FROM payout_requests WHERE id=$1");

// Organizer saves their org's bank details (platform may save for any org via body.orgId).
app.put("/api/payouts/account", strictLimiter, manage(bodyOwner), wrap(async (req, res) => {
  if (!encryptionReady()) return res.status(503).json({ error: "Secure storage for bank details is not configured on the server." });
  const orgId = req.body.orgId;
  if (!validText(orgId, 128, true)) throw new Error("A valid organization is required.");
  const { error, value: v } = validateBankDetails(req.body);
  if (error) throw new Error(error);
  await query(
    `INSERT INTO payout_accounts
       (org_id, region, account_holder, bank_name, account_number_enc, account_last4,
        account_type, ifsc, upi_id, swift, routing_number, country, currency, updated_by, updated_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14, now())
     ON CONFLICT (org_id) DO UPDATE SET
       region=EXCLUDED.region, account_holder=EXCLUDED.account_holder, bank_name=EXCLUDED.bank_name,
       account_number_enc=EXCLUDED.account_number_enc, account_last4=EXCLUDED.account_last4,
       account_type=EXCLUDED.account_type, ifsc=EXCLUDED.ifsc, upi_id=EXCLUDED.upi_id,
       swift=EXCLUDED.swift, routing_number=EXCLUDED.routing_number, country=EXCLUDED.country,
       currency=EXCLUDED.currency, updated_by=EXCLUDED.updated_by, updated_at=now()`,
    [orgId, v.region, v.accountHolder, v.bankName, encryptSecret(v.accountNumber), v.accountLast4,
     v.accountType, v.ifsc, v.upiId, v.swift, v.routingNumber, v.country, v.currency, req.actor.id]
  );
  res.json({ ok: true });
}));

// Platform-only: reveal the full (decrypted) account number for processing a payout.
app.get("/api/payouts/account/:orgId/reveal", strictLimiter, manage(), wrap(async (req, res) => {
  res.set("Cache-Control", "no-store");
  const { rows: [row] } = await query("SELECT * FROM payout_accounts WHERE org_id=$1", [req.params.orgId]);
  if (!row) return res.status(404).json({ error: "No bank details on file for this organization." });
  let accountNumber;
  try { accountNumber = decryptSecret(row.account_number_enc); }
  catch { return res.status(422).json({ error: "Stored bank details could not be decrypted (encryption key changed?)." }); }
  console.warn(`payout account revealed org=${req.params.orgId} by=${req.actor.id}`);
  res.json({ ...mapPayoutAccount(row), accountNumber });
}));

// Organizer requests a payout of available earnings.
app.post("/api/payouts/requests", strictLimiter, manage(bodyOwner), wrap(async (req, res) => {
  const orgId = req.body.orgId;
  if (!validText(orgId, 128, true)) throw new Error("A valid organization is required.");
  const amountCents = Math.trunc(Number(req.body.amountCents));
  if (!validInteger(amountCents, 1)) throw new Error("Enter a payout amount greater than zero.");
  const note = typeof req.body.note === "string" ? req.body.note.trim().slice(0, 500) : "";
  const result = await transact(async (client) => {
    const { rows: [account] } = await client.query("SELECT * FROM payout_accounts WHERE org_id=$1 FOR UPDATE", [orgId]);
    if (!account) return { error: "Add your bank details before requesting a payout." };
    const fee = await platformFeePercent(client);
    const balance = (await orgBalances(false, orgId, fee, client))[orgId];
    if (!balance || amountCents > balance.availableCents) {
      return { error: `The amount exceeds your available balance (${(balance?.availableCents || 0) / 100}).` };
    }
    const id = `po_${crypto.randomUUID()}`;
    await client.query(
      `INSERT INTO payout_requests (id, org_id, amount_cents, currency, note, account_holder, account_last4, requested_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [id, orgId, amountCents, "USD", note, account.account_holder, account.account_last4, req.actor.id]
    );
    return { id };
  });
  if (result.error) throw new Error(result.error);
  res.json({ ok: true, id: result.id });
}));

// Organizer or platform cancels a still-pending request.
app.post("/api/payouts/requests/:id/cancel", strictLimiter, manage(payoutRequestOwner), wrap(async (req, res) => {
  const { rowCount } = await query("UPDATE payout_requests SET status='cancelled', decided_by=$2, decided_at=now() WHERE id=$1 AND status='pending'", [req.params.id, req.actor.id]);
  if (!rowCount) throw new Error("Only a pending request can be cancelled.");
  res.json({ ok: true });
}));

// Platform-only decisions.
app.post("/api/payouts/requests/:id/approve", strictLimiter, manage(), wrap(async (req, res) => {
  const { rowCount } = await query("UPDATE payout_requests SET status='approved', decided_by=$2, decided_at=now() WHERE id=$1 AND status='pending'", [req.params.id, req.actor.id]);
  if (!rowCount) throw new Error("Only a pending request can be approved.");
  res.json({ ok: true });
}));

// Email the organizer when a payout changes stage (best-effort, deduped per stage).
async function queuePayoutNotice(client, request, transition) {
  if (!mailEnabled) return;
  const { rows: [org] } = await client.query("SELECT name, contact_email FROM organizations WHERE id=$1", [request.org_id]);
  const to = org?.contact_email;
  if (to && validEmail(to)) await queueEmail(client, payoutEmail(to, request, org, transition), `payout-${transition}:${request.id}`);
}

// Approved -> processing: the bank transfer has been initiated.
app.post("/api/payouts/requests/:id/process", strictLimiter, manage(), wrap(async (req, res) => {
  const ok = await transact(async (client) => {
    const { rows: [request] } = await client.query("UPDATE payout_requests SET status='processing', decided_by=$2, decided_at=now() WHERE id=$1 AND status='approved' RETURNING *", [req.params.id, req.actor.id]);
    if (!request) return false;
    await queuePayoutNotice(client, request, "processing");
    return true;
  });
  if (!ok) throw new Error("Only an approved request can be moved to processing.");
  res.json({ ok: true });
}));

app.post("/api/payouts/requests/:id/reject", strictLimiter, manage(), wrap(async (req, res) => {
  const adminNote = typeof req.body.adminNote === "string" ? req.body.adminNote.trim().slice(0, 500) : "";
  const { rowCount } = await query("UPDATE payout_requests SET status='rejected', admin_note=$2, decided_by=$3, decided_at=now() WHERE id=$1 AND status IN ('pending','approved','processing')", [req.params.id, adminNote, req.actor.id]);
  if (!rowCount) throw new Error("Only a pending, approved or processing request can be rejected.");
  res.json({ ok: true });
}));

// Processing -> paid: the payment has completed.
app.post("/api/payouts/requests/:id/paid", strictLimiter, manage(), wrap(async (req, res) => {
  const reference = typeof req.body.reference === "string" ? req.body.reference.trim().slice(0, 140) : "";
  if (!reference) throw new Error("Enter the bank transaction reference.");
  const ok = await transact(async (client) => {
    const { rows: [request] } = await client.query("UPDATE payout_requests SET status='paid', paid_reference=$2, paid_at=now(), decided_by=$3, decided_at=now() WHERE id=$1 AND status='processing' RETURNING *", [req.params.id, reference, req.actor.id]);
    if (!request) return false;
    await queuePayoutNotice(client, request, "paid");
    return true;
  });
  if (!ok) throw new Error("Only a request that is processing can be completed.");
  res.json({ ok: true });
}));

// Platform-only: customize the fee (global default) or a per-organization override.
app.put("/api/payouts/settings", strictLimiter, manage(), wrap(async (req, res) => {
  if (!validFeePercent(req.body.feePercent)) throw new Error("Enter a fee percentage between 0 and 100.");
  await query("INSERT INTO platform_settings (id, payout_fee_percent, updated_at) VALUES (1,$1,now()) ON CONFLICT (id) DO UPDATE SET payout_fee_percent=EXCLUDED.payout_fee_percent, updated_at=now()", [Number(req.body.feePercent)]);
  res.json({ ok: true });
}));

app.post("/api/payouts/org/:orgId/fee", strictLimiter, manage(), wrap(async (req, res) => {
  const raw = req.body.feePercent;
  const override = raw === null || raw === undefined || raw === "" ? null : Number(raw);
  if (override !== null && !validFeePercent(override)) throw new Error("Enter a fee percentage between 0 and 100, or clear it to use the default.");
  const { rowCount } = await query("UPDATE organizations SET payout_fee_override=$2 WHERE id=$1", [req.params.orgId, override]);
  if (!rowCount) throw new Error("Organization not found.");
  res.json({ ok: true });
}));

app.get("/api/health", (_req, res) => res.json({ ok: true }));

app.get("/api/internal/email-outbox", wrap(async (req, res) => {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.authorization !== `Bearer ${secret}`) return res.sendStatus(401);
  await drainEmailOutbox(pool, 8);
  await query('DELETE FROM "session" WHERE expire < now()');
  await query("DELETE FROM ticketing_rate_limits WHERE expires_at < now()");
  await query("DELETE FROM ticket_recovery WHERE expires_at < now()");
  res.json({ ok: true });
}));

// Public runtime config for the frontend: whether payments/captcha are live and
// the PUBLIC Turnstile site key (safe to expose; the secret never leaves here).
app.get("/api/config", (req, res) =>
  res.json({
    stripeEnabled: stripeEnabled(),
    testPaymentEnabled: allowTestTickets(req),
    turnstileSiteKey: process.env.TURNSTILE_SITE_KEY || "",
    demoSignInEnabled,
    supportEmail: supportRecipient,
  })
);

app.use("/api", (_req, res) => res.status(404).json({ error: "API route not found." }));
app.use((error, _req, res, next) => {
  if (res.headersSent) return next(error);
  console.error("Ticketing request error:", error.code || error.name);
  res.status(error.status === 413 ? 413 : error.status === 400 ? 400 : 500).json({
    error: error.status === 413 ? "The request is too large." : error.status === 400 ? "Invalid request body." : "The API could not complete the request.",
  });
});

let databaseReady;

// A single additive migration transaction works across cold starts and deploys.
export function initializeDatabase() {
  if (!databaseReady) databaseReady = transact(async (client) => {
    await client.query("SELECT pg_advisory_xact_lock(hashtext('ticketing-schema')::bigint)");
    await client.query("CREATE TABLE IF NOT EXISTS ticketing_migrations (version TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT now())");
    const contactVersion = "2026-12-organization-contact-phone-1";
    if (!(await client.query("SELECT version FROM ticketing_migrations WHERE version=$1", [contactVersion])).rowCount) {
      await client.query("ALTER TABLE organizations ADD COLUMN IF NOT EXISTS contact_phone TEXT NOT NULL DEFAULT ''");
      await client.query("INSERT INTO ticketing_migrations(version) VALUES ($1)", [contactVersion]);
    }
    const payoutsVersion = "2026-12-payouts-1";
    if (!(await client.query("SELECT version FROM ticketing_migrations WHERE version=$1", [payoutsVersion])).rowCount) {
      await client.query(`
  CREATE TABLE IF NOT EXISTS platform_settings (
    id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
    payout_fee_percent NUMERIC(5,2) NOT NULL DEFAULT 5 CHECK (payout_fee_percent BETWEEN 0 AND 100),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
  );
  CREATE TABLE IF NOT EXISTS payout_accounts (
    org_id TEXT PRIMARY KEY REFERENCES organizations(id) ON DELETE CASCADE,
    region TEXT NOT NULL CHECK (region IN ('IN','INTL')),
    account_holder TEXT NOT NULL,
    bank_name TEXT NOT NULL,
    account_number_enc TEXT NOT NULL,
    account_last4 TEXT NOT NULL,
    account_type TEXT, ifsc TEXT, upi_id TEXT, swift TEXT, routing_number TEXT, country TEXT,
    currency TEXT NOT NULL DEFAULT 'INR',
    updated_by TEXT REFERENCES app_users(id) ON DELETE SET NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
  );
  CREATE TABLE IF NOT EXISTS payout_requests (
    id TEXT PRIMARY KEY,
    org_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
    currency TEXT NOT NULL DEFAULT 'USD',
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','paid','cancelled')),
    note TEXT NOT NULL DEFAULT '', admin_note TEXT NOT NULL DEFAULT '',
    account_holder TEXT NOT NULL DEFAULT '', account_last4 TEXT NOT NULL DEFAULT '',
    requested_by TEXT REFERENCES app_users(id) ON DELETE SET NULL,
    requested_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    decided_by TEXT REFERENCES app_users(id) ON DELETE SET NULL,
    decided_at TIMESTAMPTZ, paid_reference TEXT, paid_at TIMESTAMPTZ
  );
  CREATE INDEX IF NOT EXISTS idx_payout_requests_org ON payout_requests(org_id, requested_at DESC);
  CREATE INDEX IF NOT EXISTS idx_payout_requests_status ON payout_requests(status);
  ALTER TABLE organizations ADD COLUMN IF NOT EXISTS payout_fee_override NUMERIC(5,2) CHECK (payout_fee_override BETWEEN 0 AND 100);
`);
      await client.query(
        "INSERT INTO platform_settings (id, payout_fee_percent) VALUES (1, $1) ON CONFLICT (id) DO NOTHING",
        [DEFAULT_FEE_PERCENT]
      );
      await client.query("INSERT INTO ticketing_migrations(version) VALUES ($1)", [payoutsVersion]);
    }
    const orgRejectVersion = "2026-12-org-rejected-1";
    if (!(await client.query("SELECT version FROM ticketing_migrations WHERE version=$1", [orgRejectVersion])).rowCount) {
      await client.query(`
  ALTER TABLE organizations ADD COLUMN IF NOT EXISTS review_note TEXT NOT NULL DEFAULT '';
  ALTER TABLE organizations DROP CONSTRAINT IF EXISTS organizations_status_check;
  ALTER TABLE organizations ADD CONSTRAINT organizations_status_check
    CHECK (status IN ('pending','active','inactive','rejected'));
`);
      await client.query("INSERT INTO ticketing_migrations(version) VALUES ($1)", [orgRejectVersion]);
    }
    const payoutsProcessingVersion = "2026-12-payouts-processing-1";
    if (!(await client.query("SELECT version FROM ticketing_migrations WHERE version=$1", [payoutsProcessingVersion])).rowCount) {
      await client.query(`
  ALTER TABLE payout_requests DROP CONSTRAINT IF EXISTS payout_requests_status_check;
  ALTER TABLE payout_requests ADD CONSTRAINT payout_requests_status_check
    CHECK (status IN ('pending','approved','processing','rejected','paid','cancelled'));
`);
      await client.query("INSERT INTO ticketing_migrations(version) VALUES ($1)", [payoutsProcessingVersion]);
    }
    const recoveryGrantsVersion = "2026-12-recovery-grants-1";
    if (!(await client.query("SELECT version FROM ticketing_migrations WHERE version=$1", [recoveryGrantsVersion])).rowCount) {
      await client.query(`
  CREATE TABLE IF NOT EXISTS recovery_grants (
    event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
    buyer_email TEXT NOT NULL,
    org_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    digest TEXT NOT NULL UNIQUE,
    pin_hash TEXT NOT NULL,
    access_failed_attempts INTEGER NOT NULL DEFAULT 0,
    access_locked_until TIMESTAMPTZ,
    access_revoked_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (event_id, buyer_email)
  );
`);
      await client.query("INSERT INTO ticketing_migrations(version) VALUES ($1)", [recoveryGrantsVersion]);
    }
    const version = "2026-12-order-references-1";
    if ((await client.query("SELECT version FROM ticketing_migrations WHERE version=$1", [version])).rowCount) return;
    await upgradeTicketsInTransaction(client);
    await client.query(`
  ALTER TABLE orders ADD COLUMN IF NOT EXISTS is_test BOOLEAN NOT NULL DEFAULT FALSE;
  ALTER TABLE orders
    ADD COLUMN IF NOT EXISTS access_digest TEXT,
    ADD COLUMN IF NOT EXISTS access_pin_hash TEXT,
    ADD COLUMN IF NOT EXISTS access_failed_attempts INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS access_locked_until TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS access_revoked_at TIMESTAMPTZ;
  CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_access_digest ON orders(access_digest);
  ALTER TABLE tickets ADD COLUMN IF NOT EXISTS access_digest TEXT;
  CREATE UNIQUE INDEX IF NOT EXISTS idx_tickets_access_digest ON tickets(access_digest);
  ALTER TABLE events
    ADD COLUMN IF NOT EXISTS contact_email TEXT NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS contact_phone TEXT NOT NULL DEFAULT '';
  ALTER TABLE app_users
    ADD COLUMN IF NOT EXISTS password_hash TEXT,
    ADD COLUMN IF NOT EXISTS reset_digest TEXT,
    ADD COLUMN IF NOT EXISTS reset_expires TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS session_version INTEGER NOT NULL DEFAULT 0;
  CREATE UNIQUE INDEX IF NOT EXISTS idx_users_reset_digest ON app_users(reset_digest) WHERE reset_digest IS NOT NULL;
  CREATE UNIQUE INDEX IF NOT EXISTS idx_users_regular_email ON app_users(lower(email)) WHERE role <> 'door';
  CREATE UNIQUE INDEX IF NOT EXISTS idx_users_door_email ON app_users(org_id, lower(email)) WHERE role = 'door';
  ALTER TABLE app_users DROP CONSTRAINT IF EXISTS app_users_email_key;
`);
    await initOutbox(client);
    await client.query(`CREATE TABLE IF NOT EXISTS event_covers (
  event_id TEXT PRIMARY KEY REFERENCES events(id) ON DELETE CASCADE,
  version UUID NOT NULL,
  image BYTEA NOT NULL
);
CREATE TABLE IF NOT EXISTS "session" (sid varchar PRIMARY KEY, sess json NOT NULL, expire timestamp(6) NOT NULL);
CREATE INDEX IF NOT EXISTS "IDX_session_expire" ON "session" (expire);
CREATE TABLE IF NOT EXISTS ticketing_rate_limits (
  bucket TEXT NOT NULL, key TEXT NOT NULL, hits INTEGER NOT NULL, expires_at TIMESTAMPTZ NOT NULL,
  PRIMARY KEY (bucket,key)
);
CREATE INDEX IF NOT EXISTS idx_rate_limit_expiry ON ticketing_rate_limits(expires_at);
CREATE TABLE IF NOT EXISTS ticket_recovery (
  event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  buyer_email TEXT NOT NULL, id TEXT NOT NULL UNIQUE, session_digest TEXT NOT NULL, code_hash TEXT NOT NULL,
  sent_at TIMESTAMPTZ NOT NULL DEFAULT now(), expires_at TIMESTAMPTZ NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0, consumed_at TIMESTAMPTZ, PRIMARY KEY (event_id,buyer_email)
);
CREATE INDEX IF NOT EXISTS idx_ticket_recovery_expiry ON ticket_recovery(expires_at);
CREATE INDEX IF NOT EXISTS idx_orders_recovery_email ON orders(event_id,lower(buyer_email)) WHERE status='paid';`);
    await upgradeOrderReferences(client);
    await client.query("INSERT INTO ticketing_migrations(version) VALUES ($1)", [version]);
  }).catch((error) => { databaseReady = undefined; throw error; });
  // Flip the readiness flag once migrations finish so the /api gate opens.
  databaseReady.then(() => { dbReady = true; }, () => {});
  return databaseReady;
}

export default app;
