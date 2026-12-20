// One-off migration: copy all data from a SOURCE database to a TARGET database.
// The target schema is rebuilt from schema.sql first, then every table is
// copied in foreign-key-safe order.
//
// Usage (PowerShell):
//   $env:SOURCE_DATABASE_URL="postgres://postgres:...@localhost:5432/ticketing"
//   $env:TARGET_DATABASE_URL="postgresql://postgres:...@db.<ref>.supabase.co:5432/postgres"
//   node server/db/migrate.js
import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { sslFor } from "./pool.js";

const { Pool } = pg;
const dir = path.dirname(fileURLToPath(import.meta.url));

const SOURCE = process.env.SOURCE_DATABASE_URL;
const TARGET = process.env.TARGET_DATABASE_URL || process.env.DATABASE_URL;

if (!SOURCE || !TARGET) {
  console.error("Set SOURCE_DATABASE_URL and TARGET_DATABASE_URL.");
  process.exit(1);
}

// Tables in dependency order (parents before children).
const TABLES = [
  "organizations",
  "app_users",
  "events",
  "event_covers",
  "ticket_tiers",
  "orders",
  "stripe_checkout_carts",
  "order_items",
  "tickets",
  "promos",
  "door_pins",
];

const source = new Pool({ connectionString: SOURCE, ssl: sslFor(SOURCE) });
const target = new Pool({ connectionString: TARGET, ssl: sslFor(TARGET) });

const ident = (c) => `"${c}"`;

async function copyTable(tbl) {
  const { rows } = await source.query(`SELECT * FROM ${ident(tbl)}`);
  if (rows.length === 0) return 0;

  const cols = Object.keys(rows[0]);
  const colList = cols.map(ident).join(", ");
  const CHUNK = 400;
  let done = 0;

  for (let i = 0; i < rows.length; i += CHUNK) {
    const slice = rows.slice(i, i + CHUNK);
    const params = [];
    const tuples = slice.map((row) => {
      const ph = cols.map((c) => {
        params.push(row[c]);
        return `$${params.length}`;
      });
      return `(${ph.join(", ")})`;
    });
    await target.query(
      `INSERT INTO ${ident(tbl)} (${colList}) VALUES ${tuples.join(", ")}
       ON CONFLICT DO NOTHING`,
      params
    );
    done += slice.length;
  }
  return done;
}

try {
  // 1. Rebuild the schema on the target.
  const schema = fs.readFileSync(path.join(dir, "schema.sql"), "utf8");
  await target.query(schema);
  console.log("✓ target schema rebuilt");

  // 2. Copy every table.
  let total = 0;
  for (const tbl of TABLES) {
    const n = await copyTable(tbl);
    total += n;
    console.log(`  ${tbl.padEnd(22)} ${n} rows`);
  }
  console.log(`✓ migration complete — ${total} rows copied`);
} catch (err) {
  console.error("Migration failed:", err.message);
  process.exitCode = 1;
} finally {
  await source.end();
  await target.end();
}
