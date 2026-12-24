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
  // Dummy wallet actions for now — no pass is generated yet.
  const [walletNote, setWalletNote] = useState("");

  return (
    <div className="container">
      <div className="ticket-confirmation">
        <span className="success-icon"><ExperienceIcon name="ticket" /></span>
        <h1>{tickets.length === 1 ? "Your ticket is ready!" : "Your tickets are ready!"}</h1>
        {orderReference && <p className="muted">Order ID <code>{orderReference}</code></p>}
        <p>{tickets.length} {tickets.length === 1 ? "ticket" : "tickets"} issued. Show each attendee’s QR code at the door. Keep your tickets private.</p>
        <div className="ticket-actions">
          <button type="button" className="btn btn-primary" onClick={() => window.print()}>Print / save tickets</button>
          <Link to="/events" className="btn public-outline-button">Browse more events <ExperienceIcon name="arrow" /></Link>
          <button type="button" className="btn-wallet" onClick={() => setWalletNote("Apple Wallet passes are coming soon.")}>
            <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="currentColor"><path d="M17.05 12.94c-.03-2.3 1.88-3.4 1.96-3.46-1.07-1.56-2.73-1.78-3.32-1.8-1.41-.14-2.76.83-3.48.83-.72 0-1.83-.81-3.01-.79-1.55.02-2.98.9-3.78 2.29-1.61 2.8-.41 6.94 1.16 9.21.77 1.11 1.68 2.36 2.87 2.31 1.15-.05 1.59-.74 2.98-.74 1.39 0 1.78.74 3 .72 1.24-.02 2.02-1.13 2.78-2.25.88-1.29 1.24-2.54 1.26-2.6-.03-.01-2.42-.93-2.45-3.69zM14.77 6.1c.64-.77 1.07-1.85.95-2.92-.92.04-2.03.61-2.69 1.38-.59.68-1.11 1.77-.97 2.82 1.03.08 2.07-.52 2.71-1.28z"/></svg>
            <span><small>Add to</small><strong>Apple Wallet</strong></span>
          </button>
          <button type="button" className="btn-wallet" onClick={() => setWalletNote("Samsung Wallet passes are coming soon.")}>
            <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="2.5" y="5.5" width="19" height="13" rx="2.5"/><path d="M2.5 10h19"/><circle cx="17" cy="14" r="1.2" fill="currentColor" stroke="none"/></svg>
            <span><small>Add to</small><strong>Samsung Wallet</strong></span>
          </button>
        </div>
        {walletNote && <p className="wallet-note muted" role="status">{walletNote}</p>}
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
