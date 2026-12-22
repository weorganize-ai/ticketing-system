// Payouts: encryption of bank account numbers at rest, display masking,
// platform-fee math and bank-detail validation. Modeled on the project's other
// security modules — fail closed, never leak secrets, validate on the server.
import crypto from "node:crypto";

// ---------- encryption (AES-256-GCM) ----------
// The key is derived from PAYOUT_ENC_KEY so any-length secret works. In
// production the secret must be set; in development we fall back to a secret
// derived from SESSION_SECRET so the feature still runs locally.
const rawKey =
  process.env.PAYOUT_ENC_KEY ||
  (process.env.NODE_ENV === "production"
    ? null
    : "dev|" + (process.env.SESSION_SECRET || "dev-insecure-secret"));
if (!rawKey && process.env.NODE_ENV === "production") {
  console.warn("⚠️  PAYOUT_ENC_KEY is not set — bank account numbers cannot be stored until it is.");
}
const KEY = rawKey ? crypto.createHash("sha256").update(rawKey).digest() : null;

export function encryptionReady() {
  return Boolean(KEY);
}

// Returns "v1:<base64(iv|tag|ciphertext)>".
export function encryptSecret(plain) {
  if (!KEY) throw new Error("Secure storage for bank details is not configured.");
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", KEY, iv);
  const ct = Buffer.concat([cipher.update(String(plain), "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return "v1:" + Buffer.concat([iv, tag, ct]).toString("base64");
}

export function decryptSecret(token) {
  if (!KEY) throw new Error("Secure storage for bank details is not configured.");
  if (typeof token !== "string" || !token.startsWith("v1:")) throw new Error("Stored bank details are unreadable.");
  const buf = Buffer.from(token.slice(3), "base64");
  const iv = buf.subarray(0, 12);
  const tag = buf.subarray(12, 28);
  const ct = buf.subarray(28);
  const decipher = crypto.createDecipheriv("aes-256-gcm", KEY, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ct), decipher.final()]).toString("utf8");
}

// ---------- masking ----------
export const last4 = (value) => String(value || "").replace(/\s+/g, "").slice(-4);
export const maskAccount = (digits) => (digits ? `•••• ${digits}` : "");

// ---------- platform-fee math ----------
export const DEFAULT_FEE_PERCENT = (() => {
  const n = Number(process.env.PLATFORM_FEE_PERCENT);
  return Number.isFinite(n) && n >= 0 && n <= 100 ? n : 5;
})();

export function validFeePercent(value) {
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 && n <= 100 && Math.round(n * 100) === n * 100;
}

// Effective fee: a per-org override wins over the platform default.
export const resolveFeePercent = (override, globalPercent) =>
  override === null || override === undefined ? Number(globalPercent) : Number(override);

export const feeCentsOn = (grossCents, feePercent) =>
  Math.round((Number(grossCents) * Number(feePercent)) / 100);

// Build the money breakdown for one org.
export function buildBalance(grossCents, committedCents, feePercent) {
  const gross = Math.max(0, Number(grossCents) || 0);
  const fee = feeCentsOn(gross, feePercent);
  const net = gross - fee;
  const committed = Math.max(0, Number(committedCents) || 0);
  const available = Math.max(0, net - committed);
  return { grossCents: gross, feePercent: Number(feePercent), feeCents: fee, netCents: net, committedCents: committed, availableCents: available };
}

// ---------- bank-detail validation ----------
const str = (v) => (typeof v === "string" ? v.trim() : "");
const within = (v, max) => str(v).length > 0 && str(v).length <= max;

// Returns { error } or { value } with normalized, storable fields.
export function validateBankDetails(body = {}) {
  const region = str(body.region).toUpperCase();
  if (region !== "IN" && region !== "INTL") return { error: "Choose a bank region (India or International)." };

  const accountHolder = str(body.accountHolder);
  const bankName = str(body.bankName);
  const accountNumber = str(body.accountNumber).replace(/\s+/g, "");
  if (!within(accountHolder, 140)) return { error: "Enter the account holder name (up to 140 characters)." };
  if (!within(bankName, 140)) return { error: "Enter the bank name (up to 140 characters)." };

  const currency = str(body.currency).toUpperCase() || (region === "IN" ? "INR" : "USD");
  if (!/^[A-Z]{3}$/.test(currency)) return { error: "Enter a 3-letter currency code (for example INR or USD)." };

  const value = {
    region, accountHolder, bankName, currency,
    accountNumber,
    accountType: str(body.accountType).toLowerCase() || null,
    ifsc: null, upiId: null, swift: null, routingNumber: null, country: null,
  };

  if (region === "IN") {
    if (!/^\d{9,18}$/.test(accountNumber)) return { error: "Enter a valid account number (9–18 digits)." };
    const ifsc = str(body.ifsc).toUpperCase();
    if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifsc)) return { error: "Enter a valid 11-character IFSC code (e.g. HDFC0001234)." };
    value.ifsc = ifsc;
    const upi = str(body.upiId);
    if (upi) {
      if (!/^[\w.\-]{2,256}@[a-zA-Z]{2,64}$/.test(upi)) return { error: "Enter a valid UPI ID (e.g. name@bank)." };
      value.upiId = upi;
    }
    if (value.accountType && !["savings", "current"].includes(value.accountType)) value.accountType = null;
  } else {
    if (!/^[A-Za-z0-9]{6,34}$/.test(accountNumber)) return { error: "Enter a valid IBAN or account number (6–34 letters or digits)." };
    const country = str(body.country).toUpperCase();
    if (!/^[A-Z]{2}$/.test(country)) return { error: "Enter the 2-letter bank country code (e.g. US, GB)." };
    value.country = country;
    const swift = str(body.swift).toUpperCase();
    const routing = str(body.routingNumber).replace(/\s+/g, "");
    if (swift && !/^[A-Z0-9]{8,11}$/.test(swift)) return { error: "Enter a valid 8–11 character SWIFT/BIC code." };
    if (routing && !/^\d{9}$/.test(routing)) return { error: "Enter a valid 9-digit routing number." };
    if (!swift && !routing) return { error: "Enter a SWIFT/BIC code or a 9-digit routing number." };
    value.swift = swift || null;
    value.routingNumber = routing || null;
    if (value.accountType && !["checking", "savings", "current"].includes(value.accountType)) value.accountType = null;
  }

  value.accountLast4 = last4(accountNumber);
  return { value };
}
