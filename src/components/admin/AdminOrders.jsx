import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useAuth } from "../../context/AuthContext.jsx";
import { useData } from "../../context/DataContext.jsx";
import { money, dateTime } from "../../lib/format.js";
import { downloadCsv, matchesSearch, orderQuantity, ordersInPeriod, salesSummary } from "../../lib/adminData.js";
import { Notice, StatusBadge } from "../ui.jsx";
import { AdminAvatar, AdminDialog, AdminEventIdentity, AdminMetric, AdminPageHeader, AdminPanel, AdminPeriodSelect, AdminSearch } from "./AdminUI.jsx";
import AdminIcon from "./AdminIcon.jsx";
import AdminTable from "./AdminTable.jsx";

export default function AdminOrders() {
  const { user, org } = useAuth();
  const { db } = useData();
  const platform = user.role === "platform";
  const [query, setQuery] = useState("");
  const [period, setPeriod] = useState("all");
  const [status, setStatus] = useState("all");
  const [channel, setChannel] = useState("all");
  const [params, setParams] = useSearchParams();
  const eventId = params.get("eventId") || "";
  const orgId = platform ? params.get("orgId") || "" : "";
  const [selectedId, setSelectedId] = useState(null);

  const events = db.events.filter((event) => platform ? !orgId || event.orgId === orgId : event.orgId === org?.id);
  const activeEvent = events.find((event) => event.id === eventId);
  const all = db.orders.filter((order) => platform ? !orgId || order.orgId === orgId : order.orgId === org?.id);
  const eventFor = (id) => db.events.find((event) => event.id === id);
  const orgFor = (id) => db.organizations.find((organization) => organization.id === id);
  const ticketsByOrder = useMemo(() => {
    const grouped = new Map();
    for (const ticket of db.tickets) {
      const tickets = grouped.get(ticket.orderId);
      if (tickets) tickets.push(ticket);
      else grouped.set(ticket.orderId, [ticket]);
    }
    return grouped;
  }, [db.tickets]);
  const filtered = ordersInPeriod(all, period).filter((order) => (
    (status === "all" || order.status === status) &&
    (channel === "all" || order.channel === channel) &&
    (!eventId || (activeEvent && order.eventId === activeEvent.id)) &&
    (
      matchesSearch(query, order.reference, order.id, order.buyerName, order.buyerEmail, eventFor(order.eventId)?.title, orgFor(order.orgId)?.name) ||
      ticketsByOrder.get(order.id)?.some((ticket) => matchesSearch(query, ticket.id, ticket.reference))
    )
  ));
  const stats = salesSummary(filtered);
  const selected = filtered.find((order) => order.id === selectedId);

  function setEventId(id) {
    const next = new URLSearchParams(params);
    if (id) next.set("eventId", id);
    else next.delete("eventId");
    setSelectedId(null);
    setParams(next, { replace: true });
  }

  function setOrganization(id) {
    const next = new URLSearchParams(params);
    if (id) next.set("orgId", id);
    else next.delete("orgId");
    next.delete("eventId");
    setSelectedId(null);
    setParams(next, { replace: true });
  }

  function exportOrders() {
    downloadCsv("ticketing-orders.csv", ["Order ID", "Customer", "Email", "Event", "Organization", "Tickets", "Total USD", "Status", "Test payment", "Channel", "Booked"], filtered.map((order) => [
      order.reference ?? order.id, order.buyerName, order.buyerEmail, eventFor(order.eventId)?.title, orgFor(order.orgId)?.name, orderQuantity(order), order.totalCents / 100, order.status, order.isTest ? "Yes" : "No", order.channel, order.createdAt,
    ]));
  }

  return (
    <>
      {!platform && activeEvent && (
        <Link className="admin-back-link" to={`/organizer/events/${activeEvent.id}`}><AdminIcon name="back" /> Back to event</Link>
      )}
      {platform && orgId && <Link className="admin-back-link" to={`/platform/organizations/${orgId}`}><AdminIcon name="back" /> {orgFor(orgId)?.name || "Organization"}</Link>}
      <AdminPageHeader title="Orders" description={activeEvent ? `Bookings for ${activeEvent.title}.` : "Review bookings, customer details and transaction history."} actions={<><AdminPeriodSelect value={period} onChange={setPeriod} /><button className="btn btn-secondary" onClick={exportOrders}><AdminIcon name="download" /> Export CSV</button></>} />
      <div className="admin-metrics">
        <AdminMetric label="Matching orders" value={filtered.length.toLocaleString()} icon="orders" note="Current filters" color="green" />
        <AdminMetric label="Paid orders" value={stats.orderCount.toLocaleString()} icon="check" note="Current filters" color="blue" />
        <AdminMetric label="Tickets sold" value={stats.tickets.toLocaleString()} icon="ticket" note="Paid orders" color="gold" />
        <AdminMetric label="Gross revenue" value={money(stats.revenue)} icon="money" note="Paid orders" color="purple" />
      </div>
      <AdminPanel title="Booking history" description="Select an order to inspect its ticket details.">
        <div className="admin-toolbar">
          <AdminSearch value={query} onChange={setQuery} placeholder="Search orders, customers or tickets" label="Search orders" />
          <select aria-label="Order status" value={status} onChange={(event) => setStatus(event.target.value)}><option value="all">All statuses</option>{["paid", "pending", "cancelled", "refunded"].map((item) => <option key={item} value={item}>{item[0].toUpperCase() + item.slice(1)}</option>)}</select>
          <select aria-label="Sales channel" value={channel} onChange={(event) => setChannel(event.target.value)}><option value="all">All channels</option><option value="online">Online</option><option value="door">At the door</option></select>
          {platform && <select aria-label="Filter by organization" value={orgId} onChange={(event) => setOrganization(event.target.value)}><option value="">All organizations</option>{db.organizations.map((organization) => <option key={organization.id} value={organization.id}>{organization.name}</option>)}</select>}
          <select aria-label="Filter by event" value={eventId} onChange={(event) => setEventId(event.target.value)}>
            <option value="">All events</option>
            {eventId && !activeEvent && <option value={eventId} disabled>Event unavailable</option>}
            {events.map((event) => <option key={event.id} value={event.id}>{event.title}</option>)}
          </select>
          {(query || status !== "all" || channel !== "all" || eventId || orgId || period !== "all") && <button className="btn btn-secondary" onClick={() => { setQuery(""); setStatus("all"); setChannel("all"); setOrganization(""); setPeriod("all"); }}>Clear filters</button>}
        </div>
        <AdminTable rows={filtered} empty={eventId && !activeEvent ? "This event is unavailable." : "No matching bookings."} resetKey={[query, status, channel, eventId, orgId, period].join("|")} columns={[
          { key: "buyer", label: "Customer", sortValue: (order) => order.buyerName, render: (order) => <div className="admin-identity"><AdminAvatar name={order.buyerName} /><div><strong className="admin-identity-title">{order.buyerName}</strong><span className="admin-identity-subtitle">{order.buyerEmail}</span></div></div> },
          { key: "event", label: "Event", sortValue: (order) => eventFor(order.eventId)?.title, render: (order) => <><strong>{eventFor(order.eventId)?.title || "Event"}</strong>{platform && <span className="admin-identity-subtitle">{orgFor(order.orgId)?.name}</span>}<span className="admin-identity-subtitle">{order.reference ?? order.id}</span></> },
          { key: "tickets", label: "Tickets", sortValue: orderQuantity, render: orderQuantity },
          { key: "total", label: "Total", sortValue: (order) => order.totalCents, render: (order) => <strong>{money(order.totalCents)}</strong> },
          { key: "status", label: "Status", sortValue: (order) => order.status, render: (order) => order.isTest ? <span className="badge badge-warning">Test payment</span> : <StatusBadge status={order.status} /> },
          { key: "channel", label: "Channel", render: (order) => order.channel === "door" ? "Door" : "Online" },
          { key: "date", label: "Booked", sortValue: (order) => new Date(order.createdAt).getTime(), render: (order) => dateTime(order.createdAt) },
          { key: "action", label: "Action", className: "actions-cell", render: (order) => <button className="btn btn-secondary btn-sm" onClick={() => setSelectedId(order.id)}><AdminIcon name="eye" /> View</button> },
        ]} />
      </AdminPanel>
      {selected && <OrderDetails order={selected} event={eventFor(selected.eventId)} organization={platform ? orgFor(selected.orgId) : null} tickets={ticketsByOrder.get(selected.id) ?? []} tiers={db.tiers} onClose={() => setSelectedId(null)} />}
    </>
  );
}

function OrderDetails({ order, event, organization, tickets, tiers, onClose }) {
  const { actions } = useData();
  const [accessBusy, setAccessBusy] = useState(false);
  const [accessMessage, setAccessMessage] = useState(null);
  const tierFor = (id) => tiers.find((tier) => tier.id === id)?.name || "Ticket";
  const quantity = orderQuantity(order);
  const checkedIn = tickets.filter((ticket) => ticket.status === "used").length;
  const accessStatus = order.accessStatus || "unissued";

  async function updateAccess(send) {
    setAccessBusy(true);
    setAccessMessage(null);
    try {
      if (send) await actions.sendBookingAccess(order.id);
      else await actions.revokeBookingAccess(order.id);
      setAccessMessage({ kind: "info", text: send ? "A new booking link and PIN have been queued for email delivery." : "Ticket access has been revoked." });
    } catch (error) {
      setAccessMessage({ kind: "error", text: error.message });
    } finally {
      setAccessBusy(false);
    }
  }

  return (
    <AdminDialog title="Order details" subtitle={`Booking ${order.reference ?? order.id}`} icon="orders" size="wide" onClose={onClose}>
      <div className="admin-order-modal">
        <div className="admin-order-event">
          {event ? <AdminEventIdentity event={event} /> : <div className="admin-identity"><span className="admin-metric-icon metric-green"><AdminIcon name="ticket" /></span><strong>Event booking</strong></div>}
          <div className="admin-order-event-status">{order.isTest ? <span className="badge badge-warning">Test payment</span> : <StatusBadge status={order.status} />}{organization && <span>{organization.name}</span>}</div>
        </div>
        <div className="admin-order-info-grid">
          <section className="admin-dialog-card">
            <h3>Customer details</h3>
            <div className="admin-order-customer"><AdminAvatar name={order.buyerName} /><div><strong>{order.buyerName}</strong><span>{order.buyerEmail}</span></div></div>
            <dl className="admin-dialog-facts">
              <div><dt><AdminIcon name="calendar" /> Booked on</dt><dd>{dateTime(order.createdAt)}</dd></div>
              <div><dt><AdminIcon name="orders" /> Sales channel</dt><dd>{order.channel === "door" ? "At the door" : "Online"}</dd></div>
            </dl>
          </section>
          <section className="admin-dialog-card admin-order-summary-card">
            <div className="admin-dialog-section-heading"><h3>Order summary</h3><span>{quantity} {quantity === 1 ? "ticket" : "tickets"}</span></div>
            <div className="admin-order-summary-items">
              {order.items.map((item) => <div key={item.tierId}><span><AdminIcon name="ticket" /> {tierFor(item.tierId)}</span><strong>× {item.qty}</strong></div>)}
            </div>
            <div className="admin-order-summary-total"><span>{order.isTest ? "Simulated total" : "Total amount"}</span><strong>{money(order.totalCents)}</strong></div>
          </section>
        </div>
        <section className="admin-dialog-card admin-booking-access">
          <div className="admin-dialog-section-heading"><h3><AdminIcon name="key" /> Secure booking access</h3><span className={`badge ${accessStatus === "active" ? "badge-success" : accessStatus === "locked" ? "badge-warning" : accessStatus === "revoked" ? "badge-danger" : "badge-muted"}`}>{accessStatus === "unissued" ? "Not issued" : accessStatus[0].toUpperCase() + accessStatus.slice(1)}</span></div>
          <p className="muted">Manage the customer's PIN-protected link to all admission tickets. Sending a replacement disables the previous booking link.</p>
          {accessStatus === "locked" && order.accessLockedUntil && <p>Locked until <strong>{dateTime(order.accessLockedUntil)}</strong></p>}
          {accessStatus === "revoked" && order.accessRevokedAt && <p>Revoked on <strong>{dateTime(order.accessRevokedAt)}</strong></p>}
          <div className="row">
            {accessStatus !== "revoked" && <button type="button" className="btn btn-danger btn-sm" disabled={accessBusy} onClick={() => updateAccess(false)}>Revoke ticket access</button>}
            {order.status === "paid" && <button type="button" className="btn btn-secondary btn-sm" disabled={accessBusy} onClick={() => updateAccess(true)}><AdminIcon name="refresh" /> {accessStatus === "unissued" ? "Send secure link & PIN" : "Send new link & PIN"}</button>}
          </div>
          {accessMessage && <Notice kind={accessMessage.kind}>{accessMessage.text}</Notice>}
        </section>
        <section className="admin-dialog-card admin-admission-card">
          <div className="admin-dialog-section-heading">
            <h3>Admission tickets</h3>
            {tickets.length > 0 && <span>{checkedIn} of {tickets.length} checked in</span>}
          </div>
          {tickets.length ? (
            <ul className="admin-admission-list" role="list">
              {tickets.map((ticket) => (
                <li className="admin-admission-row" key={ticket.id}>
                  <div className="admin-admission-ticket">
                    <div className="admin-identity">
                      <AdminAvatar name={ticket.guestName} />
                      <div>
                        <strong className="admin-identity-title">{ticket.guestName}</strong>
                        <span className="admin-identity-subtitle">{tierFor(ticket.tierId)}</span>
                      </div>
                    </div>
                    <div className="admin-admission-ticket-id">
                      <span>Ticket ID</span>
                      <code className="admin-admission-code">{ticket.reference}</code>
                    </div>
                    <StatusBadge status={ticket.status} />
                  </div>
                  {ticket.status === "used" && (
                    <div className="admin-admission-entry">
                      <h4><AdminIcon name="check" /> Entry details</h4>
                      <dl>
                        <div>
                          <dt>Checked in</dt>
                          <dd>{ticket.usedAt ? <time dateTime={ticket.usedAt}>{dateTime(ticket.usedAt)}</time> : "Not recorded"}</dd>
                        </div>
                        <div><dt>Entrance</dt><dd>{ticket.usedDoor || "Not recorded"}</dd></div>
                        <div><dt>Checked in by</dt><dd>{ticket.usedBy || "Not recorded"}</dd></div>
                      </dl>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          ) : <p className="muted admin-admission-empty">No admission tickets have been issued.</p>}
        </section>
      </div>
    </AdminDialog>
  );
}
