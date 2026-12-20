import { randomInt } from "node:crypto";

const eventDate = new Intl.DateTimeFormat("en-GB", {
  timeZone: process.env.EVENT_TIME_ZONE || "Asia/Kolkata",
  day: "2-digit",
  month: "2-digit",
  year: "2-digit",
});

export function eventInitials(title) {
  const words = title.normalize("NFKD").replace(/\p{M}/gu, "").match(/[\p{L}\p{N}]+/gu) || [];
  return words.map((word) => [...word][0]).join("").toUpperCase() || "EVT";
}

function referenceParts(event) {
  const initials = eventInitials(event.title);
  const date = eventDate.format(event.event_date).replaceAll("/", "-");
  return { initials, date, digits: Math.max(4, String(event.capacity).length) };
}

function nextReference({ initials, date, digits }, seat, reserved) {
  const serial = String(seat).padStart(digits, "0");
  const start = randomInt(260);
  for (let offset = 0; offset < 260; offset++) {
    const pair = (start + offset) % 260;
    const letter = String.fromCharCode(65 + Math.floor(pair / 10));
    const reference = `${initials}-${letter}-${pair % 10}-${date}-${serial}`;
    if (!reserved.has(reference)) {
      reserved.add(reference);
      return reference;
    }
  }
  throw new Error("No ticket ID is available for this event and seat number.");
}

export async function reserveTicketReferences(client, eventId, orgId, count) {
  const { rows: [event] } = await client.query(
    `UPDATE events SET last_ticket_number = last_ticket_number + $3
      WHERE id = $1 AND org_id = $2
      RETURNING title, event_date, capacity, last_ticket_number`,
    [eventId, orgId, count]
  );
  if (!event) throw new Error("Event not found for this organization.");

  const parts = referenceParts(event);
  // Different events can have the same initials and date.
  await client.query("SELECT pg_advisory_xact_lock(hashtext($1)::bigint)", [
    `ticket-reference:${parts.initials}:${parts.date}`,
  ]);
  const { rows } = await client.query("SELECT ticket_number FROM tickets WHERE ticket_number LIKE $1", [
    `${parts.initials}-_-_-${parts.date}-%`,
  ]);
  const reserved = new Set(rows.map((row) => row.ticket_number));
  return Array.from({ length: count }, (_, index) => {
    const seat = event.last_ticket_number - count + index + 1;
    return { seat, reference: nextReference(parts, seat, reserved) };
  });
}

async function backfillTicketReferences(client) {
  const { rows: missing } = await client.query(
    `SELECT t.id, t.event_id, e.title, e.event_date, e.capacity, e.last_ticket_number
       FROM tickets t
       JOIN events e ON e.id = t.event_id
       JOIN orders o ON o.id = t.order_id
      WHERE t.ticket_number IS NULL
      ORDER BY t.event_id, o.created_at, o.id, t.id`
  );
  if (!missing.length) return;
  const { rows } = await client.query("SELECT ticket_number FROM tickets WHERE ticket_number IS NOT NULL");
  const reserved = new Set(rows.map((row) => row.ticket_number));
  const counters = new Map();
  const ids = [];
  const references = [];
  const seats = [];
  let eventId;
  let parts;
  for (const ticket of missing) {
    if (eventId !== ticket.event_id) {
      eventId = ticket.event_id;
      parts = referenceParts(ticket);
      counters.set(eventId, ticket.last_ticket_number);
    }
    const seat = counters.get(eventId) + 1;
    counters.set(eventId, seat);
    ids.push(ticket.id);
    references.push(nextReference(parts, seat, reserved));
    seats.push(seat);
  }
  await client.query(
    `UPDATE tickets t SET ticket_number = refs.reference, seat_number = refs.seat
       FROM unnest($1::text[], $2::text[], $3::int[]) AS refs(id, reference, seat)
      WHERE t.id = refs.id`,
    [ids, references, seats]
  );
  await client.query(
    `UPDATE events e SET last_ticket_number = counts.seat
       FROM unnest($1::text[], $2::int[]) AS counts(event_id, seat)
      WHERE e.id = counts.event_id`,
    [[...counters.keys()], [...counters.values()]]
  );
}

export async function upgradeTicketsInTransaction(client) {
  await client.query(`
      ALTER TABLE events ADD COLUMN IF NOT EXISTS last_ticket_number INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE tickets
        ADD COLUMN IF NOT EXISTS admission_token TEXT NOT NULL DEFAULT ('T1.' || gen_random_uuid()::text),
        ADD COLUMN IF NOT EXISTS used_by_name TEXT,
        ADD COLUMN IF NOT EXISTS ticket_number TEXT,
        ADD COLUMN IF NOT EXISTS seat_number INTEGER;
      CREATE UNIQUE INDEX IF NOT EXISTS idx_tickets_admission_token ON tickets(admission_token);
      CREATE UNIQUE INDEX IF NOT EXISTS idx_tickets_ticket_number ON tickets(ticket_number);
      CREATE UNIQUE INDEX IF NOT EXISTS idx_tickets_event_seat ON tickets(event_id, seat_number);
    `);
  await backfillTicketReferences(client);
}

export async function upgradeTickets(pool) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await upgradeTicketsInTransaction(client);
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
