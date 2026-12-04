import { sendEmail } from "../email";
import { getSettings } from "../settings";
import { SITE, SITE_HOST } from "../site";
import { emailSummaryData, previousMonth } from "./data";
import { renderEmailSummary } from "./render";
import { EMAIL_SUMMARY_ADDRESS } from "./subscription";
import type { EmailSummaryData } from "./types";

// Each send is a few subrequests; this keeps one cron run well inside the Workers limit. A larger list finishes the next day.
export const EMAIL_SUMMARY_BATCH = 300;
/** Left for sign-in links and moderation emails on the day a summary email goes out. */
export const EMAIL_SUMMARY_RESERVE = { day: 200, days30: 500 };


export const unsubscribeUrl = (token: string) => `${SITE}/email-summaries/unsubscribe/${token}/`;

/** From the daily cron: builds last month's summary email once, then sends to whoever is still waiting. */
export async function runEmailSummary(env: Env, now: Date) {
  if ((await getSettings(env.DB)).email_summary_enabled !== "1") return;
  await buildEmailSummary(env.DB, previousMonth(now));
  await sendWaiting(env);
}

/** Stores the month's content and fixes its recipients. False when it exists already or the month had nothing new. */
export async function buildEmailSummary(db: D1Database, month: string) {
  if (await db.prepare("SELECT 1 FROM email_summaries WHERE month = ?").bind(month).first()) return false;
  const data = await emailSummaryData(db, month);
  if (!data.news.length && !data.spectra) return false;
  const [made] = await db.batch([
    db.prepare("INSERT INTO email_summaries (month, data_json) VALUES (?, ?) ON CONFLICT DO NOTHING").bind(month, JSON.stringify(data)),
    db.prepare(`INSERT OR IGNORE INTO email_summary_sends (month, user_id) SELECT ?, u.id FROM users u WHERE u.email_summary = 1 AND EXISTS (${EMAIL_SUMMARY_ADDRESS})`).bind(month),
  ]);
  return made.meta.changes > 0;
}

/** Sends waiting summary emails until the batch or the capped share of the day's emails runs out. */
export async function sendWaiting(env: Env) {
  const db = env.DB;
  const { results } = await db.prepare(
    `SELECT ds.month, ds.user_id, u.email_summary, u.email_summary_token AS token, (${EMAIL_SUMMARY_ADDRESS}) AS email
     FROM email_summary_sends ds JOIN users u ON u.id = ds.user_id WHERE ds.sent_at IS NULL ORDER BY ds.month, ds.user_id LIMIT ?`,
  ).bind(EMAIL_SUMMARY_BATCH).all<{ month: string; user_id: number; email_summary: number; token: string | null; email: string | null }>();
  const content = new Map<string, EmailSummaryData>();
  let sent = 0;
  for (const r of results) {
    const done = db.prepare("UPDATE email_summary_sends SET sent_at = datetime('now') WHERE month = ? AND user_id = ?").bind(r.month, r.user_id);
    if (!r.email_summary || !r.email || !r.token) {
      await db.prepare("DELETE FROM email_summary_sends WHERE month = ? AND user_id = ?").bind(r.month, r.user_id).run();
      continue;
    }
    if (!content.has(r.month)) content.set(r.month, JSON.parse((await db.prepare("SELECT data_json FROM email_summaries WHERE month = ?").bind(r.month).first<string>("data_json"))!));
    try {
      if (!(await sendEmailSummary(env, content.get(r.month)!, r.email, r.token))) break;
    } catch (e) {
      // A suppressed or rejected address fails the same way every time, so it counts as done rather than blocking the rest.
      console.error(`[email-summaries] ${r.month} to user ${r.user_id} failed: ${e}`);
    }
    await done.run();
    sent++;
  }
  if (results.length) console.log(`[email-summaries] sent ${sent} of ${results.length} waiting`);
  return sent;
}

/** One summary email; false when the reserve stopped it. */
export function sendEmailSummary(env: Env, data: EmailSummaryData, email: string, token: string, subjectPrefix = "") {
  const url = unsubscribeUrl(token);
  const m = renderEmailSummary(data, { email, unsubscribeUrl: url });
  return sendEmail(env, {
    to: email,
    subject: subjectPrefix + m.subject,
    text: m.text,
    html: m.html,
    footer: null,
    reserve: EMAIL_SUMMARY_RESERVE,
    headers: {
      "List-Unsubscribe": `<${url}>`,
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
      "List-Id": `EELSdb summary emails <email-summaries.${SITE_HOST}>`,
    },
  });
}
