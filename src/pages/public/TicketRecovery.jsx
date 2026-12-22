import { useEffect, useId, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../../data/api.js";
import { Field, Notice } from "../../components/ui.jsx";
import { AdminDialog } from "../../components/admin/AdminUI.jsx";
import ExperienceIcon from "../../components/ExperienceIcon.jsx";
import Turnstile, { useTurnstile } from "../../components/Turnstile.jsx";

export default function TicketRecovery({ event, contactHref }) {
  const [open, setOpen] = useState(false);

  return (
    <section className="booking-help booking-recovery">
      <div className="booking-help-icon"><ExperienceIcon name="ticket" /></div>
      <div className="booking-recovery-content">
        <h3>Already booked?</h3>
        <p>Get fresh links and PINs for your tickets using your booking email.</p>
        <button type="button" className="btn btn-secondary" onClick={() => setOpen(true)}>Find my tickets <ExperienceIcon name="arrow" /></button>
      </div>
      {open && <RecoveryDialog event={event} contactHref={contactHref} onClose={() => setOpen(false)} />}
    </section>
  );
}

function RecoveryDialog({ event, contactHref, onClose }) {
  const [email, setEmail] = useState("");
  const [challengeId, setChallengeId] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(null);
  const [count, setCount] = useState(0);
  const [cooldown, setCooldown] = useState(false);
  const codeInput = useRef(null);
  const formId = useId();
  const verification = useTurnstile();

  useEffect(() => {
    if (!cooldown) return;
    const timer = setTimeout(() => setCooldown(false), 60_000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  useEffect(() => { if (challengeId) codeInput.current?.focus(); }, [challengeId]);

  async function submit(verify) {
    if (busy || !verification.ready) return;
    setError("");
    setBusy(true);
    const turnstileToken = verification.token;
    try {
      if (verify) {
        const result = await api.verifyTicketRecovery(event.id, { challengeId, code, turnstileToken });
        setSent(result.sent);
        setCount(result.count || 0);
      } else {
        const result = await api.requestTicketRecovery(event.id, { email: email.trim(), turnstileToken });
        setChallengeId(result.challengeId);
        setCooldown(true);
      }
      setCode("");
    } catch (failure) {
      setError(failure.message);
    } finally {
      verification.reset();
      setBusy(false);
    }
  }

  return (
    <AdminDialog title="Find my tickets" subtitle={event.title} icon="ticket" size="small" closeDisabled={busy} onClose={onClose}
      footer={<>
        <button type="button" className="btn btn-secondary" disabled={busy} onClick={onClose}>{sent !== null ? "Close" : "Cancel"}</button>
        {sent === null && <button type="submit" form={formId} className="btn btn-primary" disabled={busy || !verification.ready || (Boolean(challengeId) && code.length !== 6)}>{busy ? "Please wait…" : challengeId ? "Verify and send tickets" : "Send verification code"}</button>}
      </>}>
      {sent !== null ? (
        <Notice kind={sent ? "success" : "info"}>
          {sent ? <><strong>Your tickets are on the way.</strong><p>We've emailed one secure link to view {count === 1 ? "your booking" : `all ${count} of your bookings`} for this event. Open it and enter the booking PIN to see every ticket. This link replaces any previous recovery link.</p></>
            : <>There are no tickets available to resend. <Link to={contactHref}>Contact the organizer</Link> for help.</>}
        </Notice>
      ) : (
        <form id={formId} className="form-grid booking-recovery-form" onSubmit={(event) => { event.preventDefault(); submit(Boolean(challengeId)); }}>
          {challengeId ? <>
            <p>If there’s an eligible booking, a six-digit code is on its way to <strong>{email.trim()}</strong>. Enter it within 10 minutes.</p>
            <Field label="Verification code" htmlFor={`${formId}-code`}>
              <input id={`${formId}-code`} ref={codeInput} type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" minLength={6} maxLength={6} required value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, ""))} placeholder="Enter 6-digit code" />
            </Field>
            <div className="booking-recovery-links">
              <button type="button" disabled={busy || cooldown || !verification.ready} onClick={() => submit(false)}>Resend code</button>
              <button type="button" disabled={busy} onClick={() => { setChallengeId(""); setCode(""); setError(""); verification.reset(); }}>Change email</button>
            </div>
          </> : <>
            <p>Enter the email address used to book your tickets for this event.</p>
            <Field label="Booking email" htmlFor={`${formId}-email`}>
              <input id={`${formId}-email`} type="email" autoComplete="email" placeholder="you@example.com" maxLength={254} value={email} onChange={(event) => setEmail(event.target.value)} required />
            </Field>
          </>}
          <Turnstile {...verification.widgetProps} />
          {error && <div role="alert"><Notice kind="error">{error}</Notice></div>}
        </form>
      )}
    </AdminDialog>
  );
}
