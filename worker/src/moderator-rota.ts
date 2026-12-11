import { GRAVATAR_EMAIL_SQL, avatarUrl } from "./auth";
import { recipients } from "./contact";
import { MAIL_ADDRESS, sendEmail } from "./email";
import { AVATARS, T, button, e, emailHtml, initials, typeDot } from "./email-summaries/render";
import { QUEUE_SQL } from "./moderation";
import { SITE } from "./site";

/** Weekdays at 14:00 UTC: mid-afternoon in Central Europe (15:00 in winter, 16:00 in summer). */
export const MODERATOR_ROTA_CRON = "0 14 * * MON-FRI";
/** site_settings row with the id of the last moderator whose turn it was. */
const LAST_KEY = "moderator_rota_last";

const PAUSE_URL = `${SITE}/account/settings/profile/#review-reminders`;
const ROTA_NOTE = "This reminder goes to one moderator at a time. Anything you don't get to passes to the next moderator on the next weekday.";

/** More would push the email past Gmail's clipping limit after a bulk submission. */
const LIST_MAX = 20;

type Item = { title: string; url: string; meta: string };
type Person = { submitter: string | null; avatar: string | null };
type Waiting = { subs: (Person & { id: number; title: string; type: string; since: string })[]; profiles: (Person & { instrument_id: number; version: number; name: string; since: string })[] };

/** Their picture, or their initials on a colour picked from the name, inline with the text. */
function person(p: Person) {
  if (!p.submitter) return [];
  const box = "display:inline-block;width:18px;height:18px;border-radius:9px;vertical-align:middle;margin:-2px 5px 0 0";
  if (p.avatar) return [`<img src="${e(p.avatar)}" width="18" height="18" alt="" style="${box};border:0">${e(p.submitter)}`];
  const i = [...p.submitter].reduce((s, ch) => s + ch.charCodeAt(0), 0) % AVATARS.length;
  return [`<span class="av${i}" style="${box};background-color:${AVATARS[i][0]};color:${T.ink[0]};font-size:8px;line-height:18px;font-weight:600;text-align:center">${e(initials(p.submitter))}</span>${e(p.submitter)}`];
}

/** An absolute avatar URL for an email. Gravatar's mystery person replaces the blank image the site draws initials under. */
async function emailAvatar(r: { avatar_key: string | null; gravatar_email: string | null; use_gravatar: number | null }) {
  const url = await avatarUrl(r.avatar_key, r.gravatar_email, r.use_gravatar);
  return url?.startsWith("/") ? SITE + url : (url?.replace("d=blank", "d=mp") ?? null);
}

/** "waiting 3 days", counted from a D1 datetime (UTC). */
export function waitingFor(since: string, now: number) {
  const days = Math.floor((now - Date.parse(`${since.replace(" ", "T")}Z`)) / 86_400_000);
  return days < 1 ? "waiting less than a day" : `waiting ${days} ${days === 1 ? "day" : "days"}`;
}

/** The reminder for one moderator, as HTML and plain text. */
export function renderReminder(w: Waiting, to: string, now = Date.now()) {
  const n = w.subs.length + w.profiles.length;
  const items: Item[] = [
    ...w.subs.map((s) => ({
      title: s.title,
      url: `${SITE}/admin/submissions/${s.id}/`,
      meta: [typeDot(s.type), ...person(s), waitingFor(s.since, now)].join(" &middot; "),
    })),
    ...w.profiles.map((p) => ({ title: p.name, url: `${SITE}/instruments/${p.instrument_id}/?version=${p.version}`, meta: ["Instrument profile", ...person(p), waitingFor(p.since, now)].join(" &middot; ") })),
  ];
  const shown = items.slice(0, LIST_MAX);
  const more = n - shown.length;
  const headline = `${n} ${n === 1 ? "submission" : "submissions"} waiting for review`;
  const subject = `[EELSdb] ${headline}`;
  const muted = (html: string, style = "") => `<p class="mut" style="margin:0;${style}font-size:14px;line-height:21px;color:${T.muted[0]}">${html}</p>`;

  const rows = shown
    .map(
      (x, i) =>
        `<tr><td class="b-rule" style="padding:14px 20px;${i ? `border-top:1px solid ${T.rule[0]};` : ""}">` +
        `<a class="ink" href="${e(x.url)}" style="font-size:16px;line-height:22px;font-weight:600;color:${T.ink[0]};text-decoration:none">${e(x.title)}</a>` +
        muted(x.meta, "padding-top:2px;") +
        `</td></tr>`,
    )
    .join("");
  const body =
    `<tr><td class="px" style="padding:24px 32px 0">` +
    `<h1 class="h1 ink" style="margin:0;font-size:26px;line-height:32px;font-weight:700;letter-spacing:-0.025em;color:${T.ink[0]}">${e(headline)}</h1>` +
    `<p class="mut" style="margin:8px 0 0;font-size:16px;line-height:24px;color:${T.muted[0]}">${e(ROTA_NOTE)}</p>` +
    `</td></tr>` +
    `<tr><td class="px" style="padding:20px 32px 0">` +
    `<table role="presentation" class="s-bg b-line" width="100%" cellpadding="0" cellspacing="0" style="background-color:${T.surface[0]};border:1px solid ${T.line[0]};border-radius:6px;border-collapse:separate">${rows}</table>` +
    (more ? muted(`And ${more} more on the moderation page.`, "padding-top:10px;") : "") +
    `</td></tr>` +
    `<tr><td class="px" style="padding:22px 32px 0">${button(`${SITE}/admin/`, "Open the moderation page")}</td></tr>`;

  const html = emailHtml({
    subject,
    preheader: n === 1 ? items[0].title : `${items[0].title} and ${n - 1} more`,
    intro: "",
    body,
    footer:
      `<p style="margin:0 0 8px">Sent to ${e(to)} because you are a moderator for <a class="mut" href="${SITE}/" style="color:${T.muted[0]};text-decoration:underline">eelsdb.eu</a>.</p>` +
      `<p style="margin:0 0 8px">Away? <a class="mut" href="${PAUSE_URL}" style="color:${T.muted[0]};text-decoration:underline">Pause these reminders</a>.</p>`,
  });
  const text = [
    `${headline}:`,
    shown.map((x) => `- ${x.title}\n  ${x.url}`).join("\n") + (more ? `\n- and ${more} more` : ""),
    `Moderation page: ${SITE}/admin/`,
    ROTA_NOTE,
    `Away? Pause these reminders: ${PAUSE_URL}`,
  ].join("\n\n");
  return { subject, html, text };
}

const FOOTER =
  "You received this email because you are a moderator for eelsdb.eu.";

/** From the weekday cron: emails the next moderator in turn when anything is waiting for review. Moderators without a working address are skipped and reported to the admins. */
export async function runModeratorRota(env: Env) {
  const db = env.DB;
  const people = `u.display_name AS submitter, u.avatar_key, u.use_gravatar, ${GRAVATAR_EMAIL_SQL} AS gravatar_email`;
  const [{ results: subRows }, { results: profileRows }, { results: mods }, last] = await db.batch<any>([
    db.prepare(
      `SELECT q.id, q.title, q.type, COALESCE(b.resubmitted_at, b.created_at) AS since, ${people}
       FROM (${QUEUE_SQL} WHERE b.status = 'pending') q JOIN submissions b ON b.id = q.id LEFT JOIN users u ON u.id = q.submitter_id ORDER BY since, q.id`,
    ),
    db.prepare(
      `SELECT v.instrument_id, v.version, v.name, v.created_at AS since, ${people}
       FROM instrument_versions v LEFT JOIN users u ON u.id = v.created_by WHERE v.status = 'pending' ORDER BY v.created_at`,
    ),
    db.prepare(
      `SELECT u.id, u.display_name, (${MAIL_ADDRESS}) AS email FROM users u
       WHERE u.role IN ('moderator', 'admin') AND u.review_reminders = 1 AND (u.review_paused_until IS NULL OR u.review_paused_until <= date('now'))
       ORDER BY u.id`,
    ),
    db.prepare("SELECT value FROM site_settings WHERE key = ?").bind(LAST_KEY),
  ]);
  const n = subRows.length + profileRows.length;
  if (!n || !mods.length) return;
  const withAvatar = <T extends object>(rows: T[]) => Promise.all(rows.map(async (r: any) => ({ ...r, avatar: await emailAvatar(r) }) as T & Person));
  const [subs, profiles] = await Promise.all([withAvatar(subRows), withAvatar(profileRows)]);
  const lastId = Number(last.results[0]?.value ?? 0);
  const turn = [...mods.filter((m) => m.id > lastId), ...mods.filter((m) => m.id <= lastId)];

  const skipped: string[] = [];
  let reached: number | null = null;
  for (const m of turn) {
    let ok = false;
    if (m.email) {
      try {
        ok = await sendEmail(env, { to: m.email, ...renderReminder({ subs, profiles }, m.email), footer: FOOTER });
        // The daily cap: nobody else could get it either, so the turn stays with this moderator.
        if (!ok) return;
      } catch (e) {
        console.error(`[moderator-rota] to user ${m.id} failed: ${e}`);
      }
    }
    if (ok) {
      reached = m.id;
      break;
    }
    skipped.push(`- ${m.display_name}: ${SITE}/admin/users/${m.id}/`);
  }
  // With nobody reached, the next run starts again after the last moderator in the list.
  const next = reached ?? turn[turn.length - 1].id;
  await db.prepare("INSERT INTO site_settings (key, value) VALUES (?1, ?2) ON CONFLICT (key) DO UPDATE SET value = ?2, updated_at = datetime('now')")
    .bind(LAST_KEY, String(next)).run();

  if (skipped.length) {
    const one = skipped.length === 1;
    const text = `Today's review reminder could not go to ${one ? "this moderator" : "these moderators"}, because ${one ? "their account has" : "their accounts have"} no working email address:\n\n${skipped.join("\n")}\n\n${reached ? "It went to the next moderator in line instead." : `Nobody got it, so ${n} ${n === 1 ? "submission is" : "submissions are"} still waiting for review: ${SITE}/admin/`}\n\nAsk them to add or confirm an email address, or remove their moderator role.`;
    for (const to of await recipients(env)) {
      await sendEmail(env, { to, subject: "[EELSdb] Review reminder could not reach a moderator", text, footer: "You received this email because you are an administrator for eelsdb.eu." }).catch((e) =>
        console.error(`[moderator-rota] admin alert failed: ${e}`),
      );
    }
  }
}
