import type { Email } from "./email.service.js";

// Names come from users, so everything placed into HTML is escaped.
const escapeHtml = (value: string) =>
  value.replace(
    /[&<>"']/g,
    (character) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]!
  );

function layout(input: {
  to: string;
  subject: string;
  heading: string;
  body: string;
  action: string;
  url: string;
  footer: string;
}): Email {
  const { heading, body, action, url, footer } = input;

  return {
    to: input.to,
    subject: input.subject.replace(/[\r\n]+/g, " "),
    text: `${heading}\n\n${body}\n\n${action}: ${url}\n\n${footer}`,
    html: `<!doctype html>
<body style="margin:0;padding:24px;background:#f7f8fa;font-family:Segoe UI,Arial,sans-serif;color:#172033">
  <div style="max-width:480px;margin:0 auto;padding:28px;background:#ffffff;border:1px solid #e8ebf1;border-radius:12px">
    <p style="margin:0 0 20px;font-weight:700;color:#2563eb">SimpliField</p>
    <h1 style="margin:0 0 12px;font-size:20px">${escapeHtml(heading)}</h1>
    <p style="margin:0 0 24px;line-height:1.5">${escapeHtml(body)}</p>
    <p style="margin:0 0 24px"><a href="${escapeHtml(url)}" style="display:inline-block;padding:11px 20px;background:#2563eb;color:#ffffff;border-radius:8px;font-weight:600;text-decoration:none">${escapeHtml(action)}</a></p>
    <p style="margin:0 0 8px;font-size:12px;color:#67728a">If the button does not work, copy this address into your browser:</p>
    <p style="margin:0 0 20px;font-size:12px;word-break:break-all">${escapeHtml(url)}</p>
    <p style="margin:0;font-size:12px;color:#67728a">${escapeHtml(footer)}</p>
  </div>
</body>`,
  };
}

export const invitationEmail = (input: {
  to: string;
  organizationName: string;
  inviterName: string;
  role: string;
  url: string;
}): Email =>
  layout({
    to: input.to,
    subject: `You are invited to join ${input.organizationName} on SimpliField`,
    heading: `Join ${input.organizationName}`,
    body: `${input.inviterName} invited you to join ${input.organizationName} as ${input.role.toLowerCase()}.`,
    action: "Accept invitation",
    url: input.url,
    footer: "This link works once and expires in 48 hours.",
  });

export const passwordResetEmail = (input: { to: string; name: string; url: string }): Email =>
  layout({
    to: input.to,
    subject: "Reset your SimpliField password",
    heading: "Reset your password",
    body: `Hello ${input.name}, use the button below to choose a new password.`,
    action: "Choose a new password",
    url: input.url,
    footer:
      "This link works once and expires in 1 hour. If you did not expect this, ignore it and your password stays the same.",
  });
