import nodemailer, { type Transporter } from "nodemailer";

/*
 * Transactional email over SMTP, which every major provider supports
 * (Amazon SES, SendGrid, Resend, Mailgun, Postmark, Gmail, Mailpit).
 * Without SMTP settings the app falls back to showing one-time links.
 */
export interface Email {
  to: string;
  subject: string;
  text: string;
  html: string;
}

type Mailer = Pick<Transporter, "sendMail">;

let override: Mailer | null = null;
let transporter: Mailer | null = null;

// Tests inject a fake mailer so nothing leaves the machine.
export function setMailer(mailer: Mailer | null): void {
  override = mailer;
}

export const isEmailConfigured = (): boolean =>
  Boolean(override || process.env.SMTP_URL || process.env.SMTP_HOST);

function createMailer(): Mailer {
  const timeouts = { connectionTimeout: 5000, greetingTimeout: 5000, socketTimeout: 10_000 };

  if (process.env.SMTP_URL) {
    return nodemailer.createTransport({ url: process.env.SMTP_URL, ...timeouts });
  }

  const port = Number(process.env.SMTP_PORT) || 587;

  return nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port,
    secure: process.env.SMTP_SECURE ? process.env.SMTP_SECURE === "true" : port === 465,
    auth: process.env.SMTP_USER
      ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD }
      : undefined,
    ...timeouts,
  });
}

// Never throws: the change that triggered the email is already committed.
export async function sendEmail(email: Email): Promise<boolean> {
  if (!isEmailConfigured()) return false;

  try {
    const mailer = override ?? (transporter ??= createMailer());

    await mailer.sendMail({
      from: process.env.EMAIL_FROM || "SimpliField <no-reply@localhost>",
      ...email,
    });

    return true;
  } catch (error) {
    // The subject only: recipients and one-time links stay out of the logs.
    console.error(
      `Email delivery failed (${email.subject}):`,
      error instanceof Error ? error.message : error
    );
    return false;
  }
}
