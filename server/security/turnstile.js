// Cloudflare Turnstile server-side verification — FAILS CLOSED.
// Modeled on the kkrgenai security module.
//
// Set TURNSTILE_SECRET_KEY in .env (Cloudflare dashboard → Turnstile). Without
// it, every captcha check is REJECTED, UNLESS TURNSTILE_SKIP=true is set for
// local development (ignored when NODE_ENV=production). A missing token or any
// verify/network error also returns false, so the captcha can't be bypassed by
// dropping the token or blocking siteverify.

function skipAllowed() {
  const skip = String(process.env.TURNSTILE_SKIP || "").trim().toLowerCase() === "true";
  return skip && String(process.env.NODE_ENV || "").trim() !== "production";
}

if (!process.env.TURNSTILE_SECRET_KEY) {
  console.warn(
    skipAllowed()
      ? "⚠️  Turnstile: no secret and TURNSTILE_SKIP=true — captcha checks are SKIPPED (local dev only)."
      : "⚠️  Turnstile: no TURNSTILE_SECRET_KEY — captcha checks will be REJECTED until it is set (or TURNSTILE_SKIP=true for dev)."
  );
}

export async function verifyTurnstile(token, ip) {
  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (!secret) return skipAllowed(); // not configured — reject, unless dev skip
  if (typeof token !== "string" || !token || token.length > 2048) return false;

  try {
    const body = new URLSearchParams();
    body.append("secret", secret);
    body.append("response", token);
    if (ip) body.append("remoteip", ip);

    const r = await fetch(
      "https://challenges.cloudflare.com/turnstile/v0/siteverify",
      { method: "POST", body, signal: AbortSignal.timeout(5000) }
    );
    const data = await r.json();
    return r.ok && data.success === true;
  } catch (err) {
    // Secret configured → operator opted into enforcement → fail CLOSED.
    console.error("⚠️  Turnstile verify error (rejected):", err.message);
    return false;
  }
}

// Express middleware: requires a valid Turnstile token in body.turnstileToken.
// No-op (passes through) only when skip is allowed in dev.
export function requireTurnstile(req, res, next) {
  const token = req.body?.turnstileToken;
  verifyTurnstile(token, req.ip).then((ok) => {
    if (ok) return next();
    res.status(403).json({ error: "Captcha verification failed. Please try again." });
  });
}
