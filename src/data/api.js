// Client for the Express/PostgreSQL API.
// Sends the session cookie (credentials) and a CSRF token on every
// state-changing request, mirroring the server's double-submit protection.
//
// BASE resolution:
//   - VITE_API_URL set  -> use it (split hosting: frontend and API on
//     different origins, e.g. Vercel frontend + separate API host).
//   - not set in a build -> "" (same-origin): the API is served from the same
//     host as the page. This is the default so production never points at
//     localhost. For local dev, set VITE_API_URL=http://localhost:4000 in .env.
const configuredBase = (import.meta.env.VITE_API_URL ?? "").replace(/\/+$/, "");
const BASE = import.meta.env.PROD && /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(?:[:/]|$)/i.test(configuredBase) ? "" : configuredBase;

export function eventCoverUrl(path) {
  return path ? `${BASE}${path}` : null;
}

function eventBody(data, cover) {
  if (!(cover instanceof File)) return data;
  const body = new FormData();
  body.append("event", JSON.stringify(data));
  body.append("cover", cover);
  return body;
}

let csrfToken = null;

async function fetchCsrf() {
  const res = await fetch(`${BASE}/api/csrf-token`, { credentials: "include" });
  if (!res.ok) throw new Error("Could not obtain a security token.");
  const json = await res.json();
  csrfToken = json.csrfToken;
  return csrfToken;
}

const REQUEST_TIMEOUT_MS = 30000;
const STARTUP_MAX_RETRIES = 6;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function req(path, options = {}, retry = true, startupAttempt = 0) {
  const method = (options.method || "GET").toUpperCase();
  const mutating = method !== "GET" && method !== "HEAD";
  const multipart = options.body instanceof FormData;

  if (mutating && !csrfToken) await fetchCsrf();

  // Per-attempt timeout so a stalled connection (e.g. the dev proxy while the
  // API is still starting) can never leave a page spinning forever.
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  let res;
  try {
    res = await fetch(`${BASE}${path}`, {
      method,
      credentials: "include",
      signal: controller.signal,
      headers: {
        ...(!multipart && { "Content-Type": "application/json" }),
        ...(mutating ? { "x-csrf-token": csrfToken } : {}),
      },
      body: multipart ? options.body : options.body ? JSON.stringify(options.body) : undefined,
    });
  } catch (error) {
    // Aborted (timeout) or the connection failed outright. During the brief
    // server startup window the API may not be reachable yet — retry a few
    // times before surfacing an error.
    if (startupAttempt < STARTUP_MAX_RETRIES) {
      await sleep(700);
      return req(path, options, retry, startupAttempt + 1);
    }
    throw new Error("The server isn't responding. Please check your connection and try again.");
  } finally {
    clearTimeout(timer);
  }

  // Server is up but still migrating — it returns 503/STARTING. Retry quietly.
  if (res.status === 503 && startupAttempt < STARTUP_MAX_RETRIES) {
    let starting = false;
    try { starting = (await res.clone().json()).code === "STARTING"; } catch { /* ignore */ }
    if (starting) {
      await sleep(700);
      return req(path, options, retry, startupAttempt + 1);
    }
  }

  // Stale/invalid CSRF token — refresh once and retry.
  if (res.status === 403 && retry) {
    let code;
    try {
      code = (await res.clone().json()).code;
    } catch {
      /* ignore */
    }
    if (code === "EBADCSRFTOKEN") {
      await fetchCsrf();
      return req(path, options, false);
    }
  }

  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    let code;
    let lockedUntil;
    let scope;
    try {
      const j = await res.json();
      if (j.error) msg = j.error;
      code = j.code;
      lockedUntil = j.lockedUntil;
      scope = j.scope;
    } catch {
      /* ignore */
    }
    throw Object.assign(new Error(msg), { status: res.status, code, lockedUntil, scope });
  }
  return res.status === 204 ? null : res.json();
}

export const api = {
  getConfig: () => req("/api/config"),
  getState: () => req("/api/state"),
  getContactRecipient: (query) => req(`/api/contact/recipient?${query}`),
  sendContact: (body) => req("/api/contact/message", { method: "POST", body }),
  getSession: () => req("/api/auth/session"),
  signIn: (email, password, turnstileToken, orgId) => req(
    orgId ? `/api/auth/door/${encodeURIComponent(orgId)}/sign-in` : "/api/auth/sign-in",
    { method: "POST", body: { email, password, turnstileToken } }
  ),
  signOut: () => req("/api/auth/sign-out", { method: "POST" }),
  requestPassword: (body, orgId) => req(orgId ? `/api/auth/door/${encodeURIComponent(orgId)}/forgot-password` : "/api/auth/forgot-password", { method: "POST", body }),
  resetPassword: (body) => req("/api/auth/reset-password", { method: "POST", body }),
  changePassword: (body) => req("/api/auth/change-password", { method: "POST", body }),

  registerOrganization: (data) => req("/api/organizations", { method: "POST", body: data }),
  setOrgStatus: (id, status) =>
    req(`/api/organizations/${id}/status`, { method: "PATCH", body: { status } }),
  rejectOrganization: (id, note) =>
    req(`/api/organizations/${id}/reject`, { method: "POST", body: { note } }),

  createUser: (data) => req("/api/users", { method: "POST", body: data }),
  updateUser: (id, data) => req(`/api/users/${id}`, { method: "PATCH", body: data }),
  deleteUser: (id) => req(`/api/users/${id}`, { method: "DELETE" }),

  createEvent: (data, cover) => req("/api/events", { method: "POST", body: eventBody(data, cover) }),
  updateEvent: (id, data, cover) => req(`/api/events/${id}`, { method: "PATCH", body: eventBody(data, cover) }),
  setEventStatus: (id, status) =>
    req(`/api/events/${id}/status`, { method: "PATCH", body: { status } }),
  deleteEvent: (id) => req(`/api/events/${id}`, { method: "DELETE" }),

  createTier: (data) => req("/api/tiers", { method: "POST", body: data }),
  updateTier: (id, data) => req(`/api/tiers/${id}`, { method: "PATCH", body: data }),
  deleteTier: (id) => req(`/api/tiers/${id}`, { method: "DELETE" }),

  checkout: (data) => req("/api/checkout", { method: "POST", body: data }),
  simulatePayment: (data) => req("/api/payments/simulate-success", { method: "POST", body: data }),
  createCheckoutSession: (data) =>
    req("/api/payments/create-checkout-session", { method: "POST", body: data }),
  finalizePayment: (sessionId) =>
    req("/api/payments/finalize", { method: "POST", body: { sessionId } }),
  getTicket: (code) => req(`/api/tickets/${encodeURIComponent(code)}`),
  requestTicketRecovery: (eventId, body) => req(`/api/events/${encodeURIComponent(eventId)}/ticket-recovery/request`, { method: "POST", body }),
  verifyTicketRecovery: (eventId, body) => req(`/api/events/${encodeURIComponent(eventId)}/ticket-recovery/verify`, { method: "POST", body }),
  getBookingAccess: (orgId, token) => req(`/api/booking-access/${encodeURIComponent(orgId)}/${encodeURIComponent(token)}`),
  unlockBookingAccess: (orgId, token, body) => req(`/api/booking-access/${encodeURIComponent(orgId)}/${encodeURIComponent(token)}/unlock`, { method: "POST", body }),
  getRecoveryAccess: (orgId, token) => req(`/api/recovery-access/${encodeURIComponent(orgId)}/${encodeURIComponent(token)}`),
  unlockRecoveryAccess: (orgId, token, body) => req(`/api/recovery-access/${encodeURIComponent(orgId)}/${encodeURIComponent(token)}/unlock`, { method: "POST", body }),
  revokeBookingAccess: (id) => req(`/api/orders/${encodeURIComponent(id)}/booking-access/revoke`, { method: "POST" }),
  sendBookingAccess: (id) => req(`/api/orders/${encodeURIComponent(id)}/booking-access/send`, { method: "POST" }),
  unlockDoor: (userId, pin) => req("/api/door/unlock", { method: "POST", body: { userId, pin } }),
  lockDoor: (doorId) => req("/api/door/lock", { method: "POST", body: { doorId } }),
  checkIn: (code, doorId) => req("/api/checkin", { method: "POST", body: { code, doorId } }),
  relatedTickets: (code, doorId) => req("/api/door/related-tickets", { method: "POST", body: { code, doorId } }),

  createPromo: (data) => req("/api/promos", { method: "POST", body: data }),
  togglePromo: (id) => req(`/api/promos/${id}/toggle`, { method: "PATCH" }),

  createDoorPin: (data) => req("/api/door-pins", { method: "POST", body: data }),
  revealDoorPin: (id) => req(`/api/door-pins/${encodeURIComponent(id)}/reveal`),
  toggleDoorPin: (id) => req(`/api/door-pins/${id}/toggle`, { method: "PATCH" }),

  savePayoutAccount: (data) => req("/api/payouts/account", { method: "PUT", body: data }),
  revealPayoutAccount: (orgId) => req(`/api/payouts/account/${encodeURIComponent(orgId)}/reveal`),
  requestPayout: (data) => req("/api/payouts/requests", { method: "POST", body: data }),
  cancelPayout: (id) => req(`/api/payouts/requests/${encodeURIComponent(id)}/cancel`, { method: "POST" }),
  approvePayout: (id) => req(`/api/payouts/requests/${encodeURIComponent(id)}/approve`, { method: "POST" }),
  processPayout: (id) => req(`/api/payouts/requests/${encodeURIComponent(id)}/process`, { method: "POST" }),
  rejectPayout: (id, adminNote) => req(`/api/payouts/requests/${encodeURIComponent(id)}/reject`, { method: "POST", body: { adminNote } }),
  markPayoutPaid: (id, reference) => req(`/api/payouts/requests/${encodeURIComponent(id)}/paid`, { method: "POST", body: { reference } }),
  setPayoutFee: (feePercent) => req("/api/payouts/settings", { method: "PUT", body: { feePercent } }),
  setOrgPayoutFee: (orgId, feePercent) => req(`/api/payouts/org/${encodeURIComponent(orgId)}/fee`, { method: "POST", body: { feePercent } }),
};

export function slugify(text) {
  return (text || "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60).replace(/-+$/g, "");
}
