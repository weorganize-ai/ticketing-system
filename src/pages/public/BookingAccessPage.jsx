import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api } from "../../data/api.js";
import { Field, Notice } from "../../components/ui.jsx";
import Loader from "../../components/Loader.jsx";
import ExperienceIcon from "../../components/ExperienceIcon.jsx";
import Turnstile, { useTurnstile } from "../../components/Turnstile.jsx";
import { TicketCollection } from "./TicketPage.jsx";

export default function BookingAccessPage({ recovery = false }) {
  const { orgId, token } = useParams();
  return <BookingAccess key={`${orgId}/${token}`} orgId={orgId} token={token} recovery={recovery} />;
}

function BookingAccess({ orgId, token, recovery }) {
  const getAccess = recovery ? api.getRecoveryAccess : api.getBookingAccess;
  const unlockAccess = recovery ? api.unlockRecoveryAccess : api.unlockBookingAccess;
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const [loaded, setLoaded] = useState(false);
  const [pin, setPin] = useState("");
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState(0);
  const verification = useTurnstile();
  const open = Boolean(result);
  const locked = error?.code === "ACCESS_LOCKED";

  useEffect(() => {
    let active = true;
    let pending = false;
    async function refresh() {
      if (pending) return;
      pending = true;
      try {
        const value = await getAccess(orgId, token);
        if (active) { setResult(value); setError(null); }
      } catch (err) {
        if (active) { setResult(null); setError(err); }
      } finally {
        pending = false;
        if (active) setLoaded(true);
      }
    }
    refresh();
    const timer = open || locked ? setInterval(refresh, open ? 3000 : 15000) : null;
    const onVisible = () => { if (document.visibilityState === "visible" && (open || locked)) refresh(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      active = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [orgId, token, open, locked, retry]);

  async function unlock(event) {
    event.preventDefault();
    if (busy || pin.length !== 6 || !verification.ready) return;
    setBusy(true);
    try {
      await unlockAccess(orgId, token, { pin, turnstileToken: verification.token });
      setResult(await getAccess(orgId, token));
      setError(null);
    } catch (err) {
      setError(err);
      verification.reset();
    } finally {
      setPin("");
      setBusy(false);
    }
  }

  if (result?.tickets.length) return <TicketCollection tickets={result.tickets} />;
  const needsPin = error?.code === "PIN_REQUIRED" || error?.code === "PIN_INCORRECT";
  const singleTicket = error?.scope === "ticket";
  const unavailable = error?.code === "ACCESS_REVOKED" || error?.code === "ACCESS_NOT_FOUND";
  return (
    <div className="container booking-access-page">
      <section className="card auth-form-card booking-access-card">
        <span className="success-icon"><ExperienceIcon name="shield" /></span>
        <h1>{singleTicket ? "Access your ticket" : "Access your tickets"}</h1>
        <p>Enter the six-digit booking PIN from your confirmation email to view {singleTicket ? "your ticket and QR code." : "your tickets and QR codes."}</p>
        {!loaded ? <Loader label="Checking booking access" /> : <>
          {error && error.code !== "PIN_REQUIRED" && <Notice kind={locked ? "warning" : "error"}>{error.message}{locked && error.lockedUntil && <p>Try again after <strong>{new Date(error.lockedUntil).toLocaleString()}</strong>.</p>}</Notice>}
          {needsPin && <form className="form-grid" onSubmit={unlock}>
            <Field label="Booking PIN" htmlFor="booking-pin" required hint="Three incorrect attempts lock booking access for 30 minutes." validate={(value) => /^\d{6}$/.test(value) ? "" : "Enter the six-digit booking PIN."}>
              <div className="password-field-input">
                <input id="booking-pin" value={pin} onChange={(event) => setPin(event.target.value.replace(/\D/g, "").slice(0, 6))} type={visible ? "text" : "password"} inputMode="numeric" autoComplete="off" required minLength={6} maxLength={6} pattern="[0-9]{6}" placeholder="Enter 6-digit PIN" />
                <button type="button" className="password-field-toggle" aria-label={visible ? "Hide PIN" : "Show PIN"} onClick={() => setVisible(!visible)}><ExperienceIcon name={visible ? "eyeOff" : "eye"} /></button>
              </div>
            </Field>
            <Turnstile {...verification.widgetProps} />
            <button type="submit" className="btn btn-primary btn-block" disabled={busy || pin.length !== 6 || !verification.ready}>{busy ? "Verifying…" : singleTicket ? "View ticket" : "View all tickets"} <ExperienceIcon name="arrow" /></button>
          </form>}
          {!needsPin && !unavailable && <button type="button" className="btn btn-secondary btn-block" onClick={() => setRetry((value) => value + 1)}>Check access again</button>}
          <p className="auth-bottom-note">Need help accessing your booking? <Link to="/contact">Contact support</Link></p>
        </>}
      </section>
    </div>
  );
}
