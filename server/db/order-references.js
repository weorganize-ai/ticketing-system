import { createHash, randomInt } from "node:crypto";
import { eventInitials } from "./ticket-references.js";

function eventCode(eventId) {
  const idChars = eventId.replace(/^ev_/i, "").replace(/[^a-z0-9]/gi, "").toUpperCase() || "EVT";
  const available = [...idChars.padEnd(3, idChars)];
  const positions = createHash("sha256").update(eventId).digest();
  // Sample from the ID itself so each event keeps the same three characters.
  return [0, 1, 2].map((index) => available.splice(positions[index] % available.length, 1)[0]).join("");
}

function orderReferenceParts(event, firstTicket, sequence) {
  const ticketPrefix = firstTicket?.match(/^([\p{L}\p{N}]+-[A-Z]-\d)-/u)?.[1];
  const prefix = ticketPrefix || `${eventInitials(event.title)}-${String.fromCharCode(65 + randomInt(26))}-${randomInt(10)}`;
  return { prefix, suffix: `${eventCode(event.id)}-${String(sequence).padStart(4, "0")}` };
}

function availableReference({ prefix, suffix }, reserved) {
  const start = randomInt(26 * 26);
  for (let offset = 0; offset < 26 * 26; offset++) {
    const pair = (start + offset) % (26 * 26);
    const letters = String.fromCharCode(65 + Math.floor(pair / 26), 65 + pair % 26);
    const reference = `${prefix}-${letters}-${suffix}`;
    if (!reserved.has(reference)) return reference;
  }
  throw new Error("No order ID is available for this booking.");
}

export async function reserveOrderReference(client, eventId, firstTicket) {
  const { rows: [event] } = await client.query(`UPDATE events SET last_order_number=last_order_number+1
    WHERE id=$1 RETURNING id,title,last_order_number`, [eventId]);
  const parts = orderReferenceParts(event, firstTicket, event.last_order_number);
  // Different events can share the characters that appear in the reference.
  await client.query("SELECT pg_advisory_xact_lock(hashtext($1)::bigint)", [`order-reference:${parts.prefix}:${parts.suffix}`]);
  const { rows } = await client.query("SELECT order_number FROM orders WHERE order_number LIKE $1", [`${parts.prefix}-__-${parts.suffix}`]);
  return availableReference(parts, new Set(rows.map((order) => order.order_number)));
}

export async function upgradeOrderReferences(client) {
  await client.query(`
    ALTER TABLE events ADD COLUMN IF NOT EXISTS last_order_number BIGINT NOT NULL DEFAULT 0;
    ALTER TABLE orders ADD COLUMN IF NOT EXISTS order_number TEXT;
    CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_number ON orders(order_number);
  `);
  const { rows: missing } = await client.query(`
    SELECT o.id AS order_id, e.id, e.title, e.last_order_number, first_ticket.ticket_number
    FROM orders o JOIN events e ON e.id=o.event_id
    LEFT JOIN LATERAL (
      SELECT ticket_number FROM tickets WHERE order_id=o.id AND ticket_number IS NOT NULL
      ORDER BY seat_number NULLS LAST, id LIMIT 1
    ) first_ticket ON TRUE
    WHERE o.order_number IS NULL ORDER BY e.id,o.created_at,o.id
  `);
  if (!missing.length) return;

  const { rows: existing } = await client.query("SELECT order_number FROM orders WHERE order_number IS NOT NULL");
  const reserved = new Set(existing.map((order) => order.order_number));
  const counters = new Map();
  const references = missing.map((event) => {
    const sequence = (counters.get(event.id) ?? BigInt(event.last_order_number)) + 1n;
    counters.set(event.id, sequence);
    const reference = availableReference(orderReferenceParts(event, event.ticket_number, sequence), reserved);
    reserved.add(reference);
    return reference;
  });
  await client.query(`UPDATE orders o SET order_number=refs.reference
    FROM unnest($1::text[], $2::text[]) AS refs(id,reference) WHERE o.id=refs.id`,
  [missing.map((order) => order.order_id), references]);
  await client.query(`UPDATE events e SET last_order_number=counters.sequence
    FROM unnest($1::text[], $2::bigint[]) AS counters(id,sequence) WHERE e.id=counters.id`,
  [[...counters.keys()], [...counters.values()].map(String)]);
}
