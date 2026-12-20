import { useState } from "react";
import { useAuth } from "../../context/AuthContext.jsx";
import { useData } from "../../context/DataContext.jsx";
import { dateTime } from "../../lib/format.js";
import { downloadCsv, matchesSearch } from "../../lib/adminData.js";
import { StatusBadge, Empty } from "../../components/ui.jsx";
import { AdminAvatar, AdminMetric, AdminPageHeader, AdminPanel, AdminProgress, AdminSearch } from "../../components/admin/AdminUI.jsx";
import AdminIcon from "../../components/admin/AdminIcon.jsx";
import AdminTable from "../../components/admin/AdminTable.jsx";

export default function OrganizerGuests() {
  const { org } = useAuth();
  const { select } = useData();
  const events = select.eventsFor(org?.id);
  const [eventId, setEventId] = useState(events.find((event) => new Date(event.date) >= new Date() && event.status === "published")?.id || events[0]?.id || "");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("all");
  const tickets = events.some((event) => event.id === eventId) ? select.ticketsFor(eventId) : [];
  const tierFor = (id) => select.tiersFor(eventId).find((tier) => tier.id === id);
  const filtered = tickets.filter((ticket) => (status === "all" || ticket.status === status) && matchesSearch(query, ticket.guestName, ticket.id, ticket.reference, tierFor(ticket.tierId)?.name));
  const checkedIn = tickets.filter((ticket) => ticket.status === "used").length;

  return (
    <>
      <AdminPageHeader title="Guests & check-in" description="Manage guest lists and monitor event admission status." actions={events.length > 0 && <button className="btn btn-secondary" onClick={() => downloadCsv("ticketing-guest-list.csv", ["Guest", "Ticket type", "Ticket ID", "Status", "Checked in", "Door"], filtered.map((ticket) => [ticket.guestName, tierFor(ticket.tierId)?.name, ticket.reference, ticket.status, ticket.usedAt, ticket.usedDoor]))}><AdminIcon name="download" /> Export guest list</button>} />
      {events.length === 0 ? <Empty title="No events yet">Create your first event to see its guest list.</Empty> : <>
        <div className="admin-toolbar"><select aria-label="Select event" value={eventId} onChange={(event) => setEventId(event.target.value)}>{events.map((event) => <option value={event.id} key={event.id}>{event.title}</option>)}</select></div>
        <div className="admin-metrics">
          <AdminMetric label="Tickets issued" value={tickets.length.toLocaleString()} icon="ticket" color="green" note="Selected event" />
          <AdminMetric label="Checked in" value={checkedIn.toLocaleString()} icon="check" color="blue" note="Admitted guests" />
          <AdminMetric label="Yet to arrive" value={(tickets.length - checkedIn).toLocaleString()} icon="clock" color="gold" note="Unused tickets" />
          <AdminMetric label="Attendance rate" value={`${tickets.length ? Math.round(checkedIn / tickets.length * 100) : 0}%`} icon="chart" color="purple" note="Checked in / issued" />
        </div>
        <AdminPanel title="Attendance progress" className="admin-section-gap"><AdminProgress value={checkedIn} total={tickets.length} label="Guests checked in" /></AdminPanel>
        <AdminPanel title="Guest list">
          <div className="admin-toolbar">
            <AdminSearch value={query} onChange={setQuery} placeholder="Search guests, ticket types or IDs" label="Search guests" />
            <select aria-label="Check-in status" value={status} onChange={(event) => setStatus(event.target.value)}><option value="all">All statuses</option><option value="valid">Yet to arrive</option><option value="used">Checked in</option></select>
          </div>
          <AdminTable rows={filtered} resetKey={`${eventId}|${query}|${status}`} columns={[
            { key: "guest", label: "Guest", sortValue: (ticket) => ticket.guestName, render: (ticket) => <div className="admin-identity"><AdminAvatar name={ticket.guestName} /><strong>{ticket.guestName}</strong></div> },
            { key: "tier", label: "Ticket type", sortValue: (ticket) => tierFor(ticket.tierId)?.name, render: (ticket) => tierFor(ticket.tierId)?.name },
            { key: "reference", label: "Ticket ID", render: (ticket) => <code className="admin-admission-code">{ticket.reference}</code> },
            { key: "status", label: "Status", sortValue: (ticket) => ticket.status, render: (ticket) => <StatusBadge status={ticket.status} /> },
            { key: "used", label: "Checked in", sortValue: (ticket) => ticket.usedAt ? new Date(ticket.usedAt).getTime() : 0, render: (ticket) => ticket.usedAt ? <><span>{dateTime(ticket.usedAt)}</span><span className="admin-identity-subtitle">{ticket.usedDoor}</span></> : <span className="muted">—</span> },
          ]} />
        </AdminPanel>
      </>}
    </>
  );
}
