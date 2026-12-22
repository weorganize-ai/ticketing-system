import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useAuth } from "../../context/AuthContext.jsx";
import { useData } from "../../context/DataContext.jsx";
import { fullDate, money } from "../../lib/format.js";
import { eventPath } from "../../lib/eventUrl.js";
import { downloadCsv, eventMetrics, matchesSearch } from "../../lib/adminData.js";
import { Notice, StatusBadge } from "../ui.jsx";
import { AdminDialog, AdminEventIdentity, AdminMetric, AdminPageHeader, AdminPanel, AdminProgress, AdminSearch } from "./AdminUI.jsx";
import AdminIcon from "./AdminIcon.jsx";
import AdminTable from "./AdminTable.jsx";
import Poster from "../Poster.jsx";

export default function AdminEventList() {
  const { user, org, canManage } = useAuth();
  const { db, actions } = useData();
  const platform = user.role === "platform";
  const [params] = useSearchParams();
  const initialSearch = params.get("search") || "";
  const [query, setQuery] = useState(initialSearch);
  const [status, setStatus] = useState("all");
  const [orgId, setOrgId] = useState("");
  const [category, setCategory] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  useEffect(() => setQuery(initialSearch), [initialSearch]);

  const all = db.events.filter((event) => platform || event.orgId === org?.id).map((event) => ({ ...event, metrics: eventMetrics(event, db.tiers, db.orders) }));
  const count = (value) => value === "all" ? all.length : all.filter((event) => event.status === value).length;
  const orgFor = (id) => db.organizations.find((organization) => organization.id === id);
  const categories = [...new Set(all.map((event) => event.category).filter(Boolean))].sort();
  const events = all.filter((event) => (status === "all" || event.status === status) && (!orgId || event.orgId === orgId) && (!category || event.category === category) && matchesSearch(query, event.title, event.venue, event.category, orgFor(event.orgId)?.name));
  const selected = all.find((event) => event.id === selectedId);

  async function toggle(event) {
    setBusy(event.id); setError(null);
    try { await actions.setEventStatus(event.id, event.status === "published" ? "draft" : "published"); }
    catch (err) { setError(err.message); }
    finally { setBusy(""); }
  }

  function exportEvents() {
    downloadCsv("ticketing-events.csv", ["Event", "Organization", "Category", "Venue", "Date", "Status", "Tickets sold", "Inventory", "Revenue USD"], events.map((event) => [event.title, orgFor(event.orgId)?.name, event.category, event.venue, event.date, event.status, event.metrics.sold, event.metrics.inventory, event.metrics.revenue / 100]));
  }

  return (
    <>
      <AdminPageHeader title={platform ? "All events" : "Events"} description={platform ? "Monitor event listings, sales and ticket inventory across your platform." : "Create, publish and manage all of your events."} actions={<><button className="btn btn-secondary" onClick={exportEvents}><AdminIcon name="download" /> Export CSV</button>{!platform && (canManage ? <Link to="/organizer/events/new" className="btn btn-primary"><AdminIcon name="plus" /> New event</Link> : <button className="btn btn-primary" disabled title="Your organization must be approved first"><AdminIcon name="plus" /> New event</button>)}</>} />
      <div className="admin-metrics">
        <AdminMetric label="Total events" value={count("all")} icon="ticket" color="green" note="All event listings" />
        <AdminMetric label="Published" value={count("published")} icon="check" color="blue" note="Published listings" />
        <AdminMetric label="Drafts" value={count("draft")} icon="orders" color="gold" note="Unpublished listings" />
        <AdminMetric label="Tickets sold" value={all.reduce((total, event) => total + event.metrics.sold, 0).toLocaleString()} icon="chart" color="purple" note="Across all events" />
      </div>
      <AdminPanel title="Event directory">
        {error && <Notice kind="error">{error}</Notice>}
        <div className="admin-filter-pills">{["all", "published", "draft", "cancelled"].map((item) => <button key={item} aria-pressed={status === item} onClick={() => setStatus(item)}>{item[0].toUpperCase() + item.slice(1)} <span>{count(item)}</span></button>)}</div>
        <div className="admin-toolbar">
          <AdminSearch value={query} onChange={setQuery} placeholder="Search events or venues" label="Search events" />
          {platform && <select aria-label="Organization" value={orgId} onChange={(event) => setOrgId(event.target.value)}><option value="">All organizations</option>{db.organizations.map((organization) => <option key={organization.id} value={organization.id}>{organization.name}</option>)}</select>}
          <select aria-label="Category" value={category} onChange={(event) => setCategory(event.target.value)}><option value="">All categories</option>{categories.map((item) => <option key={item}>{item}</option>)}</select>
        </div>
        <AdminTable rows={events} resetKey={`${query}|${status}|${orgId}|${category}`} columns={[
          { key: "event", label: "Event", sortValue: (event) => event.title, render: (event) => <AdminEventIdentity event={event} href={platform ? undefined : `/organizer/events/${event.id}`} /> },
          ...(platform ? [{ key: "org", label: "Organization", sortValue: (event) => orgFor(event.orgId)?.name, render: (event) => <Link to={`/platform/organizations/${event.orgId}`}>{orgFor(event.orgId)?.name}</Link> }] : []),
          { key: "date", label: "Date", sortValue: (event) => new Date(event.date).getTime(), render: (event) => fullDate(event.date) },
          { key: "status", label: "Status", sortValue: (event) => event.status, render: (event) => <StatusBadge status={event.status} /> },
          { key: "sold", label: "Ticket inventory", sortValue: (event) => event.metrics.sold, render: (event) => <AdminProgress value={event.metrics.sold} total={event.metrics.inventory} /> },
          { key: "revenue", label: "Revenue", sortValue: (event) => event.metrics.revenue, render: (event) => <strong>{money(event.metrics.revenue)}</strong> },
          { key: "actions", label: "Actions", className: "actions-cell", render: (event) => platform
            ? <button className="btn btn-secondary btn-sm" onClick={() => setSelectedId(event.id)}><AdminIcon name="eye" /> View</button>
            : <div className="row" style={{ justifyContent: "flex-end", flexWrap: "nowrap" }}><button className="btn btn-secondary btn-sm" disabled={!canManage || Boolean(busy) || event.status === "cancelled"} onClick={() => toggle(event)}>{busy === event.id ? "Updating…" : event.status === "published" ? "Unpublish" : "Publish"}</button><Link to={`/organizer/events/${event.id}`} className="btn btn-secondary btn-sm">Edit</Link></div> },
        ]} />
      </AdminPanel>
      {selected && <AdminDialog
        title={selected.title}
        subtitle={orgFor(selected.orgId)?.name || "Event details"}
        icon="ticket"
        size="wide"
        onClose={() => setSelectedId(null)}
        footer={<>
          <button type="button" className="btn btn-secondary" onClick={() => setSelectedId(null)}>Close</button>
          {selected.status === "published" && orgFor(selected.orgId)?.status === "active" && <Link to={eventPath(selected)} className="btn btn-primary">View public event <AdminIcon name="external" /></Link>}
        </>}
      >
        <div className="admin-event-modal-grid">
          <div className="admin-dialog-event-cover"><Poster category={selected.category} color={selected.coverColor} slug={selected.slug} coverImage={selected.coverImage} title={selected.title} /></div>
          <section className="admin-dialog-card">
            <div className="admin-dialog-section-heading"><h3>Event information</h3><StatusBadge status={selected.status} /></div>
            <dl className="admin-dialog-facts">
              <div><dt><AdminIcon name="calendar" /> Date</dt><dd>{fullDate(selected.date)}</dd></div>
              <div><dt><AdminIcon name="building" /> Venue</dt><dd>{selected.venue || "—"}</dd></div>
              <div><dt><AdminIcon name="tag" /> Category</dt><dd>{selected.category || "—"}</dd></div>
            </dl>
          </section>
        </div>
        <section className="admin-dialog-card admin-event-modal-sales">
          <div className="admin-dialog-section-heading"><h3>Ticket performance</h3></div>
          <div className="admin-event-modal-stats">
            <div><span>Tickets sold</span><strong>{selected.metrics.sold.toLocaleString()}</strong></div>
            <div><span>Inventory</span><strong>{selected.metrics.inventory.toLocaleString()}</strong></div>
            <div><span>Revenue</span><strong>{money(selected.metrics.revenue)}</strong></div>
          </div>
          <AdminProgress value={selected.metrics.sold} total={selected.metrics.inventory} label="Tickets sold" />
        </section>
        {selected.description && <section className="admin-dialog-card admin-event-modal-description"><h3>About this event</h3><p>{selected.description}</p></section>}
      </AdminDialog>}
    </>
  );
}
