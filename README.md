# Ticketing System

A multi-organization event **ticketing platform**, built with **React (Vite)** on
the front end and an **Express + PostgreSQL** API on the back end.

It covers the whole flow:

- **Public site** — browse events, pick ticket tiers, check out, and get a QR ticket.
- **Organization registration** — anyone can apply to host events (goes to _pending_).
- **Organizer dashboard** — manage events, ticket tiers, guests, promo codes,
  door PINs and team members, with live sales KPIs.
- **Platform admin panel** — approve/suspend organizations, manage all users,
  and oversee every event and order across the platform.
- **Door scanner** — staff open the scanner with a PIN and scan each guest's
  unique ticket QR code using a camera, ticket image, or handheld reader.

## Security & payments

Modeled on the kkrgenai production security stack:

- **Helmet** secure headers, **compression**, `x-powered-by` disabled.
- **CORS allow-list** with credentials (no wildcard reflection).
- **express-session** cookies: `httpOnly`, `sameSite`, `Secure` in production.
- **Rate limiting** — a global limiter plus strict limiters on checkout,
  registration and door check-in.
- **CSRF** double-submit tokens (`GET /api/csrf-token` + `x-csrf-token` header).
- **Cloudflare Turnstile** captcha on registration and checkout — **fails closed**.
- **Stripe** Checkout (test mode) with a **raw-body, signature-verified webhook**,
  plus a safe **demo mode** when no key is set.

## Prerequisites

- **Node.js** 18+ (tested on 25).
- **PostgreSQL** running locally (tested on PostgreSQL 18).

## Setup

```sh
npm install
cp .env.example .env        # then edit DATABASE_URL etc.
npm run db:init             # creates tables and seeds sample data
npm run dev:all             # runs the Vite app (5173) and the API (4000)
```

Open http://localhost:5173.

> `npm run db:init` **drops and recreates** every table, then seeds fresh demo
> data — run it any time you want a clean slate.

### Environment

See [.env.example](.env.example). The important ones:

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | PostgreSQL connection string. URL-encode special chars in the password (`@` → `%40`). |
| `SESSION_SECRET` | Signs sessions and CSRF tokens. Use a long random value. |
| `CORS_ORIGINS` | Comma-separated browser origins allowed to call the API. |
| `TURNSTILE_SECRET_KEY` / `TURNSTILE_SITE_KEY` | Cloudflare Turnstile. Leave empty and set `TURNSTILE_SKIP=true` for local dev. |
| `STRIPE_SECRET_KEY` | A `sk_test_…` key enables real Stripe Checkout; empty = demo mode. |
| `STRIPE_WEBHOOK_SECRET` | `whsec_…` signing secret for `POST /api/stripe/webhook`. |

## Demo accounts

Set `AUTH_DEMO_ENABLED=true` for local development and sign in at `/login`
using password `000000` for a seeded account that has no password. Other
accounts set their password using the emailed link from `/forgot-password`.

| Email | Role |
|---|---|
| `admin@example.com` | Platform admin |
| `organizer@maple-lantern.example.com` | Organizer (Maple Lantern) |
| `organizer@sree-events.example.com` | Organizer (Sree Events) |
| `door@maple-lantern.example.com` | Door staff |

Door PIN for Maple Lantern's Main Door: **202700**.

### Transactional email

Set `APP_PUBLIC_URL` to the public website origin for ticket and recovery links.
Configure `EMAIL_HOST`, `EMAIL_PORT`, `EMAIL_USER`, `EMAIL_PASS`, and
`EMAIL_RECEIVER` in the server environment. Local setups can point
`EMAIL_ENV_FILE` at the KKRGENAI backend configuration. The API reads its SMTP
settings directly from that file. Sender indexes can be assigned by email
category using the `EMAIL_SENDER_*` settings in `.env.example`.

Booking confirmations, organizer updates, invitations, contact messages, and
event changes use a PostgreSQL delivery queue. Password reset links are sent
directly by email and expire after 30 minutes. For local testing, set
`EMAIL_CAPTURE_DIR` to a private temporary directory to write messages there
as `.eml` files.

Copy the organization-specific door staff sign-in link from **Team management**.
The Maple Lantern demo link is `/door/sign-in/org_maple`. Staff sign in with
their assigned email and password, enter the door PIN, then select **Start camera**.
Door staff accounts are scoped to their organization. The same email can
also have a regular organizer account and book public tickets.
Camera access requires HTTPS or localhost. A handheld scanner can enter a QR
token in the **Ticket token** field, where staff can also paste the token.
Organizers see a new PIN when they create it in **Door access**. Share it
privately with staff.

When upgrading an existing database, start the API to assign a unique QR
token to each ticket. Existing ticket links and recorded admissions are
preserved.

## Scripts

| Script | Does |
|---|---|
| `npm run dev` | Vite dev server only (port 5173) |
| `npm run server` | Express API only (port 4000) |
| `npm run dev:all` | Both together |
| `npm run db:init` | Recreate schema + seed |
| `npm run build` | Production build of the front end |

## Project structure

```
server/
  index.js            Express API (all routes + Stripe + webhook)
  db/
    pool.js           pg connection pool
    schema.sql        tables
    seed.sql          sample data
    init.js           applies schema + seed
  security/
    csrf.js           double-submit CSRF
    rate-limit.js     limiters
    turnstile.js      Cloudflare Turnstile (fail-closed)
    stripe.js         Stripe client (or demo mode)
src/
  context/            DataContext (API snapshot) + AuthContext (demo auth)
  data/api.js         fetch client (credentials + CSRF)
  components/         layouts, UI atoms, Turnstile, QR
  pages/
    public/           landing, events, event detail, ticket, payment return
    auth/             login, organization registration
    organizer/        dashboard, events, editor, guests, promos, doors, team
    platform/         overview, organizations, org detail, users, events
    door/             scanner
```

## How checkout works

- **Demo mode** (no Stripe key): the browser posts the cart to `/api/checkout`,
  which issues tickets immediately.
- **Stripe mode** (test key set): the browser calls
  `/api/payments/create-checkout-session`, redirects to Stripe Checkout, and on
  return `/payment/return` finalizes the order (idempotent on the Stripe session
  id). The signed webhook records it server-side as well, so a closed tab still
  gets tickets.
