// Rate limiters, modeled on the kkrgenai security setup.
import rateLimit from "express-rate-limit";

// Coarse DoS guard for the whole API.
export const globalLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 200,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many requests. Please slow down." },
});

// Strict limiter for sensitive write paths (checkout, registration) to blunt
// abuse — 20 attempts / 5 min per IP.
export const strictLimiter = rateLimit({
  windowMs: 5 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many attempts. Please try again later." },
});

// Door check-in happens in rapid bursts by trusted staff — generous ceiling
// that still caps a runaway script: 150 scans / minute per IP.
export const checkinLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 150,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many scans. Please slow down." },
});

export const doorUnlockLimiter = rateLimit({
  windowMs: 5 * 60 * 1000,
  max: 20,
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many PIN attempts. Please try again later." },
});
