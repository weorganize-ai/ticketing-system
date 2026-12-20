import { waitUntil } from "@vercel/functions";
import express from "express";

const api = express();
api.disable("x-powered-by");
let lastDrain = 0;

api.use(async (req, res) => {
  // Hosted preview environments use the same security settings as production.
  if (process.env.VERCEL_ENV === "preview" || process.env.VERCEL_ENV === "production") {
    process.env.NODE_ENV = "production";
  }

  let server;
  let pool;
  let drainEmailOutbox;
  try {
    server = await import("../server/app.js");
    ({ pool } = await import("../server/db/pool.js"));
    ({ drainEmailOutbox } = await import("../server/mail/outbox.js"));
    await server.initializeDatabase();
  } catch (error) {
    // DNS errors carry the failing hostname without the connection credentials.
    console.error("Ticketing API initialization failed:", error.code || error.message, error.hostname ? `host=${error.hostname}` : "");
    res.statusCode = 503;
    res.setHeader("Content-Type", "application/json");
    res.setHeader("Cache-Control", "no-store");
    res.end(JSON.stringify({ error: "The API database or configuration is unavailable. Check the deployment runtime logs." }));
    return;
  }

  if ((req.method !== "GET" && req.method !== "HEAD") || Date.now() - lastDrain > 60_000) {
    lastDrain = Date.now();
    const finished = new Promise((resolve) => {
      res.once("finish", resolve);
      res.once("close", resolve);
    });
    waitUntil(finished.then(() => drainEmailOutbox(pool)));
  }
  server.default(req, res);
});

// The Express export lets Express parse the original JSON, multipart and raw
// webhook bodies directly when running through Vercel's Node runtime.
export default api;
