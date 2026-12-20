import { useState } from "react";
import { useAuth } from "../../context/AuthContext.jsx";
import { useData } from "../../context/DataContext.jsx";
import { money, fullDate } from "../../lib/format.js";
import { downloadCsv, eventMetrics, ordersInPeriod, salesSummary } from "../../lib/adminData.js";
import { AdminEventIdentity, AdminMetric, AdminPageHeader, AdminPanel, AdminPeriodSelect, AdminProgress } from "./AdminUI.jsx";
import { SalesChart, SalesChannels, RevenueBars, categoryRevenue } from "./AdminCharts.jsx";
import AdminTable from "./AdminTable.jsx";
import AdminIcon from "./AdminIcon.jsx";
import { StatusBadge } from "../ui.jsx";

export default function AdminReports() {
  const { user, org } = useAuth();
  const { db } = useData();
  const platform = user.role === "platform";
  const [period, setPeriod] = useState("30");
  const [orgId, setOrgId] = useState("");
  const [eventId, setEventId] = useState("");
  const orgEvents = db.events.filter((event) => (platform || event.orgId === org?.id) && (!orgId || event.orgId === orgId));
  const events = orgEvents.filter((event) => !eventId || event.id === eventId);
  const ids = new Set(events.map((event) => event.id));
  const orders = db.orders.filter((order) => ids.has(order.eventId));
  const filtered = ordersInPeriod(orders, period);
  const stats = salesSummary(filtered);
  const rows = events.map((event) => ({
    ...event,
    metrics: eventMetrics(event, db.tiers, filtered),
    sales: salesSummary(filtered.filter((order) => order.eventId === event.id)),
  })).sort((a, b) => b.sales.revenue - a.sales.revenue);
  const orgFor = (id) => db.organizations.find((organization) => organization.id === id);

  function exportReport() {
    downloadCsv("ticketing-event-report.csv", ["Event", "Organization", "Date", "Status", "Period paid orders", "Period tickets sold", "Period revenue USD", "Lifetime sold", "Inventory"], rows.map((event) => [
      event.title, orgFor(event.orgId)?.name, event.date, event.status, event.sales.orderCount, event.sales.tickets, event.sales.revenue / 100, event.metrics.sold, event.metrics.inventory,
    ]));
  }

  return (
    <>
      <AdminPageHeader title="Sales reports" description="Analyze ticket revenue, bookings and event performance." actions={<><AdminPeriodSelect value={period} onChange={setPeriod} /><button className="btn btn-primary" onClick={exportReport}><AdminIcon name="download" /> Export report</button></>} />
      <div className="admin-toolbar">
        {platform && <select aria-label="Organization" value={orgId} onChange={(event) => { setOrgId(event.target.value); setEventId(""); }}><option value="">All organizations</option>{db.organizations.map((organization) => <option key={organization.id} value={organization.id}>{organization.name}</option>)}</select>}
        <select aria-label="Event" value={eventId} onChange={(event) => setEventId(event.target.value)}><option value="">All events</option>{orgEvents.map((event) => <option key={event.id} value={event.id}>{event.title}</option>)}</select>
      </div>
      <div className="admin-metrics">
        <AdminMetric label="Revenue" value={money(stats.revenue)} icon="money" color="green" note="Paid orders in period" />
        <AdminMetric label="Orders" value={stats.orderCount.toLocaleString()} icon="orders" color="blue" note="Paid orders in period" />
        <AdminMetric label="Tickets sold" value={stats.tickets.toLocaleString()} icon="ticket" color="gold" note="Paid tickets in period" />
        <AdminMetric label="Average order value" value={money(stats.orderCount ? stats.revenue / stats.orderCount : 0)} icon="chart" color="purple" note="Revenue per paid order" />
      </div>
      <div className="admin-grid-split"><SalesChart orders={orders} period={period} /><SalesChannels orders={filtered} /></div>
      <div className="admin-section-gap"><RevenueBars items={categoryRevenue(events, filtered)} /></div>
      <AdminPanel title="Event performance" description="Period sales alongside lifetime ticket inventory.">
        <AdminTable rows={rows} resetKey={`${eventId}|${orgId}|${period}`} columns={[
          { key: "event", label: "Event", sortValue: (event) => event.title, render: (event) => <AdminEventIdentity event={event} href={platform ? `/platform/events?search=${encodeURIComponent(event.title)}` : `/organizer/events/${event.id}`} /> },
          ...(platform ? [{ key: "organization", label: "Organization", render: (event) => orgFor(event.orgId)?.name }] : []),
          { key: "date", label: "Event date", sortValue: (event) => new Date(event.date).getTime(), render: (event) => fullDate(event.date) },
          { key: "status", label: "Status", render: (event) => <StatusBadge status={event.status} /> },
          { key: "orders", label: "Orders", sortValue: (event) => event.sales.orderCount, render: (event) => event.sales.orderCount },
          { key: "tickets", label: "Tickets", sortValue: (event) => event.sales.tickets, render: (event) => event.sales.tickets },
          { key: "revenue", label: "Revenue", sortValue: (event) => event.sales.revenue, render: (event) => <strong>{money(event.sales.revenue)}</strong> },
          { key: "capacity", label: "Lifetime inventory", render: (event) => <AdminProgress value={event.metrics.sold} total={event.metrics.inventory} /> },
        ]} />
      </AdminPanel>
    </>
  );
}
