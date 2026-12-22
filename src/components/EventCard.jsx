import { Link } from "react-router-dom";
import { useData } from "../context/DataContext.jsx";
import { eventPath } from "../lib/eventUrl.js";
import { money, monthShort, dayNum, fullDate } from "../lib/format.js";
import Poster from "./Poster.jsx";
import ExperienceIcon from "./ExperienceIcon.jsx";

export default function EventCard({ event }) {
  const { select } = useData();
  const org = select.org(event.orgId);
  const tiers = select.tiersFor(event.id).filter((t) => t.active);
  const from = tiers.length ? Math.min(...tiers.map((t) => t.priceCents)) : 0;

  const totalInv = tiers.reduce((s, t) => s + t.inventory, 0);
  const totalSold = tiers.reduce((s, t) => s + t.sold, 0);
  const soldOut = totalInv > 0 && totalSold >= totalInv;
  const soon = (new Date(event.date) - Date.now()) / 86400000;
  const tag = soldOut
    ? "Sold out"
    : totalInv > 0 && totalSold / totalInv > 0.7
    ? "Selling fast"
    : soon >= 0 && soon <= 14
    ? "Trending"
    : null;

  return (
    <Link to={eventPath(event)} className="ev-card">
      <div className="ev-poster">
        <Poster category={event.category} color={event.coverColor} slug={event.slug} coverImage={event.coverImage} title={event.title} />
        <span className="ev-date">
          <b>{dayNum(event.date)}</b>
          <span>{monthShort(event.date)}</span>
        </span>
        {tag && <span className="ev-tag">{tag}</span>}
      </div>
      <div className="ev-body">
        <span className="ev-org">{org?.name}</span>
        <h3>{event.title}</h3>
        <div className="ev-meta">
          <span><ExperienceIcon name="calendar" /> {fullDate(event.date)}</span>
          <span><ExperienceIcon name="pin" /> {event.venue}</span>
        </div>
        <div className="ev-foot">
          <div><span className="from">{from ? "From" : "Entry"}</span> <span className="amt">{from ? money(from) : "Free"}</span></div>
          <span className="ev-book">Get tickets <ExperienceIcon name="arrow" /></span>
        </div>
      </div>
    </Link>
  );
}
