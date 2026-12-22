import { useEffect, useMemo, useRef, useState } from "react";
import { useParams, useNavigate, useSearchParams, Link } from "react-router-dom";
import { useData } from "../../context/DataContext.jsx";
import { eventPath } from "../../lib/eventUrl.js";
import { saveBookingDraft, loadBookingDraft, clearBookingDraft } from "../../lib/bookingDraft.js";
import { money, fullDate, timeOnly } from "../../lib/format.js";
import { Notice, Field, RequiredMark } from "../../components/ui.jsx";
import Turnstile, { useTurnstile } from "../../components/Turnstile.jsx";
import Poster from "../../components/Poster.jsx";
import ExperienceIcon from "../../components/ExperienceIcon.jsx";
import TicketRecovery from "./TicketRecovery.jsx";

const SINGULAR_TICKET_NAMES = new Map([
  ["adults", "Adult"], ["children", "Child"], ["infants", "Infant"],
  ["kids", "Kid"], ["babies", "Baby"],
]);

export default function EventDetailPage() {
  const { slug, id } = useParams();
  return <EventBooking key={id || slug} slug={slug} id={id} />;
}

function EventBooking({ slug, id }) {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { select, actions, config, refresh } = useData();
  const verification = useTurnstile();

  // Resolve by id when present (authoritative); fall back to slug for legacy
  // /events/<slug> links. The id disambiguates same-titled events across orgs.
  const event = id ? select.event(id) : select.eventBySlug(slug);

  // Send every visitor to the canonical /events/<slug>/<id> URL so links are
  // unambiguous and stay readable (legacy slug links and stale slugs self-heal).
  const canonical = event ? eventPath(event) : null;
  const currentPath = id
    ? `/events/${encodeURIComponent(slug)}/${encodeURIComponent(id)}`
    : `/events/${encodeURIComponent(slug)}`;
  useEffect(() => {
    if (canonical && canonical !== currentPath) navigate(canonical, { replace: true });
  }, [canonical, currentPath, navigate]);
  const org = event && select.org(event.orgId);
  const tiers = event ? select.tiersFor(event.id).filter((t) => t.active) : [];

  const [qty, setQty] = useState({});
  const [buyer, setBuyer] = useState({ name: "", email: "" });
  const [guestNames, setGuestNames] = useState({});
  const [buyerAttending, setBuyerAttending] = useState(true);
  const [touchedGuests, setTouchedGuests] = useState({});
  const [showGuestErrors, setShowGuestErrors] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const [restoredNotice, setRestoredNotice] = useState(false);
  const restoredRef = useRef(false);

  // Returning from a cancelled/abandoned Stripe checkout: Stripe sends the buyer
  // back to /events/<slug>/<id>?checkout=cancelled, a fresh page load that wiped
  // the form. Restore the draft saved just before the redirect so they don't have
  // to re-type their selection and details. Success returns via /payment/return,
  // so this never fires on a completed booking.
  useEffect(() => {
    if (restoredRef.current) return;
    if (searchParams.get("checkout") !== "cancelled" || !event) return;
    restoredRef.current = true;
    const draft = loadBookingDraft(event.id);
    if (draft) {
      if (draft.qty) setQty(draft.qty);
      if (draft.buyer) setBuyer(draft.buyer);
      if (draft.guestNames) setGuestNames(draft.guestNames);
      if (typeof draft.buyerAttending === "boolean") setBuyerAttending(draft.buyerAttending);
      setRestoredNotice(true);
    }
    // Drop the marker so a refresh doesn't re-trigger and the URL stays clean.
    const next = new URLSearchParams(searchParams);
    next.delete("checkout");
    setSearchParams(next, { replace: true });
  }, [event, searchParams, setSearchParams]);

  const lines = useMemo(
    () =>
      tiers
        .map((t) => ({ tier: t, qty: Math.max(0, Math.min(qty[t.id] || 0, t.inventory - t.sold, t.maxPerOrder)) }))
        .filter((l) => l.qty > 0),
    [tiers, qty]
  );
  const totalCents = lines.reduce((s, l) => s + l.qty * l.tier.priceCents, 0);
  const totalSeats = lines.reduce((s, l) => s + l.qty, 0);
  const labelCounts = new Map();
  const guestFields = lines.flatMap(({ tier, qty: quantity }) => {
    const name = tier.name.trim();
    const singular = SINGULAR_TICKET_NAMES.get(name.toLowerCase()) || name;
    return Array.from({ length: quantity }, (_, index) => {
      const count = (labelCounts.get(singular) || 0) + 1;
      labelCounts.set(singular, count);
      return { id: `guest-${tier.id}-${index}`, label: `${singular} ${count}`, tierName: name };
    });
  });
  const firstAttendee = guestFields.find((guest) => /\badults?\b/i.test(guest.tierName)) ||
    guestFields.find((guest) => !/\b(children|child|infants?|kids?|babies|baby|toddlers?)\b/i.test(guest.tierName));
  const usesBuyerName = (guest) => buyerAttending && firstAttendee?.id === guest.id;
  const guestValue = (guest) => usesBuyerName(guest) ? buyer.name : guestNames[guest.id] || "";

  if (!event) {
    return (
      <div className="container">
        <Notice kind="error">Event not found.</Notice>
        <p><Link to="/events">← Back to events</Link></p>
      </div>
    );
  }

  const left = (t) => t.inventory - t.sold;
  const contactParams = new URLSearchParams({ eventId: event.id, topic: "Tickets" });
  const setTierQty = (t, next) => {
    const clamped = Math.max(0, Math.min(next, Math.min(t.maxPerOrder, left(t))));
    setQty((q) => ({ ...q, [t.id]: clamped }));
  };

  async function submit(e) {
    e.preventDefault();
    if (busy || !verification.ready) return;
    const simulate = e.nativeEvent.submitter?.value === "simulate";
    setErr(null);
    setShowGuestErrors(true);
    if (totalSeats === 0) return setErr("Choose at least one ticket.");
    if (!buyer.name.trim() || !buyer.email.trim())
      return setErr("Enter your name and email.");
    const missing = guestFields.find((guest) => !guestValue(guest).trim() || guestValue(guest).length > 120);
    if (missing) {
      document.getElementById(missing.id)?.focus();
      return setErr("Enter a name for every selected ticket.");
    }
    setBusy(simulate ? "simulate" : "checkout");
    const cart = {
      eventId: event.id,
      orgId: event.orgId,
      buyerName: buyer.name.trim(),
      buyerEmail: buyer.email.trim(),
      items: lines.map((l) => ({ tierId: l.tier.id, qty: l.qty })),
      guests: guestFields.map((guest) => guestValue(guest).trim()),
      totalCents,
      eventTitle: event.title,
      eventSlug: event.slug,
      turnstileToken: verification.token,
    };
    try {
      if (!simulate && config.stripeEnabled) {
        // Real payment: create a Stripe Checkout session and redirect.
        const session = await actions.createCheckoutSession(cart);
        if (session.mode === "stripe" && session.url) {
          // Persist the draft so a Back/Cancel on Stripe can restore the form.
          saveBookingDraft(event.id, { qty, buyer, guestNames, buyerAttending });
          window.location.href = session.url;
          return;
        }
      }
      // Demo payment: issue tickets immediately.
      const { tickets } = await (simulate ? actions.simulatePayment(cart) : actions.checkout({ ...cart, channel: "online" }));
      clearBookingDraft(event.id);
      navigate(`/tickets/${tickets[0].code}`, { state: { codes: tickets.map((t) => t.code) } });
    } catch (e2) {
      verification.reset();
      setErr(e2.message);
      if (e2.code === "TICKETS_UNAVAILABLE") await refresh();
      setBusy(false);
    }
  }

  return (
    <div className="container booking-page">
      <nav className="public-breadcrumb" aria-label="Breadcrumb"><Link to="/">Home</Link><span aria-hidden="true">/</span><Link to="/events">Explore events</Link><span aria-hidden="true">/</span><span>{event.title}</span></nav>
      <div className="event-detail-grid">
        <div>
          <div className="booking-event-heading">
            <span className="booking-category">{event.category}</span>
            <h1>{event.title}</h1>
            <p>Hosted by <strong>{org?.name}</strong></p>
            <a className="btn btn-primary booking-mobile-cta" href="#booking-form">Get tickets <ExperienceIcon name="arrow" /></a>
          </div>
          <div className="public-event-cover">
            <Poster category={event.category} color={event.coverColor} slug={event.slug} coverImage={event.coverImage} title={event.title} />
          </div>
          <div className="booking-event-facts">
            <div><span className="experience-benefit-icon"><ExperienceIcon name="calendar" /></span><div><small>Date & time</small><strong>{fullDate(event.date)}</strong><span>{timeOnly(event.date)}</span></div></div>
            <div><span className="experience-benefit-icon"><ExperienceIcon name="pin" /></span><div><small>Venue</small><strong>{event.venue}</strong><span>{event.address}</span></div></div>
          </div>
          <section className="booking-about">
            <h2>About this event</h2>
            <p>{event.description}</p>
          </section>
          <section className="booking-help">
            <div className="booking-help-icon"><ExperienceIcon name="phone" /></div>
            <div><h3>Questions about this event?</h3><p>Ask the organizer about venue access, booking arrangements or changes.</p><Link to={`/contact?${contactParams}`}>Contact organizer <ExperienceIcon name="arrow" /></Link></div>
          </section>
          <TicketRecovery event={event} contactHref={`/contact?${contactParams}`} />
        </div>

        <form id="booking-form" className="card public-ticket-form booking-form" onSubmit={submit} onInvalid={() => setShowGuestErrors(true)}>
          <div className="booking-form-header">
            <p className="experience-eyebrow">Reserve your place</p>
            <h2>Get tickets</h2>
            <p>Choose your ticket type and complete your booking.</p>
          </div>
          {restoredNotice && <Notice kind="info">Payment cancelled — we've kept your booking details. Review them and try again.</Notice>}
          <section className="booking-form-section">
            <h3><span className="booking-step-number">1</span><span>Select tickets<RequiredMark /></span></h3>
            {tiers.length === 0 && <p className="muted">Tickets are currently unavailable for this event.</p>}
            {tiers.map((t) => {
              const remaining = left(t);
              const n = lines.find((line) => line.tier.id === t.id)?.qty || 0;
              return (
                <div key={t.id} className={`booking-tier${n > 0 ? " booking-tier-selected" : ""}`}>
                  <div className="row-between">
                    <strong>{t.name}</strong>
                    <span className="booking-tier-price">{t.priceCents ? money(t.priceCents) : "Free"}</span>
                  </div>
                  {t.description && <p className="booking-tier-description">{t.description}</p>}
                  {remaining <= 0 ? (
                    <span className="badge badge-danger">Sold out</span>
                  ) : (
                    <div className="qty booking-qty">
                      <button type="button" onClick={() => setTierQty(t, n - 1)} disabled={n <= 0} aria-label={`Fewer ${t.name}`}>−</button>
                      <output aria-label={`${t.name} quantity`}>{n}</output>
                      <button type="button" onClick={() => setTierQty(t, n + 1)} disabled={n >= Math.min(t.maxPerOrder, remaining)} aria-label={`More ${t.name}`}>+</button>
                      <span className="booking-availability">{remaining} available</span>
                    </div>
                  )}
                </div>
              );
            })}
          </section>
          <section className="booking-form-section booking-buyer">
            <h3><span className="booking-step-number">2</span> Your details</h3>
            <Field label="Your name" htmlFor="bn">
              <input id="bn" required maxLength={120} autoComplete="name" value={buyer.name} onChange={(e) => setBuyer({ ...buyer, name: e.target.value })} placeholder="Full name" />
            </Field>
            <Field label="Email address" htmlFor="be" hint="Used to identify your booking.">
              <input id="be" type="email" required maxLength={254} autoComplete="email" value={buyer.email} onChange={(e) => setBuyer({ ...buyer, email: e.target.value })} placeholder="you@example.com" />
            </Field>
          </section>
          <section className="booking-form-section booking-guests" aria-labelledby="booking-guests-heading">
            <h3 id="booking-guests-heading"><span className="booking-step-number">3</span> Who is coming?</h3>
            <p className="booking-guests-description">One name per person. Each name is shown on that person's ticket.</p>
            {guestFields.length === 0 ? (
              <div className="booking-guests-empty"><ExperienceIcon name="ticket" /><span>Select tickets above to add attendee names.</span></div>
            ) : (
              <>
                {firstAttendee && <label className="booking-attending">
                  <input type="checkbox" checked={buyerAttending} onChange={(e) => setBuyerAttending(e.target.checked)} />
                  <span>I'm attending (use my name for {firstAttendee.label})</span>
                </label>}
                <div className="booking-guest-grid">
                  {guestFields.map((guest) => {
                    const useBuyer = usesBuyerName(guest);
                    const value = guestValue(guest);
                    const invalid = (showGuestErrors || touchedGuests[guest.id]) && !value.trim();
                    return (
                      <div className="field booking-guest-field" key={guest.id}>
                        <label htmlFor={guest.id}>{guest.label}<RequiredMark /></label>
                        <input
                          id={guest.id}
                          value={value}
                          aria-required="true"
                          maxLength={120}
                          readOnly={useBuyer}
                          placeholder={useBuyer ? "Your name from above" : "Full name"}
                          autoComplete="off"
                          aria-invalid={invalid || undefined}
                          aria-describedby={invalid ? `${guest.id}-error` : undefined}
                          onChange={(e) => {
                            setGuestNames((previous) => ({ ...previous, [guest.id]: e.target.value }));
                            if (err === "Enter a name for every selected ticket.") setErr(null);
                          }}
                          onBlur={() => setTouchedGuests((previous) => ({ ...previous, [guest.id]: true }))}
                        />
                        {invalid && <span className="field-error booking-guest-error" id={`${guest.id}-error`}>Enter a name for {guest.label}.</span>}
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </section>
          <section className="booking-form-section">
            <h3><span className="booking-step-number">4</span> Order summary</h3>
            <div className="booking-order-summary" aria-live="polite">
              {lines.length ? lines.map(({ tier, qty: quantity }) => (
                <div className="booking-order-line" key={tier.id}><span>{quantity} × {tier.name}</span><strong>{money(quantity * tier.priceCents)}</strong></div>
              )) : <p className="muted">Select tickets to see your order summary.</p>}
              <div className="booking-order-total"><div><strong>Total</strong><span>{totalSeats} {totalSeats === 1 ? "ticket" : "tickets"}</span></div><strong>{money(totalCents)}</strong></div>
            </div>
            <Turnstile {...verification.widgetProps} />
            {err && <Notice kind="error">{err}</Notice>}
            <p className="form-note">By continuing, you agree to our <Link to="/terms-and-conditions" target="_blank">Terms & Conditions</Link> and acknowledge our <Link to="/privacy-policy" target="_blank">Privacy Policy</Link>.</p>
            <button type="submit" value="checkout" className="btn btn-primary btn-block booking-checkout" disabled={Boolean(busy) || totalSeats === 0 || !verification.ready}>
              {busy === "checkout" ? "Checking availability…" : config.stripeEnabled ? "Continue to checkout" : "Checkout"} <ExperienceIcon name="arrow" />
            </button>
            <p className="booking-payment-note"><ExperienceIcon name="shield" />
              {config.stripeEnabled ? "Payment is completed through Stripe." : "Demo checkout • No real payment is taken."}
            </p>
            {config.testPaymentEnabled && (
              <div className="booking-test-payment">
                {config.stripeEnabled && <p className="booking-or">or try it out</p>}
                <button type="submit" value="simulate" className="btn btn-secondary btn-block booking-checkout" disabled={Boolean(busy) || totalSeats === 0 || !verification.ready}>
                  <ExperienceIcon name="ticket" /> {busy === "simulate" ? "Checking availability…" : "Book a demo ticket"}
                </button>
                <p className="booking-payment-note">Demo booking · Issues a sample ticket instantly, no payment taken.</p>
              </div>
            )}
          </section>
        </form>
      </div>
    </div>
  );
}
