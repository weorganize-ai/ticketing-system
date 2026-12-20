import { publicLink } from "./delivery.js";
import { renderEmail } from "./layout.js";
import { doorPath } from "../../src/lib/doorAccess.js";

const eventDate = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "full", timeStyle: "short", timeZone: process.env.EVENT_TIME_ZONE || "Asia/Kolkata",
});
const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const roleName = { platform: "Platform admin", organizer: "Organizer", door: "Door staff" };
const link = (label, path) => ({ label, url: publicLink(path) });

function eventDetails(event) {
  return [
    ["Event", event.title],
    ["Date and time", event.event_date ? eventDate.format(new Date(event.event_date)) : ""],
    ["Venue", event.venue],
    ["Address", event.address],
  ];
}

export function bookingEmail(order, event, tickets) {
  return renderEmail("booking", order.buyerEmail, {
    subject: `${order.isTest ? "Test booking confirmed" : "Booking confirmed"} · ${event.title}`,
    preview: "Your booking details and QR tickets are ready.",
    status: order.isTest ? "Test payment" : "Confirmed",
    paragraphs: [`Hi ${order.buyerName}, ${order.isTest ? "your test booking is confirmed. No payment was collected." : "your booking is confirmed."}`],
    detailsTitle: "Booking details",
    details: [
      ["Order ID", order.orderId],
      ...eventDetails(event),
      ["Tickets", tickets.length],
      ["Booking access PIN", order.access.pin],
      order.isTest ? ["Simulated total", usd.format(order.totalCents / 100)] : order.payment ? ["Order total", usd.format(order.totalCents / 100)] : ["Booking type", "Demo booking"],
    ],
    tickets: tickets.map((ticket) => ({
      name: ticket.guestName,
      reference: ticket.reference,
      url: publicLink(`/tickets/${encodeURIComponent(order.orgId)}/${ticket.accessToken}`),
    })),
    action: link("View all tickets and QR codes", `/tickets/${encodeURIComponent(order.orgId)}/${order.access.token}`),
    note: "Use the same six-digit booking PIN to open all tickets or an individual ticket. Three incorrect attempts lock access for 30 minutes. Keep your ticket links and PIN private.",
  });
}

export function ticketRecoveryEmail(to, event, code) {
  return renderEmail("booking", to, {
    subject: `Your ticket recovery code · ${event.title}`,
    preview: "Enter the verification code on the event page to recover your tickets.",
    status: "Ticket recovery",
    paragraphs: ["Enter this code in the Find my tickets window to receive new ticket links and booking PINs."],
    detailsTitle: "Verification",
    details: [["Verification code", code], ["Event", event.title]],
    note: "This code expires in 10 minutes and can be used once. Keep it private.",
  });
}

export function organizationEmail(org, transition, to = org.contact_email) {
  const applicationDetails = [
    ["Organization", org.name],
    ["Contact email", org.contact_email],
    ["Contact number", org.contact_phone],
    ["Application ID", org.id],
  ];
  if (transition === "admin") {
    return renderEmail("organization", to, {
      subject: "Organizer application to review",
      preview: "A new organizer application is waiting for review.",
      status: "Review required",
      tone: "gold",
      paragraphs: [`${org.name} applied to host events on Ticketing.`],
      detailsTitle: "Application details",
      details: applicationDetails,
      action: link("Review application", `/platform/organizations/${encodeURIComponent(org.id)}`),
    });
  }

  const variants = {
    pending: {
      subject: "Organizer application received",
      preview: "We received your application and will email you after review.",
      status: "Pending review",
      tone: "gold",
      paragraphs: [`We received the application for ${org.name}. We’ll email you when it’s reviewed.`],
      action: link("Sign in", "/login"),
    },
    active: {
      subject: "Organizer application approved",
      preview: "Your organizer workspace is ready.",
      status: "Approved",
      paragraphs: [`${org.name} can now publish events and sell tickets.`],
      action: link("Open organizer workspace", "/organizer"),
    },
    inactive: {
      subject: "Organizer account status updated",
      preview: "Your organization’s status has changed.",
      status: "Inactive",
      tone: "red",
      paragraphs: [`${org.name} is currently inactive. Contact Ticketing support for help.`],
      action: link("Contact support", "/contact"),
    },
  };

  return renderEmail("organization", to, {
    ...variants[transition],
    detailsTitle: "Application details",
    details: applicationDetails,
  });
}

export function accountEmail(user, kind, token) {
  const details = [["Sign-in email", user.email], ["Organization", user.organization_name]];
  const staff = user.role === "door" && user.org_id;
  const signInPath = staff ? doorPath(user.org_id) : "/login";
  const recoveryPath = staff ? doorPath(user.org_id, "forgot-password") : "/forgot-password";
  const resetPath = staff ? doorPath(user.org_id, "reset-password") : "/reset-password";
  if (kind === "reset") {
    return renderEmail("account", user.email, {
      subject: "Reset your Ticketing password",
      preview: "Use the reset link within 30 minutes.",
      status: "Password reset",
      tone: "gold",
      paragraphs: [`Hi ${user.name}, use this link to set a new password. It expires in 30 minutes.`],
      detailsTitle: "Account details",
      details,
      action: link("Set a new password", `${resetPath}#token=${encodeURIComponent(token)}`),
      note: "If you didn’t request this, you can ignore this email.",
    });
  }
  if (kind === "changed") {
    return renderEmail("account", user.email, {
      subject: "Your Ticketing password changed",
      preview: "The password for your Ticketing account was updated.",
      status: "Security notice",
      tone: "blue",
      paragraphs: [`Hi ${user.name}, your account password was changed.`],
      detailsTitle: "Account details",
      details,
      action: link("Recover your account", recoveryPath),
      note: "Use the recovery link and contact support if you didn’t make this change.",
    });
  }
  return renderEmail("account", user.email, {
    subject: "You’ve been invited to Ticketing",
    preview: "Your Ticketing account is ready for sign-in.",
    status: "Account invitation",
    tone: "blue",
    paragraphs: [`Hi ${user.name}, your ${user.role} account is ready. Sign in using this email address and the password set for your account.`],
    detailsTitle: "Account details",
    details: [...details, ["Role", roleName[user.role]]],
    action: link(staff ? "Door staff sign-in" : "Sign in", signInPath),
    secondaryAction: link("Reset your password", recoveryPath),
  });
}

export function contactEmail({ to, name, from, topic, message, eventTitle }) {
  return renderEmail("contact", to, {
    subject: `${eventTitle || "Ticketing enquiry"} · ${topic}`,
    preview: "A message was submitted through the Ticketing contact form.",
    status: "Contact enquiry",
    tone: "blue",
    detailsTitle: "Enquiry details",
    details: [["From", name], ["Reply email", from], ["Topic", topic], ["Event", eventTitle]],
    message,
    note: "Reply to this email to respond to the sender.",
  }, from);
}

export function eventEmail(to, event, status) {
  const cancelled = status === "cancelled";
  const helpPath = `/contact?${new URLSearchParams({ eventId: event.id })}`;
  const contact = link("Contact the organizer", helpPath);
  const eventPage = !cancelled && event.slug ? link("View event", `/events/${encodeURIComponent(event.slug)}`) : null;
  return renderEmail("event", to, {
    subject: cancelled ? `Event cancelled · ${event.title}` : `Event update · ${event.title}`,
    preview: cancelled ? "Your event has been cancelled." : "Review the latest event details before travelling.",
    status: cancelled ? "Cancelled" : "Event updated",
    tone: cancelled ? "red" : "blue",
    paragraphs: [cancelled
      ? "Your event was cancelled. Contact the organizer with questions about your booking."
      : "The organizer updated the event details. Review the schedule and venue before you travel."],
    detailsTitle: "Event details",
    details: cancelled ? [["Event", event.title]] : eventDetails(event),
    action: eventPage || contact,
    secondaryAction: eventPage ? contact : undefined,
    helpPath,
  });
}
