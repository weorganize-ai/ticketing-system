# Deployment

## Why the Vercel error happened

The browser showed **"Can't reach the API server. Failed to fetch."** because the
Vite frontend was deployed to Vercel, but the Express/PostgreSQL API was not
running there. The client's API base URL also defaulted to
`http://localhost:4000`, so the deployed site tried to call a server on the
visitor's own machine, which does not exist.

This app is **stateful**: it uses server sessions, a CSRF double-submit cookie, a
background email worker, on-the-fly image processing (`sharp`), and a raw-body
Stripe webhook. That fits an **always-on Node service** far better than Vercel's
serverless functions (where the email worker would not run and cold starts break
long-lived state). The recommended path below reflects that.

---

## Recommended: one always-on Node service (API + frontend together)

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
