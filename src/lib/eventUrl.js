// Canonical public URL for an event: /events/<slug>/<id>.
// The id guarantees the correct event opens even when two organizations have
// events whose titles slugify the same; the slug is kept for readability.
export function eventPath(event) {
  if (!event) return "/events";
  const slug = event.slug || "event";
  return `/events/${encodeURIComponent(slug)}/${encodeURIComponent(event.id)}`;
}
