import "dotenv/config";
import { readFileSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import dotenv from "dotenv";
import nodemailer from "nodemailer";

const reference = process.env.EMAIL_ENV_FILE ? dotenv.parse(readFileSync(process.env.EMAIL_ENV_FILE)) : {};
const setting = (key) => process.env[key]?.trim() || reference[key]?.trim() || "";
const host = setting("EMAIL_HOST");
const port = Number(setting("EMAIL_PORT") || 587);
const accounts = Array.from({ length: 12 }, (_, index) => {
  const user = setting(index ? `EMAIL_USER${index}` : "EMAIL_USER");
  const pass = setting(index ? `EMAIL_PASS${index}` : "EMAIL_PASS") || setting("EMAIL_PASS");
  return user && pass ? { user, pass } : null;
});
const captureDir = process.env.NODE_ENV !== "production" ? process.env.EMAIL_CAPTURE_DIR : null;
const capture = captureDir ? nodemailer.createTransport({ streamTransport: true, buffer: true, newline: "unix" }) : null;
const senders = host ? accounts.map((account) => account && ({
  address: account.user,
  transport: nodemailer.createTransport({
    host, port, secure: port === 465, requireTLS: port !== 465, auth: account,
    connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 20000,
  }),
})) : [];
const channel = { booking: 0, organization: 1, account: 2, contact: 3, event: 4 };
const defaultSender = senders.find(Boolean);

export const mailEnabled = Boolean(capture || defaultSender);
export const supportRecipient = setting("EMAIL_RECEIVER").split(",").map((address) => address.trim()).find(validEmail) || "";

export function validEmail(value) {
  return typeof value === "string" && value.length <= 254 &&
    /^[a-z\d.!#$%&'*+/=?^_`{|}~-]+@(?:[a-z\d](?:[a-z\d-]*[a-z\d])?\.)+[a-z\d-]+$/i.test(value);
}

export function publicLink(path) {
  const vercelHost = process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL;
  const fallback = process.env.VERCEL === "1" && vercelHost ? `https://${vercelHost}` : process.env.NODE_ENV !== "production" ? "http://localhost:5173" : "";
  const configured = process.env.APP_PUBLIC_URL?.trim();
  const localUrl = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(?:[:/]|$)/i;
  const base = configured && !(process.env.VERCEL === "1" && process.env.NODE_ENV === "production" && localUrl.test(configured)) ? configured : fallback;
  const url = new URL(base);
  if (process.env.NODE_ENV === "production" && url.protocol !== "https:") throw new Error("Set APP_PUBLIC_URL to the public HTTPS website.");
  return new URL(path, url).href;
}

function senderFor(category) {
  const index = Number(process.env[`EMAIL_SENDER_${category.toUpperCase()}`] ?? channel[category]);
  return senders[index] || defaultSender;
}

export async function deliverEmail(message) {
  const sender = senderFor(message.category);
  const transport = capture || sender?.transport;
  if (!transport) throw new Error("Email delivery is unavailable.");
  const { to, replyTo, subject, text, html } = message;
  const result = await transport.sendMail({
    from: { name: "Ticketing", address: capture ? "ticketing@example.test" : sender.address },
    to: { address: to, name: "" }, replyTo: replyTo ? { address: replyTo, name: "" } : undefined,
    subject, text, html, messageId: message.id ? `<${message.id}@${capture ? "example.test" : sender.address.split("@")[1]}>` : undefined,
    disableFileAccess: true, disableUrlAccess: true,
  });
  if (capture) {
    await mkdir(captureDir, { recursive: true });
    await writeFile(join(captureDir, `${randomUUID()}.eml`), result.message, { flag: "wx", mode: 0o600 });
  }
}

export async function verifyEmailTransport(category = "booking") {
  return senderFor(category)?.transport.verify() ?? false;
}
