import { Hono } from "hono";
import { raw } from "hono/html";
import { avatarHue, initials } from "../pages/layout";
import { loadUser, signInAgainUrl, signedInRecently, type AppEnv } from "../auth";
import { MAIL_ADDRESS } from "../email";
import { AuthPage } from "../pages/account";
import { getSettings, logChange, setSetting } from "../settings";
import { renderChristmasCard } from "./render";
import { SEND_DAY, cardFor, sendChristmasCard } from "./send";

export const setChristmasCard = (db: D1Database, userId: number, on: boolean) => db.prepare("UPDATE users SET christmas_card = ? WHERE id = ?").bind(on ? 1 : 0, userId).run();

const SETTINGS = "/account/settings/emails/";
const OtherSettings = (props: { signedIn: boolean }) => (
  <p class="hint auth-restart auth-centre">
    <a href={SETTINGS}>{props.signedIn ? "Change" : "Sign in to change"} your other email settings</a>
  </p>
);

/** Mounted before `csrf()`, like the summary emails' unsubscribe: the token is the only credential, and it only turns mail off. */
export const christmasUnsubscribe = new Hono<AppEnv>();
christmasUnsubscribe.use(loadUser);

christmasUnsubscribe.get("/:token/", (c) =>
  c.html(
    <AuthPage title="Stop Christmas emails?" user={c.get("user") ?? undefined}>
      <h1>Stop Christmas emails?</h1>
      <p class="auth-lede">You will not get the yearly Christmas card from EELSdb any more. Your other emails do not change.</p>
      <form method="post" action={`/christmas-card/unsubscribe/${encodeURIComponent(c.req.param("token"))}/`}>
        <button class="button auth-wide" type="submit">Stop Christmas emails</button>
      </form>
      <OtherSettings signedIn={!!c.get("user")} />
    </AuthPage>,
  ),
);

christmasUnsubscribe.post("/:token/", async (c) => {
  const found = await c.env.DB.prepare("SELECT id FROM users WHERE christmas_card_token = ?").bind(c.req.param("token")).first<{ id: number }>();
  if (found) await setChristmasCard(c.env.DB, found.id, false);
  return c.html(
    <AuthPage title="Christmas emails stopped" user={c.get("user") ?? undefined}>
      <h1>Christmas emails have stopped</h1>
      <p class="auth-lede">You will not get the Christmas card again. You can turn it back on at any time in your email settings.</p>
      <OtherSettings signedIn={!!c.get("user")} />
    </AuthPage>,
  );
});

/** The admin switch, preview and test send. Mounted inside the staff area; the section is on the summary emails page. */
export const christmasCardAdmin = new Hono<AppEnv>();

christmasCardAdmin.use("/admin/christmas-card/*", async (c, next) => {
  if (c.get("user")!.role !== "admin") return c.text("Only admins can manage the Christmas card.", 403);
  await next();
});

christmasCardAdmin.post("/admin/christmas-card/", async (c) => {
  if (!(await signedInRecently(c))) return c.redirect(signInAgainUrl("/admin/email-summaries/"));
  const me = c.get("user")!;
  const value = (await c.req.parseBody()).christmas_card_enabled ? "1" : "0";
  if (value !== (await getSettings(c.env.DB)).christmas_card_enabled) {
    await setSetting(c.env.DB, "christmas_card_enabled", value, me.id);
    await logChange(c.env.DB, me.id, { christmas_card_enabled: value });
  }
  return c.redirect("/admin/email-summaries/?notice=saved#christmas-card", 303);
});

type Account = { id: number; display_name: string; slug: string | null; email: string | null; gets: number };
const GETS_CARD = "(u.role IN ('moderator', 'admin') OR EXISTS (SELECT 1 FROM spectra s WHERE s.owner_id = u.id AND s.status = 'published'))";
const ACCOUNT = `SELECT u.id, u.display_name, u.slug, (${MAIL_ADDRESS}) AS email, ${GETS_CARD} AS gets FROM users u`;
const accountId = (v: unknown) => Number(v) || null;

/** The card as the chosen account gets it this year (or would, if it were built today). */
christmasCardAdmin.get("/admin/christmas-card/preview/", async (c) => {
  const row = await c.env.DB.prepare(`${ACCOUNT} WHERE u.id = ?`).bind(accountId(c.req.query("account")) ?? c.get("user")!.id).first<Account>();
  if (!row) return c.text("No account matches that.", 404);
  const { data, me } = await cardFor(c.env.DB, row.id);
  return c.html(renderChristmasCard(data, me, { email: row.email ?? "(no address)", unsubscribeUrl: "#" }).html);
});

/** Emails the chosen account's card to the admin. */
christmasCardAdmin.post("/admin/christmas-card/test/", async (c) => {
  const me = c.get("user")!;
  const back = (notice: string) => c.redirect(`/admin/email-summaries/?notice=${notice}#christmas-card`, 303);
  const to = await c.env.DB.prepare(`${ACCOUNT} WHERE u.id = ?`).bind(me.id).first<Account>();
  if (!to?.email) return back("christmas-no-address");
  const id = accountId((await c.req.parseBody()).account) ?? me.id;
  if (!(await c.env.DB.prepare("SELECT 1 FROM users WHERE id = ?").bind(id).first())) return back("christmas-no-account");
  const { data, me: theirs } = await cardFor(c.env.DB, id);
  // "test" is no account's token, so the unsubscribe link in a test changes nothing.
  return back((await sendChristmasCard(c.env, data, theirs, to.email, "test", "[Test] ")) ? "christmas-sent" : "capped");
});

/** This year's counts, and every account for the picker. */
export const christmasCardAdminData = (db: D1Database) =>
  db.batch<any>([
    db.prepare("SELECT COUNT(*) AS recipients, COUNT(sent_at) AS sent FROM christmas_card_sends WHERE year = ?").bind(new Date().getUTCFullYear()),
    db.prepare(`${ACCOUNT} ORDER BY u.display_name`),
  ]).then(([counts, people]) => ({ counts: counts.results[0] as { recipients: number; sent: number }, people: people.results as Account[] }));

const json = (data: unknown) => raw(JSON.stringify(data).replace(/</g, "\\u003c"));

/** The "Christmas card" section of the summary emails admin page. */
export function ChristmasCardSection(props: { on: boolean; counts: { recipients: number; sent: number }; people: Account[]; me: { id: number; display_name: string } }) {
  const { counts } = props;
  const meGets = !!props.people.find((p) => p.id === props.me.id)?.gets;
  const people = props.people.map((p) => ({ id: p.id, name: p.display_name, email: p.email, gets: !!p.gets, hue: avatarHue(p.slug ?? p.display_name), initials: initials(p.display_name) }));
  return (
    <>
      <h2 id="christmas-card">Christmas card</h2>
      <p>
        {counts.recipients
          ? `This year's card went to ${counts.sent} of ${counts.recipients} recipients; ${counts.recipients - counts.sent} are waiting.`
          : `This year's card has not been built yet.`}{" "}
        See <a href="/docs/adr/0043-christmas-card/">ADR 0043</a>.
      </p>
      <form method="post" action="/admin/christmas-card/" class="settings-form">
        <div class="field">
          <label class="check">
            <input type="checkbox" name="christmas_card_enabled" value="1" checked={props.on} /> Send the Christmas card
          </label>
          <p class="hint">
            On {SEND_DAY} December, the daily job builds a thank-you card for everyone who has shared spectra and for all moderators and admins, and sends it over the
            next day or two. It is only built on that day: switching this on later in December does not send that year's card. Switch it off to stop a card that is
            going out.
          </p>
        </div>
        <div><button class="button" type="submit">Save</button></div>
      </form>
      <h3>Preview and test</h3>
      <form method="get" action="/admin/christmas-card/preview/" target="_blank" class="settings-form" id="cc-form">
        <div class="field account-picker">
          <label for="cc-input">Account</label>
          <input type="hidden" name="account" id="cc-account" value={String(props.me.id)} />
          <div class="picker">
            <input type="text" id="cc-input" value={props.me.display_name} role="combobox" autocomplete="off" spellcheck={false}
              aria-autocomplete="list" aria-expanded="false" aria-controls="cc-list" aria-describedby="cc-hint" />
            <ul class="picker-list" id="cc-list" role="listbox" aria-label="Matching accounts" hidden></ul>
          </div>
          <p class="hint" id="cc-hint">Search by name or email address. Before the card is built, it shows the numbers as they are today.</p>
          <p class="notice warning" id="cc-none" role="status" hidden={meGets}>No published spectra and not staff, so this account will not get a card.</p>
        </div>
        <div>
          <button class="button secondary" type="submit" disabled={!meGets}>Preview in the browser</button>{" "}
          <button class="button secondary" type="submit" formmethod="post" formaction="/admin/christmas-card/test/" formtarget="_self" disabled={!meGets}>Email it to me</button>
        </div>
      </form>
      <script type="application/json" id="cc-people">{json(people)}</script>
      <script type="module" src="/christmas-card-admin.js"></script>
    </>
  );
}
