import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import app, { initializeDatabase } from "./app.js";
import { pool } from "./db/pool.js";
import { startEmailWorker } from "./mail/outbox.js";

const distDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "dist");
if (fs.existsSync(path.join(distDir, "index.html"))) {
  app.use(express.static(distDir));
  app.get(/^(?!\/api(?:\/|$)).*/, (_req, res) => res.sendFile(path.join(distDir, "index.html")));
  console.log("Serving built frontend from", distDir);
}

// Bind the port first so the API never refuses connections while the database
// connects and migrates. Until that finishes, app.js answers /api with a fast,
// retryable 503 (code "STARTING") instead of hanging — the client retries it.
const port = process.env.PORT || 4000;
const server = app.listen(port, () => {
  console.log(`API listening on http://localhost:${port} (starting…)`);
});
server.once("error", (error) => {
  if (error.code === "EADDRINUSE") console.error(`Port ${port} is already in use. Stop the existing API before starting another instance.`);
  else console.error("Could not start the API.", error);
  process.exit(1);
});

try {
  await initializeDatabase();
  startEmailWorker(pool);
  console.log("Database ready — API now serving requests.");
} catch (error) {
  console.error("Database initialization failed.", error);
  process.exit(1);
}
