export const PERIODS = [
  { value: "7", label: "Last 7 days" },
  { value: "30", label: "Last 30 days" },
  { value: "90", label: "Last 90 days" },
  { value: "all", label: "All time" },
];

const DAY = 86400000;

export function dayStart(date) {
  const result = new Date(date);
  result.setHours(0, 0, 0, 0);
  return result;
}

function addDays(date, count) {
  const result = new Date(date);
  result.setDate(result.getDate() + count);
  return result;
}

export function periodBounds(period, orders = [], now = new Date()) {
  const end = addDays(dayStart(now), 1);
  if (period !== "all") return { start: addDays(end, -Number(period)), end };
  const earliest = orders.reduce((min, order) => Math.min(min, new Date(order.createdAt).getTime()), dayStart(now).getTime());
  return { start: dayStart(earliest), end };
}

export function inRange(value, bounds) {
  const time = new Date(value).getTime();
  return time >= bounds.start.getTime() && time < bounds.end.getTime();
}

export function ordersInPeriod(orders, period, now) {
  const bounds = periodBounds(period, orders, now);
  return orders.filter((order) => inRange(order.createdAt, bounds));
}

export function orderQuantity(order) {
  return (order.items || []).reduce((total, item) => total + item.qty, 0);
}

export function salesSummary(orders) {
  const paid = orders.filter((order) => order.status === "paid" && !order.isTest);
  return {
    orderCount: paid.length,
    revenue: paid.reduce((total, order) => total + order.totalCents, 0),
    tickets: paid.reduce((total, order) => total + orderQuantity(order), 0),
  };
}

export function eventMetrics(event, tiers, orders) {
  const eventTiers = tiers.filter((tier) => tier.eventId === event.id);
  const sold = eventTiers.reduce((total, tier) => total + tier.sold, 0);
  const inventory = eventTiers.reduce((total, tier) => total + tier.inventory, 0);
  const revenue = salesSummary(orders.filter((order) => order.eventId === event.id)).revenue;
  return { sold, inventory, revenue, tiers: eventTiers.length };
}

export function salesBuckets(orders, period, now = new Date()) {
  const { start, end } = periodBounds(period, orders, now);
  const days = Math.max(1, Math.round((end - start) / DAY));
  const bucketSize = Math.max(1, Math.ceil(days / 12));
  const buckets = [];
  for (let offset = 0; offset < days; offset += bucketSize) {
    const bucketStart = addDays(start, offset);
    const bucketEnd = addDays(start, Math.min(days, offset + bucketSize));
    const summary = salesSummary(orders.filter((order) => inRange(order.createdAt, { start: bucketStart, end: bucketEnd })));
    buckets.push({
      id: bucketStart.toISOString(),
      start: bucketStart,
      end: addDays(bucketEnd, -1),
      ...summary,
    });
  }
  return buckets;
}

export function percentageChange(current, previous) {
  return previous > 0 ? ((current - previous) / previous) * 100 : null;
}

export function previousSales(orders, period, now) {
  if (period === "all") return null;
  const { start } = periodBounds(period, orders, now);
  const previous = { start: addDays(start, -Number(period)), end: start };
  return salesSummary(orders.filter((order) => inRange(order.createdAt, previous)));
}

export function matchesSearch(query, ...values) {
  return values.join(" ").toLowerCase().includes(query.trim().toLowerCase());
}

export function downloadCsv(filename, headings, rows) {
  const escape = (value) => {
    let cell = String(value ?? "");
    if (typeof value === "string" && /^[=+\-@\t\r]/.test(cell)) cell = "'" + cell;
    return '"' + cell.replaceAll('"', '""') + '"';
  };
  const csv = [headings, ...rows].map((row) => row.map(escape).join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
