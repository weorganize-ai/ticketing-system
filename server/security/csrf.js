// CSRF protection via double-submit cookie (csrf-csrf), modeled on the
// kkrgenai security module.
//
//   GET /api/csrf-token          -> { csrfToken }, sets the CSRF cookie
//   every POST/PUT/PATCH/DELETE under /api must send that token in the
//   "x-csrf-token" header. The cookie travels on its own.
//
// The token is tied to the express-session id, so it only fits this browser's
// session; another site can neither read the cookie nor set the header.
import crypto from "node:crypto";
import { doubleCsrf } from "csrf-csrf";

const crossSite = process.env.CROSS_SITE === "true";
const secure =
  process.env.NODE_ENV === "production" ||
  process.env.NODE_SECURE === "true" ||
  crossSite;
const sameSite = crossSite ? "none" : "lax";
// The __Host- prefix requires Secure + Path=/ + no Domain, which also holds for
// a cross-site SameSite=None cookie, so it is safe to keep when secure.
const cookieName = secure ? "__Host-tk.x-csrf-token" : "tk.x-csrf-token";
const secret =
  process.env.CSRF_SECRET ||
  crypto
    .createHash("sha256")
    .update("csrf|" + (process.env.SESSION_SECRET || "dev-insecure-secret"))
    .digest("hex");

const { generateToken, doubleCsrfProtection } = doubleCsrf({
  getSecret: () => secret,
  getSessionIdentifier: (req) => req.sessionID || "anonymous",
  cookieName,
  cookieOptions: { httpOnly: true, secure, sameSite, path: "/" },
  getCsrfTokenFromRequest: (req) => req.headers["x-csrf-token"],
});

// GET /api/csrf-token — save the session first so its id (which the token is
// tied to) stays the same on the next request.
export function tokenRoute(req, res) {
  if (!req.session.csrf) req.session.csrf = 1;
  // Reuse a valid token, or mint a new one after the session ID changes at sign-in.
  const csrfToken = generateToken(req, res, false, false);
  req.session.save((err) => {
    if (err) console.error("csrf session save:", err.message);
    res.set("Cache-Control", "no-store");
    res.json({ csrfToken });
  });
}

// app.use("/api", protect): refuses a state-changing request without a valid token.
export function protect(req, res, next) {
  doubleCsrfProtection(req, res, (err) => {
    if (err) {
      return res.status(403).json({
        error: "Session check failed — refresh the page and try again.",
        code: "EBADCSRFTOKEN",
      });
    }
    next();
  });
}
