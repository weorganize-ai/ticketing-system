import { createHash, randomUUID, randomInt } from "node:crypto";
import argon2 from "argon2";

export const bookingDigest = (token) => createHash("sha256").update(token).digest("hex");
export const verifyBookingPin = (hash, pin) => argon2.verify(hash, pin);

export function newTicketAccess() {
  const token = `P1.${randomUUID()}`;
  return { token, digest: bookingDigest(token) };
}

export async function newBookingAccess() {
  const access = newTicketAccess();
  const pin = String(randomInt(1000000)).padStart(6, "0");
  return { ...access, pin, pinHash: await argon2.hash(pin) };
}

export function bookingAccessStatus(order) {
  if (order.access_revoked_at) return "revoked";
  if (!order.access_digest) return "unissued";
  if (order.access_locked_until && new Date(order.access_locked_until).getTime() > Date.now()) return "locked";
  return "active";
}
