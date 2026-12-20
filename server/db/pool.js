// Shared PostgreSQL connection pool for the API server.
import "dotenv/config";
import pg from "pg";
import { attachDatabasePool } from "@vercel/functions";

const { Pool } = pg;

const connectionString =
  process.env.DATABASE_URL ||
  "postgres://postgres:postgres@localhost:5432/ticketing";
const isVercel = process.env.VERCEL === "1";
if (isVercel && !process.env.DATABASE_URL) throw new Error("Set DATABASE_URL in the Vercel project environment.");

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
  ...(isVercel && { max: 1, idleTimeoutMillis: 5000, connectionTimeoutMillis: 10_000 }),
});
pool.on("error", (error) => console.error("PostgreSQL pool error:", error.code || error.name));
if (isVercel) attachDatabasePool(pool);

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
