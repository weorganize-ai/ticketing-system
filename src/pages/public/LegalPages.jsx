import { Link, NavLink } from "react-router-dom";
import { useEffect, useState } from "react";
import InfoPageHeader from "../../components/InfoPageHeader.jsx";
import ExperienceIcon from "../../components/ExperienceIcon.jsx";
import { siteConfig } from "../../lib/siteConfig.js";

function LegalPage({ title, description, sections }) {
  const [activeId, setActiveId] = useState(sections[0]?.id);

  useEffect(() => {
    const elements = sections.map(({ id }) => document.getElementById(id)).filter(Boolean);
    if (!elements.length) return;

    function updateActiveSection() {
      const headerBottom = document.querySelector(".public-site .site-header")?.getBoundingClientRect().bottom || 0;
      const mobileNav = document.querySelector(".legal-mobile-nav");
      const navigationBottom = mobileNav?.getBoundingClientRect().bottom || 0;
      const readingLine = Math.max(headerBottom, navigationBottom) + 56;
      let current = elements[0];
      for (const element of elements) {
        if (element.getBoundingClientRect().top > readingLine) break;
        current = element;
      }
      if (window.scrollY > 0 && window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2) {
        current = elements[elements.length - 1];
      }
      setActiveId(current.id);
    }

    const hash = window.location.hash.slice(1);
    const target = elements.find((element) => element.id === hash);
    const frame = requestAnimationFrame(() => {
      if (target) target.scrollIntoView();
      updateActiveSection();
    });
    window.addEventListener("scroll", updateActiveSection, { passive: true });
    window.addEventListener("resize", updateActiveSection);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", updateActiveSection);
      window.removeEventListener("resize", updateActiveSection);
    };
  }, [sections]);

  return (
    <>
      <InfoPageHeader eyebrow="Policies" title={title} description={description} />
      <div className="container info-section legal-layout">
        <label className="legal-mobile-nav">
          <span>On this page</span>
          <select aria-label="On this page" value={activeId || ""} onChange={(event) => { window.location.hash = event.target.value; }}>
            {sections.map(({ id, title: sectionTitle }) => <option value={id} key={id}>{sectionTitle}</option>)}
          </select>
        </label>
        <aside className="legal-sidebar">
          <nav aria-label="On this page">
            <h2>On this page</h2>
            {sections.map(({ id, title: sectionTitle }) => (
              <a key={id} href={`#${id}`} className={activeId === id ? "legal-section-active" : ""} aria-current={activeId === id ? "location" : undefined}>{sectionTitle}</a>
            ))}
          </nav>
          <div className="legal-sidebar-links">
            <h2>Related policies</h2>
            <NavLink to="/privacy-policy">Privacy Policy</NavLink>
            <NavLink to="/terms-and-conditions">Terms & Conditions</NavLink>
            <NavLink to="/refund-policy">Booking & cancellation</NavLink>
          </div>
        </aside>
        <article className="legal-document">
          <p className="legal-updated">Last updated 20 December 2026</p>
          {sections.map(({ id, title: sectionTitle, content }) => (
            <section key={id} id={id} className="legal-section">
              <h2>{sectionTitle}</h2>
              {content}
            </section>
          ))}
          <div className="legal-contact">
            <span className="experience-benefit-icon"><ExperienceIcon name="phone" /></span>
            <div><h3>Questions about this policy?</h3><p><Link to="/contact?topic=Privacy%20%26%20data">Find our contact options</Link> for further assistance.</p></div>
          </div>
        </article>
      </div>
    </>
  );
}

export function PrivacyPage() {
  const sections = [
    {
      id: "overview", title: "Who we are",
      content: <p>{siteConfig.operatorName}{siteConfig.country ? `, based in ${siteConfig.country},` : ""} operates Ticketing, an online event discovery, ticket booking and event management platform. This policy explains the information handled when you use it.</p>,
    },
    {
      id: "information", title: "Information we collect",
      content: <><p>The information we handle depends on how you use Ticketing.</p><ul>
        <li><strong>Bookings.</strong> Your name, email address, attendee names for individual tickets, selected event and ticket quantities, order details, ticket identifiers and admission status.</li>
        <li><strong>Organizer registration.</strong> Organization name, contact email, contact number, public slug, website and event or organization descriptions. We use the registration contact number for organization administration.</li>
        <li><strong>Accounts.</strong> Account name, email, role and associated organization.</li>
        <li><strong>Event entry.</strong> Ticket code, guest name, check-in time and the door where a ticket was checked.</li>
        <li><strong>Technical information.</strong> Information such as IP addresses and browser signals used for request handling, rate limiting and bot detection.</li>
        <li><strong>Enquiries.</strong> If you email a recipient through the contact page, that recipient receives the information you choose to send.</li>
      </ul></>,
    },
    {
      id: "use", title: "How information is used",
      content: <ul><li>To register organizations, display events and provide account and dashboard functions.</li><li>To process bookings, generate admission tickets and support event check-in.</li><li>To help organizers administer their events and investigate booking or ticket problems.</li><li>To prevent abuse, maintain the service and handle enquiries.</li></ul>,
    },
    {
      id: "sharing", title: "Information sharing and services",
      content: <><p>Organizer and event information is used to display public event listings. Booking and guest information supports the organizer's event administration and check-in functions.</p><p>When Stripe payment processing is enabled, Stripe receives information needed to create and process checkout. Payment card details are entered on Stripe's checkout page. See the <a href="https://stripe.com/privacy" target="_blank" rel="noreferrer">Stripe Privacy Policy</a>.</p><p>When Cloudflare Turnstile is enabled, it evaluates browser and connection signals to help distinguish human visitors from automated requests. See the <a href="https://www.cloudflare.com/turnstile-privacy-policy/" target="_blank" rel="noreferrer">Turnstile Privacy Addendum</a>.</p><p>Messages submitted through the contact page are emailed to the displayed recipient. Ticketing also emails booking confirmations and account updates.</p></>,
    },
    {
      id: "storage", title: "Cookies and browser storage",
      content: <p>Ticketing uses cookies and tokens for sign-in sessions and protection against cross-site request forgery. You can clear these through your browser settings, which may sign you out or require you to refresh the page. Stripe and Turnstile may use their own technologies when enabled.</p>,
    },
    {
      id: "retention", title: "Data retention and security",
      content: <><p>Booking, account and event records are stored in the platform database to support ongoing event administration. Retention depends on the operator's record-keeping requirements and applicable obligations.</p><p>Ticketing uses request protections including rate limiting and CSRF checks. Account sessions determine which organizer and attendee records a signed-in user can access.</p></>,
    },
    {
      id: "choices", title: "Your choices and enquiries",
      content: <p>Depending on applicable law, you may have rights regarding access to, correction of or deletion of your personal information. For a privacy question or request, use the <Link to="/contact?topic=Privacy%20%26%20data">contact page</Link>. The operator or relevant organizer may need information to verify and respond to your request.</p>,
    },
  ];
  return <LegalPage title="Privacy Policy" description="Learn how information is handled when you browse, book or manage events." sections={sections} />;
}

export function TermsPage() {
  const sections = [
    {
      id: "service", title: "About these terms",
      content: <p>These terms describe the use of the Ticketing website operated by {siteConfig.operatorName}. Ticketing provides tools for discovering events, booking tickets, registering organizations and managing admissions. Review the event details and these terms before making a booking.</p>,
    },
    {
      id: "accounts", title: "Accounts and acceptable use",
      content: <p>Provide accurate information when making a booking or registering an organization. Use the service responsibly, respect inventory and per-order limits, and refrain from submitting fraudulent bookings, interfering with the platform or accessing another person's information without permission. Keep your account and ticket details private.</p>,
    },
    {
      id: "bookings", title: "Booking and payment",
      content: <><p>Ticket quantities and prices are displayed before you continue to checkout. Check event date, venue, ticket type and quantity carefully before completing the order. Availability may change.</p><p>Where payment processing is enabled, checkout is handled by Stripe. In demonstration mode, bookings issue sample tickets without taking a real payment. A completed booking opens a ticket confirmation page.</p></>,
    },
    {
      id: "admission", title: "Tickets and event admission",
      content: <p>Each ticket has an individual QR code for admission. Present a valid ticket at the event and follow the organizer's entry and venue rules, including any applicable age restrictions or identification requirements. Avoid sharing ticket codes publicly. A code that has already been checked in may be rejected at a subsequent scan.</p>,
    },
    {
      id: "changes", title: "Changes, cancellations and refunds",
      content: <p>Event-specific arrangements and refund eligibility depend on the organizer's policies, the booking circumstances and applicable law. For cancellations, postponements, duplicate bookings or refund questions, contact the organizer. See <Link to="/refund-policy">Booking & cancellation information</Link> for the steps to follow.</p>,
    },
    {
      id: "organizers", title: "Organizer responsibilities",
      content: <p>Organizations must provide complete and accurate listings, ticket prices, venue and schedule information, manage ticket inventory, and communicate material changes and event-specific restrictions to attendees. Organizer accounts are subject to platform review before events may be published. Organizers are responsible for the events they run and for handling attendee information appropriately.</p>,
    },
    {
      id: "privacy", title: "Privacy and third-party services",
      content: <p>Our <Link to="/privacy-policy">Privacy Policy</Link> describes the information handled by Ticketing. Third-party services, including payment processing when enabled, have their own terms and privacy notices.</p>,
    },
    {
      id: "support", title: "Support and mandatory rights",
      content: <p>If an issue arises, contact the relevant organizer or use the <Link to="/contact">contact page</Link>. These terms do not remove rights that applicable consumer or other mandatory law provides.</p>,
    },
  ];
  return <LegalPage title="Terms & Conditions" description="The terms for using Ticketing, booking tickets and organizing events." sections={sections} />;
}

export function RefundPage() {
  const sections = [
    {
      id: "before-booking", title: "Before you book",
      content: <p>Check the event date, venue, ticket restrictions and the organizer's cancellation terms before completing checkout. If you need clarification, contact the organizer listed on the event page before purchasing.</p>,
    },
    {
      id: "request", title: "Requesting a change or refund",
      content: <><p>Ticketing currently provides a booking interface without a self-service cancellation or refund feature. To ask about eligibility or available options, contact the organizer with:</p><ul><li>Your booking name and email address.</li><li>The event name and date.</li><li>Your reason for requesting a refund or change.</li></ul><p>Use the <Link to="/contact?topic=Payments%20%26%20refunds">contact page</Link> to reach the organizer. Keep full QR codes and sensitive payment information private.</p></>,
    },
    {
      id: "event-changes", title: "If the event changes",
      content: <p>If an event is cancelled, rescheduled or moved, contact the organizer to confirm the latest arrangements and any alternatives or refunds that apply. Available remedies depend on the event, the order circumstances and applicable law.</p>,
    },
    {
      id: "demo", title: "Demonstration bookings",
      content: <p>Bookings made in demo checkout mode do not take a real payment. For Stripe test-mode transactions, consult the organizer or platform operator regarding the test transaction.</p>,
    },
    {
      id: "rights", title: "Your rights",
      content: <p>These booking guidelines do not limit any refund or cancellation rights you have under applicable mandatory law.</p>,
    },
  ];
  return <LegalPage title="Booking & cancellation" description="How to get assistance with changes, cancelled events or refund enquiries." sections={sections} />;
}
