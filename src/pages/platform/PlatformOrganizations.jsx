import { useState } from "react";
import { Link } from "react-router-dom";
import { useData } from "../../context/DataContext.jsx";
import { Notice, StatusBadge } from "../../components/ui.jsx";
import { dateTime, money } from "../../lib/format.js";
import { downloadCsv, matchesSearch, salesSummary } from "../../lib/adminData.js";
import { AdminAvatar, AdminMetric, AdminPageHeader, AdminPanel, AdminSearch } from "../../components/admin/AdminUI.jsx";
import AdminTable from "../../components/admin/AdminTable.jsx";
import AdminIcon from "../../components/admin/AdminIcon.jsx";

const FILTERS = ["all", "pending", "active", "inactive"];

export default function PlatformOrganizations() {
  const { db, actions } = useData();
  const [filter, setFilter] = useState("all");
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState(null);
  const organizations = db.organizations.map((org) => ({
    ...org,
    eventCount: db.events.filter((event) => event.orgId === org.id).length,
    revenue: salesSummary(db.orders.filter((order) => order.orgId === org.id)).revenue,
  }));
  const orgs = organizations.filter((org) => (filter === "all" || org.status === filter) && matchesSearch(query, org.name, org.slug, org.contactEmail, org.contactPhone));
  const count = (status) => status === "all" ? organizations.length : organizations.filter((org) => org.status === status).length;

  async function changeStatus(org) {
    setBusy(org.id);
    setError(null);
    try { await actions.setOrgStatus(org.id, org.status === "active" ? "inactive" : "active"); }
    catch (err) { setError(err.message); }
    finally { setBusy(""); }
  }

  return (
    <>
      <AdminPageHeader title="Organizations" description="Review organizer applications and manage the organizations on your platform." actions={<button className="btn btn-secondary" onClick={() => downloadCsv("ticketing-organizations.csv", ["Organization", "Slug", "Contact", "Contact number", "Status", "Events", "Revenue USD", "Joined"], orgs.map((org) => [org.name, org.slug, org.contactEmail, org.contactPhone, org.status, org.eventCount, org.revenue / 100, org.createdAt]))}><AdminIcon name="download" /> Export CSV</button>} />
      <div className="admin-metrics">
        <AdminMetric label="Total organizations" value={count("all")} icon="building" color="green" note="Registered organizations" />
        <AdminMetric label="Active" value={count("active")} icon="check" color="blue" note="Can publish events" />
        <AdminMetric label="Pending approval" value={count("pending")} icon="clock" color="gold" note="Awaiting review" />
        <AdminMetric label="Inactive" value={count("inactive")} icon="building" color="purple" note="Inactive organizations" />
      </div>
      <AdminPanel title="Organization directory" description="Search, review and change organization status.">
        {error && <Notice kind="error">{error}</Notice>}
        <div className="admin-filter-pills">{FILTERS.map((item) => <button key={item} aria-pressed={filter === item} onClick={() => setFilter(item)}>{item[0].toUpperCase() + item.slice(1)} <span>{count(item)}</span></button>)}</div>
        <div className="admin-toolbar"><AdminSearch value={query} onChange={setQuery} placeholder="Search by name, slug or contact" label="Search organizations" /></div>
        <AdminTable rows={orgs} resetKey={`${filter}|${query}`} columns={[
          { key: "name", label: "Organization", sortValue: (org) => org.name, render: (org) => <div className="admin-identity"><AdminAvatar name={org.name} /><div><Link className="admin-identity-title" to={`/platform/organizations/${org.id}`}>{org.name}</Link><span className="admin-identity-subtitle">/{org.slug}</span></div></div> },
          { key: "contact", label: "Contact", render: (org) => <div><span className="muted">{org.contactEmail || "—"}</span>{org.contactPhone && <span className="admin-identity-subtitle">{org.contactPhone}</span>}</div> },
          { key: "status", label: "Status", sortValue: (org) => org.status, render: (org) => <StatusBadge status={org.status} /> },
          { key: "events", label: "Events", sortValue: (org) => org.eventCount, render: (org) => org.eventCount },
          { key: "revenue", label: "Revenue", sortValue: (org) => org.revenue, render: (org) => <strong>{money(org.revenue)}</strong> },
          { key: "joined", label: "Joined", sortValue: (org) => new Date(org.createdAt).getTime(), render: (org) => <span className="muted">{dateTime(org.createdAt)}</span> },
          { key: "actions", label: "Actions", className: "actions-cell", render: (org) => <div className="row" style={{ justifyContent: "flex-end", flexWrap: "nowrap" }}>
            <button className={`btn btn-sm ${org.status === "active" ? "btn-secondary" : "btn-primary"}`} disabled={Boolean(busy)} onClick={() => changeStatus(org)}>{busy === org.id ? "Updating…" : org.status === "pending" ? "Approve" : org.status === "active" ? "Deactivate" : "Reactivate"}</button>
            <Link to={`/platform/organizations/${org.id}`} className="btn btn-secondary btn-sm">View</Link>
          </div> },
        ]} />
      </AdminPanel>
    </>
  );
}
