// Stripe helper. Returns a configured client when STRIPE_SECRET_KEY is set,
// otherwise null so the app falls back to demo checkout.
import Stripe from "stripe";

let client = null;
const key = String(process.env.STRIPE_SECRET_KEY || "").trim();

if (key) {
  client = new Stripe(key);
  console.log(`💳 Stripe: enabled (${/^(sk|rk)_live_/.test(key) ? "live" : "test"} key detected).`);
} else {
  console.log("💳 Stripe: not configured — checkout runs in DEMO mode (no real payment).");
}

export const stripe = client;
export const stripeEnabled = () => !!client;
