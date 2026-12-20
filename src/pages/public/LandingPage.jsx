import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useData } from "../../context/DataContext.jsx";
import EventCard from "../../components/EventCard.jsx";
import ExperienceIcon from "../../components/ExperienceIcon.jsx";
import { EVENT_CATEGORIES, categoryImage } from "../../lib/eventCategories.js";

const CATEGORY_NAMES = {
  Music: "Live music",
  Gala: "Galas",
  Theatre: "Theatre",
  Sports: "Sports",
  Arts: "Arts & culture",
  Festival: "Festivals",
  Concert: "Concerts",
  Film: "Film",
};

const FEATURES = [
  { icon: "search", title: "Find your next plan", description: "Explore local events and discover something new." },
  { icon: "shield", title: "Easy, secure booking", description: "Choose your tickets and check out in seconds." },
  { icon: "phone", title: "Your ticket, on your phone", description: "Show your QR ticket at the door and enjoy the moment." },
];

export default function LandingPage() {
  const { select, db } = useData();
  const navigate = useNavigate();
  const events = select.publicEvents();
  const featured = events.filter((event) => new Date(event.date) >= new Date())
    .sort((a, b) => new Date(a.date) - new Date(b.date)).slice(0, 6);
  const [q, setQ] = useState("");
  const [category, setCategory] = useState("");
  const [date, setDate] = useState("");

  const categories = EVENT_CATEGORIES.map((name) => ({
    name,
    count: events.filter((event) => event.category === name).length,
  }));
  const organizations = db.organizations.filter((organization) => organization.status === "active");

  function search(event) {
    event.preventDefault();
    const params = new URLSearchParams();
    if (q.trim()) params.set("q", q.trim());
    if (category) params.set("category", category);
    if (date) params.set("date", date);
    navigate(`/events?${params.toString()}`);
  }

  return (
    <div className="experience-home">
      <section className="experience-hero">
        <div className="container experience-hero-content">
          <p className="hero-kicker"><span /> Live events & experiences</p>
          <h1>Life happens<br /> <em>live.</em></h1>
          <p className="experience-hero-copy">From the first note to the final encore, find extraordinary experiences and make memories worth keeping.</p>
          <Link to="/events" className="btn experience-hero-button">Explore events <ExperienceIcon name="arrow" /></Link>
        </div>
      </section>

      <div className="container experience-search-wrap">
        <form className="experience-search" onSubmit={search}>
          <div className="experience-search-field">
            <ExperienceIcon name="search" />
            <div>
              <label htmlFor="hq">What are you looking for?</label>
              <input id="hq" value={q} onChange={(event) => setQ(event.target.value)} placeholder="Event, artist or venue" />
            </div>
          </div>
          <div className="experience-search-field">
            <ExperienceIcon name="ticket" />
            <div>
              <label htmlFor="hc">Category</label>
              <select id="hc" value={category} onChange={(event) => setCategory(event.target.value)}>
                <option value="">All experiences</option>
                {EVENT_CATEGORIES.map((name) => <option key={name}>{name}</option>)}
              </select>
            </div>
          </div>
          <div className="experience-search-field">
            <ExperienceIcon name="calendar" />
            <div>
              <label htmlFor="hd">From date</label>
              <input id="hd" type="date" value={date} onChange={(event) => setDate(event.target.value)} />
            </div>
          </div>
          <button className="btn btn-primary experience-search-button"><ExperienceIcon name="search" /> Find events</button>
        </form>
      </div>

      <section className="container experience-section" id="categories">
        <div className="experience-section-heading">
          <div><p className="experience-eyebrow">Find your kind of fun</p><h2>What are you in the mood for?</h2></div>
          <Link to="/events" className="experience-text-link">All experiences <ExperienceIcon name="arrow" /></Link>
        </div>
        <div className="experience-category-grid">
          {categories.map(({ name, count }) => (
            <Link key={name} to={`/events?category=${name}`} className="experience-category">
              <img src={categoryImage(name)} alt="" loading="lazy" />
              <div className="experience-category-info">
                <div><h3>{CATEGORY_NAMES[name]}</h3><span>{count} {count === 1 ? "event" : "events"}</span></div>
                <span className="category-arrow"><ExperienceIcon name="arrow" /></span>
              </div>
            </Link>
          ))}
        </div>
      </section>

      <section className="experience-featured">
        <div className="container experience-section">
          <div className="experience-section-heading">
            <div><p className="experience-eyebrow">On the calendar</p><h2>Experiences you can't miss</h2></div>
            <Link to="/events" className="btn public-outline-button">View all events <ExperienceIcon name="arrow" /></Link>
          </div>
          {featured.length ? <div className="event-grid">{featured.map((event) => <EventCard key={event.id} event={event} />)}</div> : (
            <div className="empty">New experiences are coming soon. <Link to="/events">Browse all events</Link>.</div>
          )}
        </div>
      </section>

      <section className="container experience-section experience-how">
        <div className="experience-section-heading">
          <div><p className="experience-eyebrow">Good times made simple</p><h2>Get out there. We'll handle the tickets.</h2></div>
        </div>
        <div className="experience-benefits">
          {FEATURES.map((feature) => (
            <article className="experience-benefit" key={feature.title}>
              <span className="experience-benefit-icon"><ExperienceIcon name={feature.icon} /></span>
              <div><h3>{feature.title}</h3><p>{feature.description}</p></div>
            </article>
          ))}
        </div>
      </section>

      <section className="container experience-host-wrap">
        <div className="experience-host">
          <div className="experience-host-content">
            <p className="hero-kicker"><span /> For event organizers</p>
            <h2>Bring people together.</h2>
            <p>Create your event, sell tickets and manage every guest from one powerful dashboard.</p>
            <Link to="/register" className="btn experience-hero-button">Start hosting <ExperienceIcon name="arrow" /></Link>
          </div>
          <img src="/img/events/festival.webp" alt="People enjoying an outdoor festival" loading="lazy" />
        </div>
      </section>

      {organizations.length > 0 && (
        <section className="container experience-partners">
          <p>Meet the organizations bringing experiences to life</p>
          <div className="partners">{organizations.slice(0, 5).map((organization) => <span key={organization.id}>{organization.name}</span>)}</div>
        </section>
      )}
    </div>
  );
}
