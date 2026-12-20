import { useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../../context/AuthContext.jsx";
import { useData } from "../../context/DataContext.jsx";
import { money, fullDate, dateTime } from "../../lib/format.js";
import { eventMetrics, inRange, orderQuantity, ordersInPeriod, percentageChange, periodBounds, previousSales, salesSummary } from "../../lib/adminData.js";
import { AdminAvatar, AdminEventIdentity, AdminMetric, AdminPageHeader, AdminPanel, AdminPeriodSelect, AdminProgress } from "./AdminUI.jsx";
import { SalesChart, SalesChannels } from "./AdminCharts.jsx";
import AdminTable from "./AdminTable.jsx";
import AdminIcon from "./AdminIcon.jsx";
import { Empty, Notice, StatusBadge } from "../ui.jsx";

export default function DashboardOverview() {
  const { user, org } = useAuth();
  const { db } = useData();
  const [period, setPeriod] = useState("30");
  const platform = user.role === "platform";
  const base = platform ? "/platform" : "/organizer";
  const events = db.events.filter((event) => platform || event.orgId === org?.id);
  const orders = db.orders.filter((order) => platform || order.orgId === org?.id);
  const eventIds = new Set(events.map((event) => event.id));
  const filteredOrders = ordersInPeriod(orders, period);
  const stats = salesSummary(filteredOrders);
  const previous = previousSales(orders, period);
  const bounds = periodBounds(period, orders);
  const checkIns = db.tickets.filter((ticket) => eventIds.has(ticket.eventId) && ticket.status === "used" && ticket.usedAt && inRange(ticket.usedAt, bounds)).length;
  const pending = db.organizations.filter((organization) => organization.status === "pending");
  const upcoming = events.filter((event) => event.status === "published" && new Date(event.date) >= new Date()).sort((a, b) => new Date(a.date) - new Date(b.date));
  const eventFor = (id) => events.find((event) => event.id === id);
  const orgFor = (id) => db.organizations.find((organization) => organization.id === id);
  const recent = [...orders].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)).slice(0, 8);
  const comparison = (previousValue) => period === "all" ? "All-time paid sales" : previousValue > 0 ? "vs previous period" : "Selected period";
  const activeOrgs = db.organizations.filter((organization) => organization.status === "active").length;

  return (
    <>
      <AdminPageHeader title={platform ? "Platform overview" : "Organizer overview"} description={platform ? `Welcome back, ${user.name}. Monitor performance across your event network.` : `Monitor sales and event activity for ${org?.name || "your organization"}.`} actions={<>
        <AdminPeriodSelect value={period} onChange={setPeriod} />
        {platform ? <Link to="/platform/reports" className="btn btn-primary"><AdminIcon name="chart" /> View reports</Link> : <Link to="/organizer/events/new" className="btn btn-primary"><AdminIcon name="plus" /> New event</Link>}
      </>} />
      {!platform && org?.status !== "active" && <div className="admin-section-gap"><Notice kind="warning">Your organization is <strong>{org?.status}</strong>. Public events become visible when the organization is active.</Notice></div>}
      <div className="admin-metrics">
        <AdminMetric label="Gross revenue" value={money(stats.revenue)} icon="money" color="green" change={previous && percentageChange(stats.revenue, previous.revenue)} note={comparison(previous?.revenue)} />
        <AdminMetric label="Paid orders" value={stats.orderCount.toLocaleString()} icon="orders" color="blue" change={previous && percentageChange(stats.orderCount, previous.orderCount)} note={comparison(previous?.orderCount)} />
        <AdminMetric label="Tickets sold" value={stats.tickets.toLocaleString()} icon="ticket" color="gold" change={previous && percentageChange(stats.tickets, previous.tickets)} note={comparison(previous?.tickets)} />
        <AdminMetric label="Guest check-ins" value={checkIns.toLocaleString()} icon="check" color="purple" note="Admissions in this period" />
      </div>
      <div className="admin-grid-split">
        <SalesChart orders={orders} period={period} />
        <SalesChannels orders={filteredOrders} />
      </div>
      <div className="admin-grid-split">
        <AdminPanel title="Upcoming events" description={`${upcoming.length} published upcoming events`} action={<Link to={`${base}/events`}>View events <AdminIcon name="arrow" /></Link>}>
          {upcoming.length ? <div className="admin-compact-list">{upcoming.slice(0, 4).map((event) => {
            const metrics = eventMetrics(event, db.tiers, orders);
            const href = platform ? `/platform/events?search=${encodeURIComponent(event.title)}` : `/organizer/events/${event.id}`;
            return <div key={event.id} className="admin-compact-row"><AdminEventIdentity event={event} href={href} /><div className="admin-upcoming-progress"><small>{fullDate(event.date)}</small><AdminProgress value={metrics.sold} total={metrics.inventory} /></div></div>;
          })}</div> : <Empty title="No upcoming events">{platform ? "Published future events will appear here." : <Link to="/organizer/events/new">Create an event</Link>}</Empty>}
        </AdminPanel>
        {platform ? (
          <AdminPanel title="Organization activity" description={`${activeOrgs} active of ${db.organizations.length} organizations`} action={<Link to="/platform/organizations">Manage <AdminIcon name="arrow" /></Link>}>
            <div className="admin-organization-summary"><AdminProgress value={activeOrgs} total={db.organizations.length} label="Active organizations" /></div>
            <h3 className="admin-small-title">Pending approvals <span className="badge badge-warning">{pending.length}</span></h3>
            {pending.length ? <div className="admin-compact-list">{pending.slice(0, 3).map((organization) => <div key={organization.id} className="admin-compact-row"><AdminAvatar name={organization.name} /><div><strong>{organization.name}</strong><small>Awaiting approval</small></div><Link className="btn btn-secondary btn-sm" to={`/platform/organizations/${organization.id}`}>Review</Link></div>)}</div> : <p className="muted">All organizations have been reviewed.</p>}
          </AdminPanel>
        ) : (
          <AdminPanel title="Event management" description="Manage your live event operations">
            <div className="admin-management-list">
              <Link to="/organizer/events"><span className="admin-metric-icon metric-green"><AdminIcon name="ticket" /></span><span><strong>{events.length} events</strong><small>{events.filter((event) => event.status === "published").length} published</small></span><AdminIcon name="chevron" /></Link>
              <Link to="/organizer/guests"><span className="admin-metric-icon metric-blue"><AdminIcon name="users" /></span><span><strong>Guest list & check-in</strong><small>View attendance and admission status</small></span><AdminIcon name="chevron" /></Link>
              <Link to="/organizer/promos"><span className="admin-metric-icon metric-gold"><AdminIcon name="tag" /></span><span><strong>Promo codes</strong><small>{db.promos.filter((promo) => promo.orgId === org?.id && promo.active).length} active codes</small></span><AdminIcon name="chevron" /></Link>
              <Link to="/organizer/doors"><span className="admin-metric-icon metric-purple"><AdminIcon name="key" /></span><span><strong>Door access</strong><small>Manage scanner PINs</small></span><AdminIcon name="chevron" /></Link>
            </div>
          </AdminPanel>
        )}
      </div>
      <AdminPanel title="Recent orders" description="The latest bookings across your workspace" action={<Link to={`${base}/orders`}>View all orders <AdminIcon name="arrow" /></Link>}>
        <AdminTable rows={recent} defaultPageSize={5} columns={[
          { key: "buyer", label: "Customer", render: (order) => <div className="admin-identity"><AdminAvatar name={order.buyerName} /><div><strong className="admin-identity-title">{order.buyerName}</strong><span className="admin-identity-subtitle">{order.buyerEmail}</span></div></div> },
          { key: "event", label: "Event", render: (order) => <><strong>{eventFor(order.eventId)?.title || "Event"}</strong>{platform && <span className="admin-identity-subtitle">{orgFor(order.orgId)?.name}</span>}</> },
          { key: "tickets", label: "Tickets", render: orderQuantity },
          { key: "total", label: "Total", render: (order) => <strong>{money(order.totalCents)}</strong> },
          { key: "status", label: "Status", render: (order) => order.isTest ? <span className="badge badge-warning">Test payment</span> : <StatusBadge status={order.status} /> },
          { key: "date", label: "Booked", render: (order) => dateTime(order.createdAt) },
        ]} />
      </AdminPanel>
    </>
  );
}
