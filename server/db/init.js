// Applies schema.sql, then generates sample data (seed.js).
// Usage: npm run db:init
import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { pool } from "./pool.js";
import { seed } from "./seed.js";

const dir = path.dirname(fileURLToPath(import.meta.url));

async function runSql(file) {
  const sql = fs.readFileSync(path.join(dir, file), "utf8");
  await pool.query(sql);
  console.log(`✓ applied ${file}`);
}

try {
  await runSql("schema.sql");
  const stats = await seed();
  console.log(
    `✓ seeded ${stats.orgs} orgs · ${stats.events} events · ${stats.orders} orders · ` +
      `${stats.tickets} tickets (${stats.checkedIn} checked in)`
  );
  console.log("Database ready.");
} catch (err) {
  console.error("Database init failed:", err.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
