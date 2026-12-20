import { randomUUID } from "node:crypto";
import { deliverEmail, mailEnabled, validEmail } from "./delivery.js";

export async function initOutbox(db) {
  await db.query(`CREATE TABLE IF NOT EXISTS email_outbox (
    id TEXT PRIMARY KEY, delivery_key TEXT UNIQUE, message JSONB NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0, next_attempt TIMESTAMPTZ NOT NULL DEFAULT now(),
    sent_at TIMESTAMPTZ, failed_at TIMESTAMPTZ
  );
  CREATE INDEX IF NOT EXISTS idx_email_outbox_pending ON email_outbox(next_attempt) WHERE sent_at IS NULL AND failed_at IS NULL;
  `);
}

export async function queueEmail(db, message, key = null) {
  if (!mailEnabled || !validEmail(message.to)) return;
  await db.query(`INSERT INTO email_outbox(id, delivery_key, message) VALUES($1,$2,$3)
    ON CONFLICT (delivery_key) DO NOTHING`, [randomUUID(), key, JSON.stringify(message)]);
}

export async function drainEmailOutbox(db, limit = 4) {
  if (!mailEnabled) return;
  const deadline = Date.now() + 20_000;
  try {
    for (let i = 0; i < limit && Date.now() < deadline; i++) {
      const { rows } = await db.query(`UPDATE email_outbox SET attempts = attempts + 1, next_attempt = now() + interval '2 minutes'
        WHERE id = (SELECT id FROM email_outbox WHERE sent_at IS NULL AND failed_at IS NULL AND next_attempt <= now()
          ORDER BY next_attempt LIMIT 1 FOR UPDATE SKIP LOCKED) RETURNING *`);
      const job = rows[0];
      if (!job) return;
      try {
        await deliverEmail({ ...job.message, id: job.id });
        await db.query("UPDATE email_outbox SET sent_at=now(), message='{}' WHERE id=$1", [job.id]);
      } catch (error) {
        const permanent = job.attempts >= 5 || [550, 551, 553].includes(error.responseCode);
        console.error("Ticketing email delivery failed", { category: job.message.category, attempt: job.attempts, code: error.code || error.responseCode });
        await db.query(`UPDATE email_outbox SET next_attempt=now()+$2*interval '1 minute',
          failed_at=CASE WHEN $3 THEN now() END WHERE id=$1`, [job.id, 2 ** job.attempts, permanent]);
      }
    }
  } catch (error) {
    console.error("Ticketing email queue error", error.code || error.name);
  }
}

export function startEmailWorker(db) {
  if (!mailEnabled) return;
  let running = false;
  async function processQueue() {
    if (running) return;
    running = true;
    try { await drainEmailOutbox(db, 1); }
    finally { running = false; }
  }
  setInterval(processQueue, 1500).unref();
}
