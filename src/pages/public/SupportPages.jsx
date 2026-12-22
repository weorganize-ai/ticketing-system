import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api } from "../../data/api.js";
import { useData } from "../../context/DataContext.jsx";
import { dateTime } from "../../lib/format.js";
import { eventPath } from "../../lib/eventUrl.js";
import { validEmail } from "../../lib/formValidation.js";
import { Field, Notice } from "../../components/ui.jsx";
import Loader from "../../components/Loader.jsx";
import Turnstile, { useTurnstile } from "../../components/Turnstile.jsx";
import ExperienceIcon from "../../components/ExperienceIcon.jsx";
import InfoPageHeader from "../../components/InfoPageHeader.jsx";
import { siteConfig } from "../../lib/siteConfig.js";

const FAQS = [
  {
    title: "Booking and tickets",
    items: [
      { question: "How do I book an event?", answer: <>Find an event in <Link to="/events">Explore events</Link>, select your ticket type and quantity, enter your name and email, and complete checkout. Your ticket page opens when the order is confirmed.</> },
      { question: "How do I use my ticket at the venue?", answer: "Open your ticket page on your phone or print your QR ticket. The door team scans each admission code when you arrive. Keep your ticket link and QR code private and ready to display." },
      { question: "Can I buy more than one ticket?", answer: "Yes. Choose the quantity you need for each ticket type, up to the available inventory and the event's per-order limit. Each ticket receives its own admission code." },
      { question: "What if I cannot find my ticket?", answer: <>Check your confirmation page and browser history for the ticket link. If you still need help, <Link to="/contact?topic=Tickets">contact the event organizer</Link> with your booking name and email. Keep full QR codes private.</> },
    ],
  },
  {
    title: "Payments and changes",
    items: [
      { question: "How are payments handled?", answer: "Where Stripe checkout is enabled, you complete payment on Stripe's checkout page. In demo mode, booking creates sample tickets without charging a payment method." },
      { question: "Can I cancel or receive a refund?", answer: <>Refund eligibility depends on the event organizer's policy, the circumstances of your booking and applicable law. See our <Link to="/refund-policy">booking and cancellation information</Link> and contact the organizer for assistance.</> },
      { question: "What if an event is postponed or cancelled?", answer: "Contact the organizer listed on the event page for the latest information, admission arrangements, and any available refund or rescheduling options." },
    ],
  },
  {
    title: "Hosting events",
    items: [
      { question: "How can I become an event organizer?", answer: <>Complete the <Link to="/register">organizer registration</Link> form. Once your application is approved, sign in with your registered email to access the organizer dashboard.</> },
      { question: "Can I create different ticket types?", answer: "Organizers can manage event details, ticket pricing, inventory, per-order limits, promo codes, guest lists and door check-ins through their dashboard." },
      { question: "How does check-in work?", answer: "Door staff use the scanner to look up admission codes and mark valid tickets as used. A ticket that has already been scanned is identified at subsequent checks." },
    ],
  },
];

function HelpBanner() {
  return (
    <div className="info-help-banner">
      <div><h2>Still need a hand?</h2><p>Find the right contact for your event or booking.</p></div>
      <Link to="/contact" className="btn experience-hero-button">Contact us <ExperienceIcon name="arrow" /></Link>
    </div>
  );
}

export function AboutPage() {
  return (
    <>
      <InfoPageHeader eyebrow="About us" title="Great moments bring us together." description="Ticketing connects people with live experiences and gives organizers the tools to make them happen." image="/img/events/hero.webp" />
      <div className="container info-section">
        <section className="about-story">
          <img src="/img/events/festival.webp" alt="Visitors enjoying a colorful outdoor festival" />
          <div>
            <p className="experience-eyebrow">Made for the moments that matter</p>
            <h2>Find something worth showing up for.</h2>
            <p>From intimate theatre productions and late-night jazz to festivals, races and celebrations, Ticketing makes it easier to discover events and reserve your place.</p>
            <p>Our platform also helps independent organizers manage ticket sales, guest lists and admissions, so they can focus on bringing people together.</p>
            <Link to="/events" className="btn btn-primary">Explore events <ExperienceIcon name="arrow" /></Link>
          </div>
        </section>
        <section className="info-values">
          {[
            ["search", "Discover experiences", "Browse events by category, date and venue."],
            ["ticket", "Book with clarity", "See ticket options, prices and quantities before checking out."],
            ["phone", "Easy event entry", "Use your individual QR ticket when you arrive."],
          ].map(([icon, title, description]) => (
            <article className="info-value-card" key={title}>
              <span className="experience-benefit-icon"><ExperienceIcon name={icon} /></span>
              <h3>{title}</h3><p>{description}</p>
            </article>
          ))}
        </section>
        <HelpBanner />
      </div>
    </>
  );
}

export function FaqPage() {
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const query = search.trim().toLowerCase();
  const groups = FAQS.map((group) => ({
    ...group,
    items: group.items.filter((item) => item.question.toLowerCase().includes(query) || group.title.toLowerCase().includes(query) || (typeof item.answer === "string" && item.answer.toLowerCase().includes(query))),
  })).filter((group) => group.items.length && (!category || category === group.title));

  return (
    <>
      <InfoPageHeader eyebrow="Help centre" title="Frequently asked questions" description="Find answers to common questions about tickets, bookings and hosting events." />
      <div className="container info-section faq-layout">
        <div className="faq-search">
          <ExperienceIcon name="search" />
          <input type="search" aria-label="Search questions" placeholder="Search frequently asked questions" value={search} onChange={(event) => setSearch(event.target.value)} />
        </div>
        <div className="faq-filters" aria-label="Question categories">
          {["", ...FAQS.map((group) => group.title)].map((name) => (
            <button type="button" key={name} className={`btn btn-sm ${category === name ? "btn-primary" : "btn-secondary"}`} aria-pressed={category === name} onClick={() => setCategory(name)}>{name || "All questions"}</button>
          ))}
        </div>
        {groups.length ? groups.map((group) => (
          <section className="faq-group" key={group.title}>
            <h2>{group.title}</h2>
            {group.items.map((item) => (
              <details key={item.question} className="faq-item">
                <summary>{item.question}<span aria-hidden="true" className="faq-plus" /></summary>
                <div className="faq-answer">{item.answer}</div>
              </details>
            ))}
          </section>
        )) : <p className="empty">No matching questions. <button type="button" className="btn btn-sm" onClick={() => { setSearch(""); setCategory(""); }}>Clear filters</button> or <Link to="/contact">contact us</Link> for help.</p>}
        <HelpBanner />
      </div>
    </>
  );
}

const TOPICS = ["Tickets", "Payments & refunds", "Hosting events", "Privacy & data", "Other"];

function emailLink(value) {
  return validEmail(value)
    ? `mailto:${encodeURIComponent(value).replace("%40", "@")}`
    : null;
}

export function ContactPage() {
  const [params] = useSearchParams();
  const lookup = new URLSearchParams();
  for (const key of ["eventId", "organizer", "event"]) {
    if (params.get(key)) lookup.set(key, params.get(key));
  }
  return <ContactDetails key={params.toString()} lookup={lookup.toString()} initialTopic={params.get("topic")} />;
}

function ContactDetails({ lookup, initialTopic }) {
  const { config } = useData();
  const [contact, setContact] = useState(null);
  const [error, setError] = useState(null);
  const scoped = Boolean(lookup);
  useEffect(() => {
    if (!lookup) return;
    let active = true;
    api.getContactRecipient(lookup).then((recipient) => {
      if (active) setContact(recipient);
    }).catch((failure) => {
      if (active) setError(failure.message);
    });
    return () => { active = false; };
  }, [lookup]);

  const recipient = scoped ? contact : { name: "Ticketing support", email: config.supportEmail || siteConfig.supportEmail };
  const event = contact?.event;
  const backToEvent = event?.status === "published" ? eventPath(event) : "/events";
  const backLabel = event?.status === "published" ? "Back to event" : "Browse events";

  return (
    <>
      <InfoPageHeader
        eyebrow="Contact"
        title={scoped ? "Contact the organizer" : "Contact us"}
        description={scoped ? event?.title || contact?.name : "Questions about using Ticketing or hosting an event? Contact our support team."}
      />
      {scoped && !recipient ? (
        <div className="container info-section">
          {error ? <><Notice kind="error">{error}</Notice><p><Link to="/events">Browse events</Link></p></> : <Loader label="Loading organizer contact" />}
        </div>
      ) : (
        <div className="container info-section contact-layout">
          <aside className="contact-sidebar">
            <img className="contact-photo" src="/img/events/contact.webp" alt="A welcoming box office coordinator" />
            {scoped ? (
              <>
                <div className="contact-method">
                  <span className="experience-benefit-icon"><ExperienceIcon name="ticket" /></span>
                  <div>
                    <h3>{event?.title || contact.name}</h3>
                    {event?.date && <p><time dateTime={event.date}>{dateTime(event.date)}</time></p>}
                    {event?.venue && <p>{event.venue}</p>}
                    <Link to={backToEvent}>{backLabel}</Link>
                  </div>
                </div>
                <EventContactLinks contact={contact} />
              </>
            ) : (
              <>
                <div className="contact-method">
                  <span className="experience-benefit-icon"><ExperienceIcon name="ticket" /></span>
                  <div><h3>Event and booking enquiries</h3><p>Open your event to contact its organizer about tickets, refunds, venue details or accessibility.</p><Link to="/events">Find your event</Link></div>
                </div>
                <div className="contact-method">
                  <span className="experience-benefit-icon"><ExperienceIcon name="phone" /></span>
                  <div><h3>Platform support</h3><p>{siteConfig.supportPhone}</p><Link to="/faq">Browse the help centre</Link></div>
                </div>
                <div className="contact-method">
                  <span className="experience-benefit-icon"><ExperienceIcon name="pin" /></span>
                  <div><h3>{siteConfig.operatorName}</h3><p>{siteConfig.supportAddress}</p>{siteConfig.demoDetails && <span className="badge badge-muted">Demo contact details</span>}</div>
                </div>
              </>
            )}
          </aside>
          <ContactForm recipient={recipient} lookup={lookup} initialTopic={initialTopic} showRecipientEmail={!scoped} />
        </div>
      )}
    </>
  );
}

function EventContactLinks({ contact }) {
  const mailTo = emailLink(contact.email);
  const number = contact.phone?.replace(/[^+\d]/g, "");
  return (
    <section className="contact-method">
      <span className="experience-benefit-icon"><ExperienceIcon name="phone" /></span>
      <div>
        <h3>{contact.event ? "Event contact" : "Organizer contact"}</h3>
        <dl className="contact-method-links">
          <div><dt>Email</dt><dd>{mailTo ? <a href={mailTo}>{contact.email}</a> : "Not listed"}</dd></div>
          {contact.event && <div><dt>Phone</dt><dd>{number ? <a href={`tel:${number}`}>{contact.phone}</a> : "Not listed"}</dd></div>}
        </dl>
      </div>
    </section>
  );
}

function ContactForm({ recipient, lookup, initialTopic, showRecipientEmail }) {
  const [topic, setTopic] = useState(TOPICS.includes(initialTopic) ? initialTopic : "Tickets");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const verification = useTurnstile();
  const mailTo = emailLink(recipient.email);

  async function sendMessage(submission) {
    submission.preventDefault();
    if (!mailTo || busy || !verification.ready) return;
    setError(null);
    setSubmitted(false);
    setBusy(true);
    try {
      await api.sendContact({
        ...Object.fromEntries(new URLSearchParams(lookup)),
        name, email, topic, message, turnstileToken: verification.token,
      });
      setMessage("");
      setSubmitted(true);
    } catch (failure) {
      setError(failure.message);
    } finally {
      verification.reset();
      setBusy(false);
    }
  }

  return (
    <form className="card contact-form" onSubmit={sendMessage}>
      <h2>Get in touch</h2>
      <div className="contact-recipient contact-recipient-fixed">
        <span>Contact recipient</span>
        <strong>{recipient.name}</strong>
        {showRecipientEmail && mailTo && <a href={mailTo}>{recipient.email}</a>}
      </div>
      {mailTo ? (
        <div className="form-grid">
          <div className="form-2col">
            <Field label="Full name" htmlFor="contact-name"><input id="contact-name" required autoComplete="name" value={name} maxLength={120} onChange={(event) => setName(event.target.value)} placeholder="Your full name" /></Field>
            <Field label="Email address" htmlFor="contact-email"><input id="contact-email" type="email" required autoComplete="email" value={email} maxLength={254} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" /></Field>
          </div>
          <Field label="Topic" htmlFor="contact-topic"><select id="contact-topic" required value={topic} onChange={(event) => setTopic(event.target.value)}>{TOPICS.map((item) => <option key={item}>{item}</option>)}</select></Field>
          <Field label="Your message" htmlFor="contact-message"><textarea id="contact-message" required maxLength={2000} rows={6} value={message} onChange={(event) => setMessage(event.target.value)} placeholder="Tell us how we can help..." /></Field>
          <Turnstile {...verification.widgetProps} />
          {error && <Notice kind="error">{error}</Notice>}
          <p className="form-note">Keep payment card details, QR codes, and admission tokens out of your message. Read our <Link to="/privacy-policy">Privacy Policy</Link>.</p>
          <button className="btn btn-primary btn-block" disabled={busy || !verification.ready}>{busy ? "Submitting…" : "Send message"} <ExperienceIcon name="arrow" /></button>
          {submitted && <p className="contact-recipient" role="status">Your message was submitted.</p>}
        </div>
      ) : <Notice kind="info">There’s no email address listed for this recipient.</Notice>}
    </form>
  );
}
