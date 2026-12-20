import { useState } from "react";
import { salesBuckets, salesSummary } from "../../lib/adminData.js";
import { money } from "../../lib/format.js";
import { AdminPanel } from "./AdminUI.jsx";

const shortDate = (date) => date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
const compact = (value) => Intl.NumberFormat(undefined, { notation: "compact", maximumFractionDigits: 1 }).format(value);

export function SalesChart({ orders, period }) {
  const [metric, setMetric] = useState("revenue");
  const [selectedId, setSelectedId] = useState(null);
  const buckets = salesBuckets(orders, period);
  const summary = buckets.reduce((total, bucket) => total + bucket[metric], 0);
  const values = buckets.map((bucket) => bucket[metric]);
  const rawMax = Math.max(metric === "revenue" ? 100 : 4, ...values);
  const unit = Math.pow(10, Math.floor(Math.log10(rawMax / 4)));
  const step = Math.ceil(rawMax / (4 * unit)) * unit;
  const max = step * 4;
  const format = (value, abbreviated = false) => metric === "revenue" ? abbreviated ? "$" + compact(value / 100) : money(value) : value.toLocaleString();
  const selected = buckets.find((bucket) => bucket.id === selectedId);
  const toggle = (
    <div className="admin-chart-toggle" aria-label="Sales chart metric">
      <button type="button" aria-pressed={metric === "revenue"} onClick={() => setMetric("revenue")}>Revenue</button>
      <button type="button" aria-pressed={metric === "orderCount"} onClick={() => setMetric("orderCount")}>Orders</button>
    </div>
  );
  return (
    <AdminPanel title="Sales performance" description="Paid orders over the selected period" action={toggle}>
      <div className="admin-chart-summary"><strong>{format(summary)}</strong><span>{metric === "revenue" ? "total gross revenue" : "paid orders"}</span></div>
      <div className="admin-chart">
        <div className="admin-chart-axis" aria-hidden="true">{[1, .75, .5, .25, 0].map((fraction) => <span key={fraction}>{format(Math.round(max * fraction), true)}</span>)}</div>
        <div className="admin-chart-plot">
          {buckets.map((bucket) => {
            const label = `${shortDate(bucket.start)}${bucket.start.getTime() === bucket.end.getTime() ? "" : ` – ${shortDate(bucket.end)}`}: ${format(bucket[metric])}`;
            return <button key={bucket.id} type="button" className="admin-chart-column" title={label} aria-label={label} aria-pressed={selectedId === bucket.id} onClick={() => setSelectedId(bucket.id)}><span className="admin-chart-bar" style={{ height: `${bucket[metric] / max * 100}%` }} /></button>;
          })}
        </div>
        <div className="admin-chart-labels" aria-hidden="true">{buckets.map((bucket) => <span key={bucket.id}>{shortDate(bucket.start)}</span>)}</div>
      </div>
      <p className="admin-chart-detail" aria-live="polite">{selected ? `${shortDate(selected.start)} – ${shortDate(selected.end)} · ${format(selected[metric])}` : "Select any bar to view its exact total."}</p>
    </AdminPanel>
  );
}

export function SalesChannels({ orders }) {
  const paid = orders.filter((order) => order.status === "paid");
  const online = paid.filter((order) => order.channel === "online").length;
  const door = paid.filter((order) => order.channel === "door").length;
  const percent = paid.length ? online / paid.length * 100 : 0;
  const gradient = paid.length ? `conic-gradient(#37795a 0 ${percent}%, #e0ad6b ${percent}% 100%)` : "#e6ece4";
  return (
    <AdminPanel title="Sales channels" description="How customers purchased tickets">
      <div className="admin-donut-wrapper"><div className="admin-donut" style={{ background: gradient }} role="img" aria-label={`${online} online orders and ${door} door orders`}><div className="admin-donut-center" aria-hidden="true"><strong>{paid.length.toLocaleString()}</strong><span>Paid orders</span></div></div></div>
      <div className="admin-legend">
        <div className="admin-legend-row"><span><i className="admin-legend-dot" style={{ background: "#37795a" }} /> Online</span><strong>{online} · {Math.round(percent)}%</strong></div>
        <div className="admin-legend-row"><span><i className="admin-legend-dot" style={{ background: "#e0ad6b" }} /> At the door</span><strong>{door} · {paid.length ? Math.round(100 - percent) : 0}%</strong></div>
      </div>
    </AdminPanel>
  );
}

export function RevenueBars({ title = "Revenue by category", items }) {
  const max = Math.max(1, ...items.map((item) => item.revenue));
  return (
    <AdminPanel title={title} description="Paid order revenue">
      {items.length ? <div className="admin-report-bars">
        {items.map((item) => <div key={item.label} className="admin-report-bar-row">
          <div className="admin-report-bar-label"><span>{item.label}</span><strong>{money(item.revenue)}</strong></div>
          <div className="admin-report-bar" role="img" aria-label={`${item.label}: ${money(item.revenue)}`}><span style={{ width: `${item.revenue / max * 100}%` }} /></div>
        </div>)}
      </div> : <p className="muted">No paid orders in this period.</p>}
    </AdminPanel>
  );
}

export function categoryRevenue(events, orders) {
  const categories = new Map();
  for (const event of events) {
    const category = event.category || "Other";
    const revenue = salesSummary(orders.filter((order) => order.eventId === event.id)).revenue;
    if (revenue > 0) categories.set(category, (categories.get(category) || 0) + revenue);
  }
  return [...categories].map(([label, revenue]) => ({ label, revenue })).sort((a, b) => b.revenue - a.revenue);
}
