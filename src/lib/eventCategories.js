export const EVENT_CATEGORIES = [
  "Music", "Gala", "Theatre", "Sports", "Arts", "Festival", "Concert", "Film",
];

export function categoryImage(category) {
  const name = EVENT_CATEGORIES.find((item) => item.toLowerCase() === category?.toLowerCase());
  return name ? `/img/events/${name.toLowerCase()}.webp` : null;
}

const EVENT_ARTWORK = new Set([
  "diwali-night-of-lights",
  "indoor-climbing-cup",
  "city-half-marathon",
  "winter-poetry-evening",
  "summer-classical-series",
  "acoustic-open-mic",
  "a-doll-s-house-revival",
  "midnight-shakespeare",
]);

export function eventImage(category, slug) {
  return EVENT_ARTWORK.has(slug) ? `/img/events/${slug}.webp` : categoryImage(category);
}
