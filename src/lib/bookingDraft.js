// A short-lived booking draft kept in sessionStorage so a buyer's ticket
// selection and details survive the Stripe checkout round-trip. If they press
// Back or Cancel on Stripe, the event page reloads from scratch (fresh page
// load wipes React state); restoring the draft spares them re-typing everything.
//
// sessionStorage (not localStorage) is deliberate: it survives the redirect in
// the same tab but clears when the tab closes, so names/email aren't left behind
// on a shared computer. Drafts older than MAX_AGE_MS are ignored.

const KEY_PREFIX = "booking-draft:";
const MAX_AGE_MS = 2 * 60 * 60 * 1000; // 2 hours

const keyFor = (eventId) => `${KEY_PREFIX}${eventId}`;

export function saveBookingDraft(eventId, draft) {
  if (!eventId) return;
  try {
    sessionStorage.setItem(keyFor(eventId), JSON.stringify({ ...draft, savedAt: Date.now() }));
  } catch {
    // Storage unavailable (private mode / quota) — restoring is best-effort.
  }
}

export function loadBookingDraft(eventId) {
  if (!eventId) return null;
  try {
    const raw = sessionStorage.getItem(keyFor(eventId));
    if (!raw) return null;
    const draft = JSON.parse(raw);
    if (!draft || typeof draft !== "object") return null;
    if (!draft.savedAt || Date.now() - draft.savedAt > MAX_AGE_MS) {
      clearBookingDraft(eventId);
      return null;
    }
    return draft;
  } catch {
    return null;
  }
}

export function clearBookingDraft(eventId) {
  if (!eventId) return;
  try {
    sessionStorage.removeItem(keyFor(eventId));
  } catch {
    // Ignore.
  }
}
