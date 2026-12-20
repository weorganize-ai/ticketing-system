// Rate limiters, modeled on the kkrgenai security setup.
import rateLimit from "express-rate-limit";
import { query } from "../db/pool.js";

// Vercel runs multiple short-lived instances. Persist counters so restarting
// or switching instances cannot reset the password and door PIN limits.
class PostgresRateLimitStore {
  constructor(bucket) {
    this.bucket = bucket;
    this.prefix = `${bucket}:`;
  }
  init(options) { this.windowMs = options.windowMs; }
  async increment(key) {
    const { rows: [row] } = await query(`INSERT INTO ticketing_rate_limits (bucket,key,hits,expires_at)
      VALUES ($1,$2,1,now()+$3*interval '1 millisecond')
      ON CONFLICT (bucket,key) DO UPDATE SET
        hits=CASE WHEN ticketing_rate_limits.expires_at<=now() THEN 1 ELSE ticketing_rate_limits.hits+1 END,
        expires_at=CASE WHEN ticketing_rate_limits.expires_at<=now() THEN now()+$3*interval '1 millisecond' ELSE ticketing_rate_limits.expires_at END
      RETURNING hits,expires_at`, [this.bucket,key,this.windowMs]);
    return { totalHits: row.hits, resetTime: new Date(row.expires_at) };
  }
  async decrement(key) {
    await query("UPDATE ticketing_rate_limits SET hits=greatest(0,hits-1) WHERE bucket=$1 AND key=$2 AND expires_at>now()", [this.bucket,key]);
  }
  async resetKey(key) {
    await query("DELETE FROM ticketing_rate_limits WHERE bucket=$1 AND key=$2", [this.bucket,key]);
  }
}

const persistentStore = (bucket) => process.env.VERCEL === "1" ? { store: new PostgresRateLimitStore(bucket) } : {};

// Coarse DoS guard for the whole API.
export const globalLimiter = rateLimit({
  ...persistentStore("global"),
  windowMs: 60 * 1000,
  max: 200,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many requests. Please slow down." },
});

// Strict limiter for sensitive write paths (checkout, registration) to blunt
// abuse — 20 attempts / 5 min per IP.
export const strictLimiter = rateLimit({
  ...persistentStore("strict"),
  windowMs: 5 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many attempts. Please try again later." },
});

// Door check-in happens in rapid bursts by trusted staff — generous ceiling
// that still caps a runaway script: 150 scans / minute per IP.
export const checkinLimiter = rateLimit({
  ...persistentStore("checkin"),
  windowMs: 60 * 1000,
  max: 150,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many scans. Please slow down." },
});

export const doorUnlockLimiter = rateLimit({
  ...persistentStore("door-unlock"),
  windowMs: 5 * 60 * 1000,
  max: 20,
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many PIN attempts. Please try again later." },
});
