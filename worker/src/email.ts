import { SITE, SITE_HOST } from "./site";

export type Email = {
  to: string;
  subject: string;
  text: string;
  html?: string;
  headers?: Record<string, string>;
  replyTo?: string;
  /** null sends `text` as it is, for emails that carry their own footer. */
  footer?: string | null;
  /** Emails a day and in 30 days that this send must leave for others, so bulk mail cannot use up the caps. */
  reserve?: { day: number; days30: number };
};

/**
 * Sends an email, with a standard footer under the text unless `footer` is null. EMAIL_PROVIDER "log" (default) writes it to the Worker log
 * and keeps it in `sent` for tests; "cloudflare" sends through the EMAIL binding from EMAIL_FROM.
 */
export const sent: Email[] = [];

export const FOOTER = `You received this email because this address was used on ${SITE_HOST}. If that was not you, you can ignore it.`;

// Workers Paid includes 3,000 emails a month; each 1,000 after that costs $0.35. The daily cap stops bots from
// using up the month in one day but lets bursts through, such as the cut-over email to the ~400 kept accounts.
export const EMAILS_PER_DAY = 1000;
export const EMAILS_PER_30_DAYS = 3000;

/** Where an account's mail goes, as a subquery over `users u`: a confirmed address that is not marked undeliverable, the primary one first. */
export const MAIL_ADDRESS = "SELECT e.email FROM user_emails e WHERE e.user_id = u.id AND e.verified = 1 AND e.undeliverable_at IS NULL ORDER BY e.is_primary DESC, e.id LIMIT 1";

/** True when emails only go to the Worker log, as in local development and on test copies. */
export const emailIsLogOnly = (env: Env) => (env.EMAIL_PROVIDER || "log") === "log";

/** False, and nothing sent, when a cap is reached; callers carry on either way. */
export async function sendEmail(env: Env, { footer = FOOTER, reserve = { day: 0, days30: 0 }, ...email }: Email) {
  const message = { ...email, text: footer === null ? email.text : `${email.text}\n\n-- \nEELS Data Base, ${SITE}\n${footer}` };
  const provider = env.EMAIL_PROVIDER || "log";
  if (provider === "cloudflare") {
    if (!env.EMAIL_FROM) throw new Error("EMAIL_FROM is not set");
    // One statement, so parallel requests cannot all pass the count.
    const { meta } = await env.DB.prepare(
      `INSERT INTO rate_events (kind, key) SELECT 'email_sent', 'all'
       WHERE (SELECT COUNT(*) FROM rate_events WHERE kind = 'email_sent' AND key = 'all' AND at > datetime('now', '-1 day')) < ?
         AND (SELECT COUNT(*) FROM rate_events WHERE kind = 'email_sent' AND key = 'all' AND at > datetime('now', '-30 days')) < ?`,
    ).bind(EMAILS_PER_DAY - reserve.day, EMAILS_PER_30_DAYS - reserve.days30).run();
    if (!meta.changes) {
      console.error(`[email] cap of ${EMAILS_PER_DAY} a day or ${EMAILS_PER_30_DAYS} in 30 days reached, not sent: ${JSON.stringify(message.subject)}`);
      return false;
    }
    try {
      await env.EMAIL.send({
        from: { email: env.EMAIL_FROM, name: "EELSdb" },
        to: message.to,
        subject: message.subject,
        text: message.text,
        ...(message.html && { html: message.html }),
        ...(message.headers && { headers: message.headers }),
        ...(message.replyTo && { replyTo: message.replyTo }),
      });
    } catch (e) {
      // The error does not say whether the block is for a day or for good, so it is only counted (ADR 0022).
      if (String(e).includes("E_RECIPIENT_SUPPRESSED")) await countFailure(env.DB, message.to);
      throw e;
    }
    await env.DB.prepare(
      "UPDATE user_emails SET failures = 0, first_failed_at = NULL, undeliverable_at = NULL WHERE email = ? COLLATE NOCASE AND (failures > 0 OR undeliverable_at IS NOT NULL)",
    ).bind(message.to).run();
    return true;
  }
  if (provider !== "log") throw new Error(`Email provider '${provider}' is not implemented`);
  sent.push(message);
  console.log(`[email] to=${message.to} subject=${JSON.stringify(message.subject)}\n${message.text}`);
  return true;
}

// The third refusal or later marks the address once the refusals span 30 days.
const countFailure = (db: D1Database, to: string) =>
  db.prepare(
    `UPDATE user_emails SET failures = failures + 1, first_failed_at = COALESCE(first_failed_at, datetime('now')),
       undeliverable_at = CASE WHEN undeliverable_at IS NULL AND failures + 1 >= 3 AND first_failed_at <= datetime('now', '-30 days') THEN datetime('now') ELSE undeliverable_at END
     WHERE email = ? COLLATE NOCASE`,
  ).bind(to).run();

/** The part of an Email Sending event (`cf.email.sending.message.*`) that the Worker reads. */
export type EmailEvent = { type: string; payload: { recipient: string; bounce?: { type?: string; classification?: string } } };

/** Marks the address of a hard bounce or a spam complaint undeliverable; a complaint also turns summary emails off. Safe to run twice. */
export async function handleEmailEvent(db: D1Database, event: EmailEvent) {
  const to = event.payload?.recipient;
  const complained = event.type === "cf.email.sending.message.complained";
  // A soft bounce is one whose retries ran out; Cloudflare blocks the address for a day and the refusals are counted.
  const hard = event.type === "cf.email.sending.message.bounced" && event.payload.bounce?.type === "hard" && event.payload.bounce.classification === "permanent_failure";
  if (!to || !(complained || hard)) return;
  await db.batch([
    db.prepare("UPDATE user_emails SET undeliverable_at = COALESCE(undeliverable_at, datetime('now')) WHERE email = ? COLLATE NOCASE").bind(to),
    ...(complained ? [db.prepare("UPDATE users SET email_summary = 0 WHERE id IN (SELECT user_id FROM user_emails WHERE email = ? COLLATE NOCASE)").bind(to)] : []),
  ]);
}
