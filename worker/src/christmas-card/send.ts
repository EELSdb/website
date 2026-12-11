import { MAIL_ADDRESS, sendEmail } from "../email";
import { EMAIL_SUMMARY_BATCH, EMAIL_SUMMARY_RESERVE } from "../email-summaries/send";
import { getSettings } from "../settings";
import { SITE, SITE_HOST } from "../site";
import { RECIPIENTS_SQL, christmasCardData, christmasCardMe, type ChristmasCardData, type ChristmasCardMe } from "./data";
import { renderChristmasCard } from "./render";

export const SEND_DAY = 10;

export const christmasUnsubscribeUrl = (token: string) => `${SITE}/christmas-card/unsubscribe/${token}/`;

/** From the daily cron: builds the year's card on 10 December, then sends to whoever is still waiting until December ends. */
export async function runChristmasCard(env: Env, now: Date) {
  if (now.getUTCMonth() !== 11 || (await getSettings(env.DB)).christmas_card_enabled !== "1") return;
  // Only on the day itself, so a deploy or a switch turned on later in December does not send a late card.
  if (now.getUTCDate() === SEND_DAY) await buildChristmasCard(env.DB, now.getUTCFullYear(), now.toISOString().slice(0, 10));
  await sendWaitingCards(env, now.getUTCFullYear());
}

/** Stores the year's numbers and each recipient's own; false when the year is built already. */
export async function buildChristmasCard(db: D1Database, year: number, until: string) {
  if (await db.prepare("SELECT 1 FROM christmas_cards WHERE year = ?").bind(year).first()) return false;
  const data = await christmasCardData(db, year, until);
  const { results } = await db.prepare(RECIPIENTS_SQL).all<{ id: number }>();
  const me = await christmasCardMe(db, year, until, results.map((r) => r.id), !!data.usage);
  const [made] = await db.batch([
    db.prepare("INSERT INTO christmas_cards (year, data_json) VALUES (?, ?) ON CONFLICT DO NOTHING").bind(year, JSON.stringify(data)),
    db.prepare("INSERT OR IGNORE INTO christmas_card_sends (year, user_id, data_json) SELECT ?, value ->> 0, value ->> 1 FROM json_each(?)")
      .bind(year, JSON.stringify([...me].map(([id, m]) => [id, JSON.stringify(m)]))),
    db.prepare("UPDATE users SET christmas_card_token = lower(hex(randomblob(16))) WHERE christmas_card_token IS NULL AND id IN (SELECT user_id FROM christmas_card_sends WHERE year = ?)").bind(year),
  ]);
  return made.meta.changes > 0;
}

/** Sends waiting cards of the year until the batch or the capped share of the day's emails runs out. */
export async function sendWaitingCards(env: Env, year: number) {
  const db = env.DB;
  const { results } = await db.prepare(
    `SELECT cs.user_id, cs.data_json, u.christmas_card, u.christmas_card_token AS token, (${MAIL_ADDRESS}) AS email
     FROM christmas_card_sends cs JOIN users u ON u.id = cs.user_id WHERE cs.year = ? AND cs.sent_at IS NULL ORDER BY cs.user_id LIMIT ?`,
  ).bind(year, EMAIL_SUMMARY_BATCH).all<{ user_id: number; data_json: string; christmas_card: number; token: string | null; email: string | null }>();
  if (!results.length) return 0;
  const data: ChristmasCardData = JSON.parse((await db.prepare("SELECT data_json FROM christmas_cards WHERE year = ?").bind(year).first<string>("data_json"))!);
  let sent = 0;
  for (const r of results) {
    if (!r.christmas_card || !r.email || !r.token) {
      await db.prepare("DELETE FROM christmas_card_sends WHERE year = ? AND user_id = ?").bind(year, r.user_id).run();
      continue;
    }
    try {
      if (!(await sendChristmasCard(env, data, JSON.parse(r.data_json), r.email, r.token))) break;
    } catch (e) {
      // A suppressed or rejected address fails the same way every time, so it counts as done rather than blocking the rest.
      console.error(`[christmas-card] ${year} to user ${r.user_id} failed: ${e}`);
    }
    await db.prepare("UPDATE christmas_card_sends SET sent_at = datetime('now') WHERE year = ? AND user_id = ?").bind(year, r.user_id).run();
    sent++;
  }
  console.log(`[christmas-card] sent ${sent} of ${results.length} waiting`);
  return sent;
}

/** One card; false when the reserve stopped it. */
export function sendChristmasCard(env: Env, data: ChristmasCardData, me: ChristmasCardMe, email: string, token: string, subjectPrefix = "") {
  const url = christmasUnsubscribeUrl(token);
  const m = renderChristmasCard(data, me, { email, unsubscribeUrl: url });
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
      "List-Id": `EELSdb Christmas card <christmas-card.${SITE_HOST}>`,
    },
  });
}

/** The year's card for one account: the stored one when the year is built, otherwise as it would be built today. */
export async function cardFor(db: D1Database, userId: number, now = new Date()) {
  const year = now.getUTCFullYear();
  const [stored, mine] = await Promise.all([
    db.prepare("SELECT data_json FROM christmas_cards WHERE year = ?").bind(year).first<string>("data_json"),
    db.prepare("SELECT data_json FROM christmas_card_sends WHERE year = ? AND user_id = ?").bind(year, userId).first<string>("data_json"),
  ]);
  const data: ChristmasCardData = stored ? JSON.parse(stored) : await christmasCardData(db, year, now.toISOString().slice(0, 10));
  const me: ChristmasCardMe = mine ? JSON.parse(mine) : (await christmasCardMe(db, year, data.until, [userId], !!data.usage)).get(userId)!;
  return { data, me };
}
