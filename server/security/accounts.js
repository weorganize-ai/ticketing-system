import "dotenv/config";
import { randomBytes, createHash } from "node:crypto";
import { Router } from "express";
import argon2 from "argon2";
import { pool, query, transact } from "../db/pool.js";
import { mailEnabled, validEmail } from "../mail/delivery.js";
import { queueEmail } from "../mail/outbox.js";
import { accountEmail } from "../mail/templates.js";
import { requireTurnstile } from "./turnstile.js";
import { strictLimiter } from "./rate-limit.js";
import { newPasswordProblem, PASSWORD_MAX_LENGTH } from "../../src/lib/password.js";

const demoAccounts = new Set([
  "admin@example.com", "ops@example.com", "organizer@maple-lantern.example.com",
  "organizer@sree-events.example.com", "door@maple-lantern.example.com",
]);
export const demoSignInEnabled = process.env.NODE_ENV !== "production" && process.env.AUTH_DEMO_ENABLED === "true";
export function hashAccountPassword(password) {
  return argon2.hash(password);
}
const dummyHash = await argon2.hash(randomBytes(24).toString("base64url"));
const hashToken = (token) => createHash("sha256").update(token).digest("hex");
const emailAddress = (value) => typeof value === "string" ? value.trim().toLowerCase() : "";
const publicUser = (user) => ({
  id: user.id, email: user.email, name: user.name, role: user.role, orgId: user.org_id,
});

async function passwordMatchesAccount(user, password) {
  const matches = await argon2.verify(user?.password_hash || dummyHash, password);
  const demo = demoSignInEnabled && user && !user.password_hash && demoAccounts.has(emailAddress(user.email)) && password === "000000";
  return Boolean(user && (matches || demo));
}

export async function currentUser(req) {
  const login = req.session?.account;
  if (!login) return null;
  const { rows } = await query(
    `SELECT u.id,u.email,u.name,u.role,u.org_id FROM app_users u
     LEFT JOIN organizations o ON o.id=u.org_id
     WHERE u.id=$1 AND u.session_version=$2 AND (u.role <> 'door' OR o.status='active')`,
    [login.id, login.version]
  );
  return rows[0] || null;
}

export function accountRoute(handler) {
  return (req, res, next) => handler(req, res, next).catch((error) => {
    console.error("Ticketing account request failed", error.code || error.name);
    res.status(500).json({ error: "Couldn’t complete the account request. Please try again." });
  });
}

export const accounts = Router();

accounts.get("/session", accountRoute(async (req, res) => {
  res.set("Cache-Control", "no-store");
  const user = await currentUser(req);
  res.json({ user: user ? publicUser(user) : null });
}));

const accountScope = `(($2::text IS NULL AND u.role <> 'door') OR
  (u.role='door' AND u.org_id=$2 AND EXISTS (SELECT 1 FROM organizations o WHERE o.id=u.org_id AND o.status='active')))`;

accounts.post(["/sign-in", "/door/:orgId/sign-in"], strictLimiter, requireTurnstile, accountRoute(async (req, res) => {
  res.set("Cache-Control", "no-store");
  const email = emailAddress(req.body.email);
  const password = req.body.password;
  if (!validEmail(email) || typeof password !== "string" || !password || password.length > PASSWORD_MAX_LENGTH) {
    return res.status(401).json({ error: "Email or password is incorrect." });
  }
  const { rows: [user] } = await query(
    `SELECT u.* FROM app_users u WHERE lower(u.email)=$1 AND ${accountScope} LIMIT 1`,
    [email, req.params.orgId || null]
  );
  if (!await passwordMatchesAccount(user, password)) return res.status(401).json({ error: "Email or password is incorrect." });

  await new Promise((resolve, reject) => req.session.regenerate((error) => error ? reject(error) : resolve()));
  req.session.account = { id: user.id, version: user.session_version };
  res.json(publicUser(user));
}));

accounts.post("/sign-out", accountRoute(async (req, res) => {
  await new Promise((resolve, reject) => req.session.destroy((error) => error ? reject(error) : resolve()));
  res.clearCookie("connect.sid").sendStatus(204);
}));

accounts.post("/change-password", strictLimiter, requireTurnstile, accountRoute(async (req, res) => {
  res.set("Cache-Control", "no-store");
  const actor = await currentUser(req);
  if (!actor) return res.status(401).json({ error: "Sign in to change your password." });
  const { currentPassword, password } = req.body;
  const problem = newPasswordProblem(password);
  if (problem) return res.status(400).json({ error: problem });
  if (typeof currentPassword !== "string" || !currentPassword || currentPassword.length > PASSWORD_MAX_LENGTH) {
    return res.status(400).json({ error: "Enter your current password." });
  }
  if (currentPassword === password) return res.status(400).json({ error: "Choose a different new password." });

  const result = await transact(async (client) => {
    const { rows: [user] } = await client.query("SELECT * FROM app_users WHERE id=$1 AND session_version=$2 FOR UPDATE", [actor.id, req.session.account.version]);
    if (!user) return { status: 401, error: "Your session has expired. Sign in again." };
    if (!await passwordMatchesAccount(user, currentPassword)) return { status: 400, error: "Your current password is incorrect." };
    const passwordHash = await hashAccountPassword(password);
    const { rows: [updated] } = await client.query(
      `UPDATE app_users SET password_hash=$2, reset_digest=NULL, reset_expires=NULL, session_version=session_version+1
        WHERE id=$1 RETURNING id,email,name,role,org_id,session_version,
          (SELECT name FROM organizations WHERE id=app_users.org_id) AS organization_name`, [user.id, passwordHash]
    );
    if (mailEnabled) await queueEmail(client, accountEmail(updated, "changed"), `password-changed:${updated.id}:${updated.session_version}`);
    return { status: 200, user: updated };
  });
  if (result.status !== 200) return res.status(result.status).json({ error: result.error });
  await new Promise((resolve, reject) => req.session.regenerate((error) => error ? reject(error) : resolve()));
  req.session.account = { id: result.user.id, version: result.user.session_version };
  await new Promise((resolve, reject) => req.session.save((error) => error ? reject(error) : resolve()));
  res.json({ ok: true });
}));

accounts.post(["/forgot-password", "/door/:orgId/forgot-password"], strictLimiter, requireTurnstile, accountRoute(async (req, res) => {
  if (!mailEnabled) return res.status(503).json({ error: "Email delivery is temporarily unavailable." });
  const email = emailAddress(req.body.email);
  if (!validEmail(email)) return res.status(400).json({ error: "Enter a valid account email address." });
  const token = randomBytes(32).toString("base64url");
  await transact(async (client) => {
    const { rows: [user] } = await client.query(
      `UPDATE app_users SET reset_digest=$3, reset_expires=now()+interval '30 minutes'
      WHERE id=(SELECT u.id FROM app_users u WHERE lower(u.email)=$1 AND ${accountScope} LIMIT 1)
        AND (reset_expires IS NULL OR reset_expires <= now()+interval '29 minutes')
      RETURNING email,name,role,org_id,(SELECT name FROM organizations WHERE id=app_users.org_id) AS organization_name`,
      [email, req.params.orgId || null, hashToken(token)]
    );
    if (user) await queueEmail(client, accountEmail(user, "reset", token));
  });
  res.status(202).json({ accepted: true });
}));

accounts.post("/reset-password", strictLimiter, requireTurnstile, accountRoute(async (req, res) => {
  const { token, password } = req.body;
  const problem = newPasswordProblem(password);
  if (problem) return res.status(400).json({ error: problem });
  if (typeof token !== "string" || !/^[a-z\d_-]{43}$/i.test(token)) {
    return res.status(400).json({ error: "This reset link is invalid or has expired." });
  }
  const passwordHash = await hashAccountPassword(password);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows: [user] } = await client.query(
      `UPDATE app_users SET password_hash=$2, reset_digest=NULL, reset_expires=NULL, session_version=session_version+1
        WHERE reset_digest=$1 AND reset_expires>now()
        AND ($3::text IS NULL OR (role='door' AND org_id=$3))
        RETURNING id,email,name,session_version,role,org_id,
          (SELECT name FROM organizations WHERE id=app_users.org_id) AS organization_name`,
      [hashToken(token), passwordHash, req.body.orgId || null]
    );
    if (user && mailEnabled) await queueEmail(client, accountEmail(user, "changed"), `password-changed:${user.id}:${user.session_version}`);
    await client.query("COMMIT");
    if (!user) return res.status(400).json({ error: "This reset link is invalid or has expired." });
    if (user.role === "door") return res.json({ doorOrgId: user.org_id });
    res.sendStatus(204);
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}));
