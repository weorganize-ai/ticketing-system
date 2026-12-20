import { publicLink } from "./delivery.js";

const escape = (value) => String(value ?? "").replace(/[&<>"']/g, (character) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
})[character]);
const multiline = (value) => escape(value).replace(/\r\n|\r|\n/g, "<br>");

const colors = {
  green: { ink: "#225140", tint: "#e7f0e8", accent: "#478460" },
  gold: { ink: "#6a410d", tint: "#f7edd8", accent: "#cc9145" },
  blue: { ink: "#254c68", tint: "#eaf2f7", accent: "#5f8fae" },
  red: { ink: "#823535", tint: "#f8e9e6", accent: "#b65f58" },
};

const paragraph = (value) => `<p style="margin:0 0 14px;color:#3d5048;font-size:15px;line-height:1.65">${multiline(value)}</p>`;
const heading = (value) => `<h2 style="margin:0 0 10px;color:#193128;font-size:17px;line-height:1.35">${escape(value)}</h2>`;
const linkStyle = "color:#215346;text-decoration:underline;font-weight:bold;overflow-wrap:anywhere;word-break:break-word";

function button({ label, url }) {
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0">
    <tr><td bgcolor="#215346" style="border-radius:8px;mso-padding-alt:11px 18px">
      <a href="${escape(url)}" style="display:inline-block;padding:11px 18px;border-radius:8px;color:#ffffff;font-size:14px;line-height:20px;font-weight:bold;text-decoration:none;mso-padding-alt:0">${escape(label)}</a>
    </td></tr>
  </table>`;
}

function factsTable(title, rows) {
  if (!rows.length) return "";
  return `<div style="margin:22px 0">
    ${heading(title)}
    <table aria-label="${escape(title)}" width="100%" cellpadding="0" cellspacing="0" border="0" style="table-layout:fixed;border:1px solid #dce6dd;border-radius:10px;background:#f4f7f3">
      ${rows.map(([label, value], index) => {
        const border = index < rows.length - 1 ? "border-bottom:1px solid #dce6dd;" : "";
        return `<tr>
          <th scope="row" align="left" valign="top" width="34%" style="${border}padding:10px 12px;color:#54665d;font-size:13px;line-height:1.45;font-weight:normal;overflow-wrap:anywhere;word-break:break-word">${escape(label)}</th>
          <td valign="top" style="${border}padding:10px 12px;color:#182f26;font-size:14px;line-height:1.45;font-weight:bold;overflow-wrap:anywhere;word-break:break-word">${multiline(value)}</td>
        </tr>`;
      }).join("")}
    </table>
  </div>`;
}

function ticketList(tickets) {
  if (!tickets.length) return "";
  return `<div style="margin:22px 0">
    ${heading(tickets.length === 1 ? "Your ticket" : "Your tickets")}
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="table-layout:fixed">
      ${tickets.map(({ name, reference, url }) => `<tr><td style="padding-bottom:9px">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="table-layout:fixed;border:1px solid #dce6dd;border-radius:10px">
          <tr><td class="ticket-pad" style="padding:14px 15px;overflow-wrap:anywhere;word-break:break-word">
            <p style="margin:0 0 3px;color:#193128;font-weight:bold;font-size:15px;line-height:1.4">${escape(name)}</p>
            <p style="margin:0;color:#54665d;font-size:13px;line-height:1.45">Ticket ID ${escape(reference)}</p>
          </td>${url ? `<td align="right" valign="middle" width="138" class="ticket-pad" style="padding:12px 15px 12px 0">${button({ label: "Open ticket", url })}</td>` : ""}</tr>
        </table>
      </td></tr>`).join("")}
    </table>
  </div>`;
}

export function renderEmail(category, to, {
  subject, preview, status, tone = "green", paragraphs = [], detailsTitle = "Details",
  details = [], tickets = [], action, secondaryAction, message, note, helpPath = "/contact",
}, replyTo) {
  const { ink, tint, accent } = colors[tone];
  const rows = details.filter(([, value]) => value != null && String(value).trim() !== "");
  const helpUrl = publicLink(helpPath);
  const privacyUrl = publicLink("/privacy-policy");
  subject = subject.replace(/\s+/g, " ").trim();

  const text = [
    subject,
    ...paragraphs,
    ...(rows.length ? [`${detailsTitle}\n${rows.map(([label, value]) => `${label}: ${value}`).join("\n")}`] : []),
    ...(tickets.length && action ? [`${action.label}: ${action.url}`] : []),
    ...tickets.map(({ name, reference, url }) => `${name} · Ticket ID ${reference}${url ? `\nOpen ticket: ${url}` : ""}`),
    ...(message ? [`Message\n${message}`] : []),
    ...[tickets.length ? null : action, secondaryAction].filter(Boolean).map(({ label, url }) => `${label}: ${url}`),
    ...(note ? [note] : []),
    `Ticketing\nGet help: ${helpUrl}\nPrivacy Policy: ${privacyUrl}`,
  ].join("\n\n");

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="color-scheme" content="light">
  <title>${escape(subject)}</title>
  <style>@media screen and (max-width:480px){.email-pad{padding-left:17px!important;padding-right:17px!important}.email-heading{font-size:23px!important}.ticket-pad{padding:12px!important}}</style>
</head>
<body style="margin:0;padding:0;background:#f4f5f0">
  <div aria-hidden="true" style="display:none;max-height:0;max-width:0;opacity:0;overflow:hidden;mso-hide:all">${escape(preview)}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#f4f5f0" style="background:#f4f5f0">
    <tr><td align="center" style="padding:26px 12px">
      <!--[if mso]><table role="presentation" width="620" cellpadding="0" cellspacing="0" border="0"><tr><td><![endif]-->
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:620px;background:#ffffff;border:1px solid #dce6dd;border-radius:14px;overflow:hidden;font-family:Arial,Helvetica,sans-serif;table-layout:fixed">
        <tr><td class="email-pad" bgcolor="#183d31" style="padding:17px 26px;background:#183d31;color:#ffffff;font-size:22px;line-height:1.35;font-weight:bold">
          Ticketing<span style="color:#e6b879">.</span>
        </td></tr>
        <tr><td bgcolor="${accent}" height="4" style="height:4px;font-size:0;line-height:0">&nbsp;</td></tr>
        <tr><td class="email-pad" style="padding:24px 26px;overflow-wrap:anywhere;word-break:break-word">
          <p style="margin:0 0 11px"><span style="display:inline-block;padding:4px 9px;border-radius:6px;background:${tint};color:${ink};font-size:12px;line-height:1.4;font-weight:bold">${escape(status)}</span></p>
          <h1 class="email-heading" style="margin:0 0 14px;color:#193128;font-size:27px;line-height:1.25;overflow-wrap:anywhere;word-break:break-word">${escape(subject)}</h1>
          ${paragraphs.map(paragraph).join("")}
          ${factsTable(detailsTitle, rows)}
          ${tickets.length && action ? `<div style="margin:18px 0 12px">${button(action)}</div>` : ""}
          ${ticketList(tickets)}
          ${message ? `<div style="margin:20px 0">${heading("Message")}<p style="margin:0;padding:14px 15px;background:#f4f7f3;border:1px solid #dce6dd;border-radius:10px;color:#3d5048;font-size:15px;line-height:1.65">${multiline(message)}</p></div>` : ""}
          ${action && !tickets.length ? `<div style="margin:18px 0 12px">${button(action)}</div>` : ""}
          ${secondaryAction ? `<p style="margin:0 0 12px;font-size:14px;line-height:1.5"><a href="${escape(secondaryAction.url)}" style="${linkStyle}">${escape(secondaryAction.label)}</a></p>` : ""}
          ${note ? `<p style="margin:16px 0 0;color:#54665d;font-size:13px;line-height:1.55">${multiline(note)}</p>` : ""}
        </td></tr>
        <tr><td class="email-pad" bgcolor="#edf2eb" style="padding:14px 26px;color:#54665d;font-size:12px;line-height:1.6">
          <strong style="color:#193128">Ticketing</strong>
          &nbsp;&middot;&nbsp; <a href="${escape(helpUrl)}" style="${linkStyle}">Get help</a>
          &nbsp;&middot;&nbsp; <a href="${escape(privacyUrl)}" style="${linkStyle}">Privacy Policy</a>
        </td></tr>
      </table>
      <!--[if mso]></td></tr></table><![endif]-->
    </td></tr>
  </table>
</body>
</html>`;

  return { category, to, subject, text, html, replyTo };
}
