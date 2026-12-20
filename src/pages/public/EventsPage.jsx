import { useEffect } from "react";
import { useSearchParams } from "react-router-dom";
import { useData } from "../../context/DataContext.jsx";
import { Empty } from "../../components/ui.jsx";
import EventCard from "../../components/EventCard.jsx";
import { EVENT_CATEGORIES } from "../../lib/eventCategories.js";

export default function EventsPage() {
  const { select, refresh } = useData();
  const [params, setParams] = useSearchParams();
  const q = params.get("q") || "";
  const cat = params.get("category") || "";
  const date = params.get("date") || "";
  const sort = params.get("sort") === "date" ? "date" : "newest";
  const fromDate = date ? new Date(`${date}T00:00:00`).getTime() : NaN;

  useEffect(() => {
    refresh();
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, [refresh]);

  const all = select.publicEvents();
  const categories = [...new Set([...EVENT_CATEGORIES, ...all.map((event) => event.category).filter(Boolean)])];
  const events = all.filter((e) => {
    const matchesQ = [e.title, e.venue, e.category, e.description].join(" ").toLowerCase().includes(q.trim().toLowerCase());
    const matchesCat = !cat || e.category === cat;
    const matchesDate = !Number.isFinite(fromDate) || new Date(e.date).getTime() >= fromDate;
    return matchesQ && matchesCat && matchesDate;
  }).sort((a, b) => {
    const dateOrder = new Date(a.date) - new Date(b.date);
    return sort === "date" ? dateOrder : (new Date(b.createdAt) - new Date(a.createdAt) || dateOrder);
  });

  function setFilter(key, value) {
    const p = new URLSearchParams(params);
    if (value) p.set(key, value); else p.delete(key);
    setParams(p, { replace: true });
  }

  return (
    <>
      <section className="public-listing-header">
        <div className="container">
          <p className="experience-eyebrow">What's on</p>
          <h1>Explore events</h1>
          <p>Find the experience you've been waiting for.</p>
        </div>
      </section>
      <div className="container">
        <div className="public-listing-filters">
          <label className="field" htmlFor="events-search">Search events
            <input id="events-search" type="search" placeholder="Event, artist or venue" value={q} onChange={(e) => setFilter("q", e.target.value)} />
          </label>
          <label className="field" htmlFor="events-date">From date
            <input id="events-date" type="date" value={date} onChange={(e) => setFilter("date", e.target.value)} />
          </label>
          <label className="field" htmlFor="events-sort">Sort by
            <select id="events-sort" aria-label="Sort by" value={sort} onChange={(e) => setFilter("sort", e.target.value === "newest" ? "" : e.target.value)}>
              <option value="newest">Newest added</option>
              <option value="date">Event date</option>
            </select>
          </label>
          {(q || cat || date || sort !== "newest") && <button className="btn public-outline-button" onClick={() => setParams({}, { replace: true })}>Clear filters</button>}
        </div>

        <div className="public-category-filters">
          <button className={`btn btn-sm ${!cat ? "btn-primary" : "btn-secondary"}`} onClick={() => setFilter("category", "")} aria-pressed={!cat}>
            All
          </button>
          {categories.map((c) => (
            <button
              key={c}
              className={`btn btn-sm ${cat === c ? "btn-primary" : "btn-secondary"}`}
              onClick={() => setFilter("category", c)}
              aria-pressed={cat === c}
            >
              {c}
            </button>
          ))}
        </div>

        {events.length === 0 ? (
          <Empty title="No events found">Try different keywords, categories or dates.</Empty>
        ) : (
          <>
            <p className="muted" style={{ marginBottom: "var(--sp-4)" }}>
              {events.length} event{events.length === 1 ? "" : "s"}
            </p>
            <div className="event-grid">
              {events.map((ev) => <EventCard key={ev.id} event={ev} />)}
            </div>
          </>
        )}
      </div>
    </>
  );
}
