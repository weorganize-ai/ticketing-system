import { useEffect, useState } from "react";
import { useLocation, useParams, Link } from "react-router-dom";
import { api } from "../../data/api.js";
import { fullDate, timeOnly } from "../../lib/format.js";
import { Notice, StatusBadge } from "../../components/ui.jsx";
import Loader from "../../components/Loader.jsx";
import Qr from "../../components/Qr.jsx";
import ExperienceIcon from "../../components/ExperienceIcon.jsx";

export default function TicketPage() {
  const { code } = useParams();
  const location = useLocation();
  const orderCodes = location.state?.codes;
  const [loaded, setLoaded] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const result = loaded?.locationKey === location.key && loaded.attempt === attempt ? loaded : null;

  useEffect(() => {
    let active = true;
    const codes = [...new Set(orderCodes?.includes(code) ? orderCodes : [code])];
    Promise.allSettled(codes.map(api.getTicket)).then((responses) => {
      if (!active) return;
      const tickets = responses.filter((response) => response.status === "fulfilled").map((response) => response.value);
      const failures = responses.filter((response) => response.status === "rejected");
      setLoaded({
        locationKey: location.key,
        attempt,
        tickets,
        failures: failures.length,
        notFound: failures.every((response) => response.reason.status === 404),
        revoked: failures.some((response) => response.reason.code === "ACCESS_REVOKED"),
      });
    });
    return () => { active = false; };
  }, [code, orderCodes, location.key, attempt]);

  if (!result || result.tickets.length === 0) {
    return (
      <div className="container narrow ticket-confirmation">
        {!result ? <Loader label="Loading your tickets" /> : (
          <>
            <Notice kind="error">{result.revoked ? "Ticket access has been revoked. Contact the organizer for a new link." : result.notFound ? "No ticket found for that link." : "We couldn’t load your tickets."}</Notice>
            {result.revoked ? <p><Link to="/contact">Contact support</Link></p> : result.notFound ? <p><Link to="/events">Browse events</Link></p> : <button className="btn btn-secondary" onClick={() => setAttempt((value) => value + 1)}>Try again</button>}
          </>
        )}
      </div>
    );
  }

  return <TicketCollection tickets={result.tickets} failures={result.failures} onRetry={() => setAttempt((value) => value + 1)} />;
}

export function TicketCollection({ tickets, failures = 0, onRetry }) {
  const event = tickets[0].event;
  const orderReference = tickets[0].orderReference;
  const contactParams = new URLSearchParams({ eventId: event.id, topic: "Tickets" });

  return (
    <div className="container">
      <div className="ticket-confirmation">
        <span className="success-icon"><ExperienceIcon name="ticket" /></span>
        <h1>{tickets.length === 1 ? "Your ticket is ready!" : "Your tickets are ready!"}</h1>
        {orderReference && <p className="muted">Order ID <code>{orderReference}</code></p>}
        <p>{tickets.length} {tickets.length === 1 ? "ticket" : "tickets"} issued. Show each attendee’s QR code at the door. Keep your tickets private.</p>
        <div className="row">
          <button type="button" className="btn btn-primary" onClick={() => window.print()}>Print / save tickets</button>
          <Link to="/events" className="btn public-outline-button">Browse more events <ExperienceIcon name="arrow" /></Link>
        </div>
      </div>
      {tickets.some((ticket) => ticket.isTest) && <Notice kind="info">Test payment successful. No money was charged. These tickets are for testing.</Notice>}
      {failures > 0 && (
        <Notice kind="error">
          Some tickets couldn’t be loaded. <button className="btn btn-secondary btn-sm" onClick={onRetry}>Try again</button>
        </Notice>
      )}
      <div style={{ display: "grid", gap: "var(--sp-6)", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 320px), 1fr))", marginTop: "var(--sp-5)" }}>
        {tickets.map((tk) => (
            <div className="guest-ticket" key={tk.id}>
              <div className="guest-ticket-head">
                <p className="guest-ticket-eyebrow">{tk.isTest ? "Test admission ticket" : "Admission ticket"}</p>
                <p className="guest-ticket-event">{tk.event.title}</p>
                <p style={{ margin: "var(--sp-2) 0 0", color: "var(--on-dark-mute)", fontSize: "var(--fs-14)" }}>
                  {fullDate(tk.event.date)} · {timeOnly(tk.event.date)}
                </p>
                <p style={{ margin: "2px 0 0", color: "var(--on-dark-mute)", fontSize: "var(--fs-14)" }}>
                  {tk.event.venue}
                </p>
              </div>
              <div className="guest-ticket-body">
                <p className="muted" style={{ fontSize: "var(--fs-12)", letterSpacing: ".1em", textTransform: "uppercase", margin: 0 }}>Guest</p>
                <p className="guest-ticket-name">{tk.guestName}</p>
                <p style={{ margin: "var(--sp-2) 0" }}>
                  <span className="badge badge-info">{tk.tierName}</span>{" "}
                  <StatusBadge status={tk.status} />
                </p>
                {tk.admissionToken && (
                  <>
                    <div className="guest-ticket-qr">
                      <Qr value={tk.admissionToken} title={`Admission QR code for ${tk.guestName}`} />
                    </div>
                    <p className="guest-ticket-token-label">Manual entry token</p>
                    <p className="guest-ticket-code">{tk.admissionToken}</p>
                  </>
                )}
                <p className="guest-ticket-token-label">Ticket ID</p>
                <p className="guest-ticket-code">{tk.reference}</p>
              </div>
            </div>
        ))}
      </div>
      <p className="ticket-support-link" style={{ textAlign: "center", marginTop: "var(--sp-6)" }}>
        Need help with your ticket? <Link to={`/contact?${contactParams}`}>Contact the organizer</Link>
      </p>
    </div>
  );
}
