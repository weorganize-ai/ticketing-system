import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../../context/AuthContext.jsx";
import { useData } from "../../context/DataContext.jsx";
import { api } from "../../data/api.js";
import { Field, Notice, StatusBadge } from "../../components/ui.jsx";
import { dateTime, timeOnly } from "../../lib/format.js";
import AdminIcon from "../../components/admin/AdminIcon.jsx";
import { AdminAvatar, AdminDialog } from "../../components/admin/AdminUI.jsx";
import TicketQrScanner from "./TicketQrScanner.jsx";
import "../../admin.css";

export default function DoorScanner() {
  const { user, org, signOut } = useAuth();
  const { select, actions, db } = useData();
  const [door, setDoor] = useState(null);
  const [pin, setPin] = useState("");
  const [pinErr, setPinErr] = useState(null);
  const [accessBusy, setAccessBusy] = useState(false);
  const [code, setCode] = useState("");
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [scanErr, setScanErr] = useState(null);
  const [lastToken, setLastToken] = useState("");
  const [related, setRelated] = useState(null);
  const [relatedBusy, setRelatedBusy] = useState(false);
  const scanInFlight = useRef(false);
  const eventIds = new Set(org ? select.eventsFor(org.id).map((event) => event.id) : []);
  const admissions = door
    ? db.tickets.filter((ticket) => eventIds.has(ticket.eventId) && ticket.status === "used" && ticket.usedDoor === door.label && ticket.usedAt)
      .sort((a, b) => new Date(b.usedAt) - new Date(a.usedAt))
    : [];

  async function openScanner(e) {
    e.preventDefault();
    if (accessBusy || !user) return;
    setPinErr(null);
    setAccessBusy(true);
    try {
      setDoor(await api.unlockDoor(user.id, pin));
      setPin("");
    } catch (error) {
      setPinErr(error.message);
    } finally {
      setAccessBusy(false);
    }
  }

  async function closeScanner() {
    if (!door) return true;
    setAccessBusy(true);
    setScanErr(null);
    try {
      await api.lockDoor(door.id);
      setDoor(null);
      setResult(null);
      setCode("");
      setLastToken("");
      setRelated(null);
      return true;
    } catch (error) {
      setScanErr(error.message);
      return false;
    } finally {
      setAccessBusy(false);
    }
  }

  function submitScan(value) {
    const token = value.trim();
    if (!token || !door || accessBusy || related || scanInFlight.current) return false;
    scanInFlight.current = true;
    setBusy(true);
    setScanErr(null);
    setResult(null);
    setLastToken("");
    actions.checkIn(token, door.id).then((response) => {
      setResult(response);
      if (response.ticket) setLastToken(token);
      setCode("");
    }).catch((error) => {
      if (error.code === "DOOR_LOCKED") {
        setDoor(null);
        setCode("");
        setPinErr(error.message);
      } else {
        setScanErr(error.message);
      }
    }).finally(() => {
      scanInFlight.current = false;
      setBusy(false);
    });
    return true;
  }

  // Clear the shown result/error to resume automatic camera scanning.
  function scanNext() {
    setResult(null);
    setScanErr(null);
    setLastToken("");
    setCode("");
  }

  async function viewRelatedTickets() {
    const token = code.trim() || lastToken;
    if (!token || !door || accessBusy || scanInFlight.current) return;
    scanInFlight.current = true;
    setRelatedBusy(true);
    setScanErr(null);
    try {
      setRelated(await api.relatedTickets(token, door.id));
    } catch (error) {
      if (error.code === "DOOR_LOCKED") {
        setDoor(null);
        setCode("");
        setLastToken("");
        setPinErr(error.message);
      } else {
        setScanErr(error.message);
      }
    } finally {
      scanInFlight.current = false;
      setRelatedBusy(false);
    }
  }

  return (
    <div className="admin-app door-workspace">
      <header className="door-topbar">
        <Link to="/" className="admin-brand"><span className="admin-brand-mark"><AdminIcon name="ticket" /></span><span className="admin-brand-text">Ticketing<span>.</span></span></Link>
        <div className="door-topbar-account">
          <AdminAvatar name={user?.name} /><span>{user?.name}</span>
          <button className="btn btn-secondary btn-sm" disabled={busy || accessBusy || relatedBusy} onClick={async () => { if (await closeScanner()) signOut(); }}>Sign out</button>
        </div>
      </header>
      <main className="door-main" id="main">
        <div className="door-panel">
          {!door ? (
            <>
              <span className="door-heading-icon"><AdminIcon name="key" /></span>
              <p className="door-org-name">{org?.name}</p>
              <h1>Open the scanner</h1>
              <p className="muted">Enter your door PIN to begin checking guests in.</p>
              <form className="door-form" onSubmit={openScanner}>
                <Field label="Door PIN" htmlFor="pin">
                  <input id="pin" type="password" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))} inputMode="numeric" pattern="[0-9]{4,8}" minLength={4} maxLength={8} placeholder="Enter 4–8 digit PIN" autoFocus required />
                </Field>
                {pinErr && <Notice kind="error">{pinErr}</Notice>}
                <button className="btn btn-primary btn-block" disabled={accessBusy}>{accessBusy ? "Opening…" : "Open scanner"} <AdminIcon name="arrow" /></button>
              </form>
            </>
          ) : (
            <>
              <div className="row-between door-scanner-heading">
                <div><p className="door-org-name">{org?.name}</p><h1>{door.label}</h1></div>
                <button className="btn btn-secondary btn-sm" disabled={busy || accessBusy || relatedBusy} onClick={closeScanner}>Close scanner</button>
              </div>
              <div className="door-admissions"><span><AdminIcon name="check" /> Recorded admissions</span><strong>{admissions.length}</strong></div>
              <TicketQrScanner onScan={submitScan} disabled={busy || accessBusy || relatedBusy || Boolean(related)} paused={Boolean(result) || Boolean(scanErr)} onScanNext={scanNext} />
              <div className="door-feedback" role="status" aria-live="polite" aria-atomic="true">
                {busy && <p>Checking ticket…</p>}
                {scanErr && <Notice kind="error">{scanErr}</Notice>}
                {result && <ResultPanel result={result} />}
              </div>
              <form className="door-form door-manual" onSubmit={(event) => { event.preventDefault(); submitScan(code); }}>
                <Field label="Ticket token" htmlFor="code" hint="Scan or enter the unique token to admit a guest. Enter a ticket ID to review its entry details.">
                  <input id="code" required value={code} onChange={(e) => setCode(e.target.value)} placeholder="Enter ticket token or ID" autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={128} enterKeyHint="go" />
                </Field>
                <div className="door-manual-actions">
                  <button type="submit" className="btn btn-primary" disabled={busy || accessBusy || relatedBusy || !code.trim()}><AdminIcon name="check" /> Check in with token</button>
                  <button type="button" className="btn btn-secondary" disabled={busy || accessBusy || relatedBusy || !(code.trim() || lastToken)} onClick={viewRelatedTickets}><AdminIcon name="users" /> {relatedBusy ? "Loading…" : "View related tickets"}</button>
                </div>
              </form>
            </>
          )}
        </div>
        {door && admissions.length > 0 && <section className="door-panel door-recent"><h2>Recent admissions</h2>{admissions.slice(0, 5).map((ticket) => <div className="admin-compact-row" key={ticket.id}><AdminAvatar name={ticket.guestName} /><div><strong>{ticket.guestName}</strong><small>{select.event(ticket.eventId)?.title}</small></div><small>{timeOnly(ticket.usedAt)}</small></div>)}</section>}
      </main>
      {related && <RelatedTicketsDialog booking={related} onClose={() => setRelated(null)} />}
    </div>
  );
}

function RelatedTicketsDialog({ booking, onClose }) {
  const admitted = booking.tickets.filter((ticket) => ticket.status === "used").length;
  return (
    <AdminDialog title="Related tickets" subtitle={`Booking ${booking.orderReference ?? booking.orderId}`} icon="users" size="wide" onClose={onClose}>
      <div className="admin-order-modal">
        <div className="admin-order-event">
          <div className="admin-identity"><span className="admin-metric-icon metric-green"><AdminIcon name="ticket" /></span><div><strong className="admin-identity-title">{booking.eventTitle}</strong><span className="admin-identity-subtitle">{booking.eventVenue} · {dateTime(booking.eventDate)}</span></div></div>
          <div className="admin-order-event-status">{booking.isTest ? <span className="badge badge-warning">Test booking</span> : <StatusBadge status={booking.status} />}</div>
        </div>
        <div className="admin-order-info-grid">
          <section className="admin-dialog-card"><h3>Booking details</h3><dl className="admin-dialog-facts"><div><dt>Booked by</dt><dd>{booking.buyerName}</dd></div><div><dt>Booked on</dt><dd>{dateTime(booking.bookedAt)}</dd></div></dl></section>
          <section className="admin-dialog-card"><h3>Admission summary</h3><dl className="admin-dialog-facts"><div><dt>Tickets issued</dt><dd>{booking.tickets.length}</dd></div><div><dt>Checked in</dt><dd>{admitted}</dd></div><div><dt>Yet to check in</dt><dd>{booking.tickets.length - admitted}</dd></div></dl></section>
        </div>
        <section className="admin-dialog-card admin-admission-card">
          <div className="admin-dialog-section-heading"><h3>All tickets</h3><span>{admitted} of {booking.tickets.length} checked in</span></div>
          <ul className="admin-admission-list" role="list">
            {booking.tickets.map((ticket) => (
              <li className="admin-admission-row" key={ticket.id}>
                <div className="admin-admission-ticket">
                  <div className="admin-identity"><AdminAvatar name={ticket.guestName} /><div><strong className="admin-identity-title">{ticket.guestName}</strong><span className="admin-identity-subtitle">{ticket.tierName}</span>{ticket.id === booking.matchedTicketId && <span className="badge badge-info">Looked up ticket</span>}</div></div>
                  <div className="admin-admission-ticket-id"><span>Ticket ID</span><code className="admin-admission-code">{ticket.reference}</code></div>
                  <StatusBadge status={ticket.status} />
                </div>
                {ticket.status === "used" && <div className="admin-admission-entry"><h4><AdminIcon name="check" /> Entry details</h4><dl><div><dt>Checked in</dt><dd>{ticket.usedAt ? <time dateTime={ticket.usedAt}>{dateTime(ticket.usedAt)}</time> : "Not recorded"}</dd></div><div><dt>Entrance</dt><dd>{ticket.usedDoor || "Not recorded"}</dd></div><div><dt>Checked in by</dt><dd>{ticket.usedBy || "Not recorded"}</dd></div></dl></div>}
              </li>
            ))}
          </ul>
        </section>
      </div>
    </AdminDialog>
  );
}

function ResultPanel({ result }) {
  if (result.ticket) {
    const { ticket } = result;
    const used = result.result === "used";
    const invalid = result.result === "invalid";
    return (
      <div className={`result ${used ? "result-used" : invalid ? "result-invalid" : "result-admitted"}`}>
        <div className="door-result-header">
          <span className="door-result-icon"><AdminIcon name={used ? "clock" : invalid ? "close" : "check"} /></span>
          <h2>{used ? "Already used" : invalid ? "Ticket not admitted" : "Admitted"}</h2>
        </div>
        <div className="door-result-body">
          <div className="door-result-guest">
            <AdminAvatar name={ticket.guestName} />
            <div>
              <p className="door-result-name">{ticket.guestName}</p>
              <p className="door-result-event">{result.tierName} · {result.eventTitle}</p>
            </div>
          </div>
          {result.reason && <p className="door-result-reason">{result.reason}</p>}
          <dl className="door-result-details">
            <div className="door-result-ticket-id"><dt><AdminIcon name="ticket" /> Ticket ID</dt><dd><code>{ticket.reference}</code></dd></div>
            <div className="door-result-time">
              <dt><AdminIcon name="clock" /> Checked in</dt>
              <dd>{ticket.usedAt ? <time dateTime={ticket.usedAt}>{dateTime(ticket.usedAt)}</time> : "Not recorded"}</dd>
            </div>
            <div><dt><AdminIcon name="key" /> Entrance</dt><dd>{ticket.usedDoor || "Not recorded"}</dd></div>
            <div><dt><AdminIcon name="users" /> Checked in by</dt><dd>{ticket.usedBy || "Not recorded"}</dd></div>
            {result.eventVenue && <div className="door-result-venue"><dt><AdminIcon name="building" /> Event venue</dt><dd>{result.eventVenue}</dd></div>}
          </dl>
        </div>
      </div>
    );
  }
  return (
    <div className="result result-invalid">
      <div className="door-result-header">
        <span className="door-result-icon"><AdminIcon name="close" /></span>
        <h2>Invalid ticket</h2>
      </div>
      <div className="door-result-body"><p className="door-result-message">This ticket can’t be used at this entrance.</p></div>
    </div>
  );
}
