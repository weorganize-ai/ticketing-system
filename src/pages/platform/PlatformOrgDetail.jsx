import { useState } from "react";
import { useParams, Link } from "react-router-dom";
import { useData } from "../../context/DataContext.jsx";
import { Notice, StatusBadge } from "../../components/ui.jsx";
import { money, fullDate, dateTime } from "../../lib/format.js";
import { eventMetrics, salesSummary } from "../../lib/adminData.js";
import { AdminAvatar, AdminEventIdentity, AdminMetric, AdminPageHeader, AdminPanel, AdminProgress } from "../../components/admin/AdminUI.jsx";
import AdminTable from "../../components/admin/AdminTable.jsx";
import AdminIcon from "../../components/admin/AdminIcon.jsx";

export default function PlatformOrgDetail() {
  const { id } = useParams();
  const { db, select, actions } = useData();
  const org = select.org(id);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  if (!org) return <Notice kind="error">Organization not found. <Link to="/platform/organizations">Back to organizations</Link></Notice>;
  const orders = select.ordersFor(org.id);
  const events = select.eventsFor(org.id).map((event) => ({ ...event, metrics: eventMetrics(event, db.tiers, orders) }));
  const members = select.usersFor(org.id);
  const gross = salesSummary(orders).revenue;
  const sold = events.reduce((total, event) => total + event.metrics.sold, 0);

  async function changeStatus() {
    setBusy(true); setError(null);
    try { await actions.setOrgStatus(org.id, org.status === "active" ? "inactive" : "active"); }
    catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }

  return (
    <>
      <Link className="admin-back-link" to="/platform/organizations"><AdminIcon name="back" /> Organizations</Link>
      <AdminPageHeader title={org.name} description="Organization profile, event performance and team access." actions={<><StatusBadge status={org.status} /><Link className="btn btn-secondary" to={`/platform/orders?orgId=${encodeURIComponent(org.id)}`}><AdminIcon name="orders" /> View bookings</Link><button className={`btn ${org.status === "active" ? "btn-secondary" : "btn-primary"}`} disabled={busy} onClick={changeStatus}>{busy ? "Updating..." : org.status === "active" ? "Deactivate" : org.status === "pending" ? "Approve organization" : "Reactivate"}</button></>} />
      {error && <div className="admin-section-gap"><Notice kind="error">{error}</Notice></div>}
      {org.status === "pending" && <div className="admin-section-gap"><Notice kind="warning">This organization is awaiting approval. Its events remain hidden until activated.</Notice></div>}
      <div className="admin-metrics">
        <AdminMetric label="Events" value={events.length} icon="ticket" color="green" note={`${events.filter((event) => event.status === "published").length} published`} />
        <AdminMetric label="Team members" value={members.length} icon="users" color="blue" note="Organization users" />
        <AdminMetric label="Tickets sold" value={sold.toLocaleString()} icon="chart" color="gold" note="Lifetime inventory sales" />
        <AdminMetric label="Lifetime revenue" value={money(gross)} icon="money" color="purple" note="Paid orders" />
      </div>
      <div className="admin-grid-split">
        <AdminPanel title="Organization profile">
          <div className="admin-org-profile"><AdminAvatar name={org.name} /><div><strong>{org.name}</strong><p>{org.description || "No description provided."}</p></div></div>
        </AdminPanel>
        <AdminPanel title="Contact & registration"><dl className="admin-detail-dl"><dt>Slug</dt><dd>/{org.slug}</dd><dt>Email</dt><dd>{org.contactEmail || "—"}</dd><dt>Contact number</dt><dd>{org.contactPhone ? <a href={`tel:${org.contactPhone.replace(/[^+\d]/g, "")}`}>{org.contactPhone}</a> : "—"}</dd><dt>Website</dt><dd>{/^https?:\/\//i.test(org.website) ? <a href={org.website} target="_blank" rel="noreferrer">{org.website}</a> : org.website || "—"}</dd><dt>Joined</dt><dd>{dateTime(org.createdAt)}</dd></dl></AdminPanel>
      </div>
      <AdminPanel title="Event portfolio" className="admin-section-gap">
        <AdminTable rows={events} columns={[
          { key: "event", label: "Event", render: (event) => <AdminEventIdentity event={event} href={`/platform/events?search=${encodeURIComponent(event.title)}`} /> },
          { key: "date", label: "Date", sortValue: (event) => new Date(event.date).getTime(), render: (event) => fullDate(event.date) },
          { key: "status", label: "Status", render: (event) => <StatusBadge status={event.status} /> },
          { key: "inventory", label: "Tickets", render: (event) => <AdminProgress value={event.metrics.sold} total={event.metrics.inventory} /> },
          { key: "revenue", label: "Revenue", render: (event) => money(event.metrics.revenue) },
        ]} />
      </AdminPanel>
      <AdminPanel title="Organization team"><AdminTable rows={members} columns={[
        { key: "name", label: "User", render: (member) => <div className="admin-identity"><AdminAvatar name={member.name} /><div><strong>{member.name}</strong><span className="admin-identity-subtitle">{member.email}</span></div></div> },
        { key: "role", label: "Role", render: (member) => <span className="badge badge-info">{member.role}</span> },
      ]} /></AdminPanel>
    </>
  );
}
