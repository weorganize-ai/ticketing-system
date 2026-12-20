# Deployment

## Vercel (frontend and API in one project)

The original Vercel deployment contained only the Vite frontend, so `/api/state`
and `/api/health` returned 404. The project now includes `vercel.json` and
`api/index.js`, which forward API requests to the exported Express app while
Vercel serves the React build and its direct navigation URLs. PostgreSQL stores
sessions, booking data, security counters and queued emails. Database upgrades
are additive and run once per migration version.

### Vercel project settings

- Framework Preset: **Vite**.
- Root Directory: repository root.
- Build Command: `npm run build`.
- Output Directory: `dist`.
- Node.js version: 22.x or newer supported LTS.
- Leave `VITE_API_URL` unset so requests use the same HTTPS origin.

### Environment variables

In Vercel's **Settings → Environment Variables**, configure the server-side
settings for Production and Preview as applicable. The local `.env` is ignored
by Git and its values are not transferred automatically.

| Variable | Value |
|---|---|
| `DATABASE_URL` | Supabase **Connect → Transaction pooler** connection URI (port 6543). URL-encode the database password. The shared pooler supports IPv4 serverless connections. |
| `SESSION_SECRET` | A long, random secret configured consistently across function instances. |
| `APP_PUBLIC_URL` | Your public HTTPS website origin, for example `https://ticketing-system-tan-omega.vercel.app`. Vercel's production URL is the fallback when this is unset. |
| `TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY` | Your Cloudflare keys, with the Vercel website hostname allowed in Cloudflare. |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | Stripe credentials and the signing secret for `/api/stripe/webhook`. |
| `EMAIL_HOST`, `EMAIL_PORT`, `EMAIL_USER*`, `EMAIL_PASS*`, `EMAIL_RECEIVER` | Existing SMTP accounts and support address. Use server-side environment variables. |
| `CRON_SECRET` | A random secret for the scheduled outbox and session maintenance endpoint. |
| `NODEJS_HELPERS` | `0`, so Express can parse the original HTTP request body and verify Stripe signatures. Also configured in `vercel.json`. |

`ENABLE_TEST_PAYMENT`, `AUTH_DEMO_ENABLED`, and `TURNSTILE_SKIP` are local
development settings. Hosted preview and production functions enforce the
production security settings. The API starts the email outbox after requests
using Vercel's background-task API. A daily scheduled request also retries
pending messages. Set `CRON_SECRET` to enable that protected endpoint.

Use the existing initialized Supabase database. **Do not run `npm run db:init`**
against a database containing tickets or orders because that command resets
the schema and demo data.

After deploying the updated code, verify:

- `https://your-domain/api/health` returns `{"ok":true}`.
- `https://your-domain/api/state` returns JSON with the public event directory.
- Opening `/events`, `/login`, or a ticket link directly works after refresh.

If health returns 503, inspect the Vercel function runtime logs and confirm
`DATABASE_URL`, `SESSION_SECRET` and the Supabase pooler connection. If it returns
404, confirm the deployment includes `api/index.js` and `vercel.json`.

### Fix `ENOTFOUND` on Vercel

If the function logs a DNS error for a `db.<project-ref>.supabase.co` hostname,
open **Connect → Transaction pooler** in Supabase and copy the entire URI. The
direct database host can be IPv6-only, while the shared pooler supports IPv4.
Use the pooler username, which includes the project reference, and port `6543`.

```text
postgresql://postgres.<project-ref>:<URL-encoded-password>@<pooler-host>:6543/postgres
```

Replace `DATABASE_URL` in Vercel **Settings → Environment Variables** for the
environment that is failing, then redeploy. Use the current Supabase database
password. Open `/api/health` on the new deployment to verify the connection.

Vercel references: [Vite deployment](https://vercel.com/docs/frameworks/frontend/vite),
[Node.js Functions](https://vercel.com/docs/functions/runtimes/node-js), and
[Supabase connection methods](https://supabase.com/docs/guides/database/connecting-to-postgres).

---

## Alternative: one always-on Node service (API + frontend together)

The server now serves the built `dist/` folder itself, so one process hosts both
the React app and the API on a single origin — no CORS, same-site cookies, every
feature intact. Good hosts: **Render, Railway, Fly.io, a VPS**.

1. **Build and start** (locally this is `npm run serve`). On the host set the
   start command to build then run:
   - Build command: `npm install && npm run build`
   - Start command: `npm start`   (runs `node server/index.js`, which serves `dist/`)
2. **Environment variables** on the host (see `.env.example`):
   - `DATABASE_URL` — your Supabase connection string (keep `@` encoded as `%40`).
   - `NODE_ENV=production`
   - `SESSION_SECRET` — a long random string (required in production).
   - `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `TURNSTILE_SECRET_KEY`,
     `TURNSTILE_SITE_KEY`, and the `EMAIL_*` SMTP settings as needed.
   - Leave `VITE_API_URL`, `CORS_ORIGINS`, and `CROSS_SITE` **unset** — same-origin
     needs none of them.
3. Point the Stripe webhook at `https://your-app.onrender.com/api/stripe/webhook`.

That's it — visiting the host URL serves the app, and `/api/*` is the API.

---

## Alternative: Vercel frontend + separate API host (split hosting)

Keep the Vercel static site and run the API on an always-on host (Render, etc.).
Because the two live on different origins, cookies must travel cross-site.

**On the API host:**
- `NODE_ENV=production`
- `CROSS_SITE=true`  (sends session + CSRF cookies as `SameSite=None; Secure`)
- `CORS_ORIGINS=https://your-app.vercel.app`  (your exact Vercel origin)
- `SESSION_SECRET`, `DATABASE_URL`, and the Stripe/Turnstile/email vars.
- Both origins **must be HTTPS** (required for `SameSite=None; Secure`).

**On Vercel (frontend build):**
- `VITE_API_URL=https://your-api.onrender.com`

Redeploy Vercel after setting `VITE_API_URL` (it is baked in at build time).

> Note: Safari and some privacy modes block third-party cookies, which can break
> cross-site sessions. The single-service option above avoids this entirely.

---

## Local development

Nothing to configure. `npm run dev:all` starts Vite (5173) and the API (4000);
Vite proxies `/api` to the API (see `vite.config.js`), so the browser talks to
everything same-origin. Set `API_PROXY_TARGET` only if the API runs elsewhere.

Always stop a running `dev:all` (Ctrl+C) before starting another, or port 4000
stays held (`EADDRINUSE`).
