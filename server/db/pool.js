// Shared PostgreSQL connection pool for the API server.
import "dotenv/config";
import pg from "pg";

const { Pool } = pg;

const connectionString =
  process.env.DATABASE_URL ||
  "postgres://postgres:postgres@localhost:5432/ticketing";

// Enable TLS for everything except a plainly-local database. Hosted providers
// (Supabase, Neon, RDS, …) require SSL; a local server does not offer it.
export function sslFor(cs) {
  if (!cs) return false;
  if (/@(localhost|127\.0\.0\.1|\[::1\])[:/]/i.test(cs)) return false;
  // Managed Postgres presents a chain this client can't always verify locally;
  // encrypt in transit without pinning a CA.
  return { rejectUnauthorized: false };
}

export const pool = new Pool({
  connectionString,
  ssl: sslFor(connectionString),
});

export const query = (text, params) => pool.query(text, params);

export async function transact(work) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await work(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
