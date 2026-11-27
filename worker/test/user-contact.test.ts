import { env, exports } from "cloudflare:workers";
import { afterAll, describe, expect, it } from "vitest";
import { sent } from "../src/email";
import { sessionFor } from "./helpers/session";

const SITE = "https://eelsdb.eu";
const go = (path: string, cookie = "", init: RequestInit = {}) =>
  exports.default.fetch(`${SITE}${path}`, { redirect: "manual", ...init, headers: { ...(cookie ? { Cookie: cookie } : {}), ...(init.headers as object) } });
const post = (path: string, body: Record<string, string>, cookie: string) =>
  go(path, cookie, { method: "POST", headers: { Origin: SITE, "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(body).toString() });
const run = (sql: string, ...args: unknown[]) => env.DB.prepare(sql).bind(...args).run();

const TO = 9910120;
const FROM = 9910121;
const ADMIN = 9910122;
const NO_ADDRESS = 9910123;
const ids = [TO, FROM, ADMIN, NO_ADDRESS].join(",");

async function setUp() {
  const to = await sessionFor({ id: TO, display_name: "Reachable Person", slug: "reachable-person" }, { email: true });
  await run("UPDATE users SET affiliation = 'Reach Lab' WHERE id = ?", TO);
  const from = await sessionFor({ id: FROM, display_name: "Curious Reader", slug: "curious-reader" }, { email: true });
  return { to, from };
}

afterAll(async () => {
  await env.DB.batch([
    env.DB.prepare(`DELETE FROM rate_events WHERE kind = 'user_contact' AND key IN ('${FROM}', '${NO_ADDRESS}')`),
    env.DB.prepare(`DELETE FROM sessions WHERE user_id IN (${ids})`),
    env.DB.prepare(`DELETE FROM user_totp WHERE user_id IN (${ids})`),
    env.DB.prepare(`DELETE FROM user_emails WHERE user_id IN (${ids})`),
    env.DB.prepare(`DELETE FROM users WHERE id IN (${ids})`),
  ]);
});

describe("contacting a person through their author page", () => {
  it("asks signed-out visitors to sign in, and gives signed-in people a form", async () => {
    const { to, from } = await setUp();
    const anon = await (await go("/author/reachable-person/")).text();
    expect(anon).toContain(`/login/?next=${encodeURIComponent("/author/reachable-person/contact/")}`);
    expect(anon).not.toContain("u9910120@example.invalid");
    expect((await go("/author/reachable-person/contact/")).headers.get("location")).toContain("/login/");

    const signedIn = await (await go("/author/reachable-person/", from)).text();
    expect(signedIn).toContain('href="/author/reachable-person/contact/"');
    expect(signedIn).toContain('href="mailto:u9910120@example.invalid"');
    // Not on one's own page, which offers Edit instead.
    const own = await (await go("/author/reachable-person/", to)).text();
    expect(own).not.toContain("/author/reachable-person/contact/");
    expect(own).toContain('href="/account/settings/profile/">Edit</a>');
    expect((await go("/author/reachable-person/contact/", to)).status).toBe(404);
  });

  it("emails the message with the sender's address to reply to, and stores no copy", async () => {
    const { from } = await setUp();
    const before = (await env.DB.prepare("SELECT COUNT(*) AS n FROM contact_messages").first<number>("n"))!;
    const res = await post("/author/reachable-person/contact/", { message: "How was this spectrum measured?" }, from);
    expect(res.headers.get("location")).toBe("/author/reachable-person/?notice=sent");
    const mail = sent[sent.length - 1];
    expect(mail.to).toBe("u9910120@example.invalid");
    expect(mail.replyTo).toBe("u9910121@example.invalid");
    expect(mail.subject).toBe("[EELSdb] Message from Curious Reader");
    expect(mail.text).toContain("How was this spectrum measured?");
    expect(mail.text).toContain("/account/settings/profile/#contact");
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM contact_messages").first<number>("n")).toBe(before);
    expect(await (await go("/author/reachable-person/?notice=sent", from)).text()).toContain("Message sent.");
  });

  it("needs a message, and a confirmed address for the reply", async () => {
    const { from } = await setUp();
    expect((await post("/author/reachable-person/contact/", { message: "hi" }, from)).status).toBe(422);
    const bare = await sessionFor({ id: NO_ADDRESS, display_name: "No Address" });
    expect(await (await go("/author/reachable-person/contact/", bare)).text()).toContain("Add or confirm an email address");
    const count = sent.length;
    expect((await post("/author/reachable-person/contact/", { message: "A long enough message." }, bare)).status).toBe(422);
    expect(sent.length).toBe(count);
  });

  it("is off when the person turns it off; their address shows only to signed-in people when they choose", async () => {
    const { to, from } = await setUp();
    const profile = { display_name: "Reachable Person", username: "reachable-person", affiliation: "Reach Lab", picture: "initials" };
    expect((await post("/account/settings/profile/", { ...profile, show_email: "1" }, to)).status).toBe(302);
    expect(await env.DB.prepare("SELECT allow_contact, show_email FROM users WHERE id = ?").bind(TO).first()).toEqual({ allow_contact: 0, show_email: 1 });
    const html = await (await go("/author/reachable-person/", from)).text();
    expect(html).not.toContain("/author/reachable-person/contact/");
    expect(html).toContain('href="mailto:u9910120@example.invalid"');
    expect(await (await go("/author/reachable-person/")).text()).not.toContain("u9910120@example.invalid");
    expect(await (await go("/author/reachable-person.md")).text()).not.toContain("u9910120@example.invalid");
    expect((await post("/author/reachable-person/contact/", { message: "A long enough message." }, from)).status).toBe(404);
    await post("/account/settings/profile/", { ...profile, allow_contact: "1" }, to);
    expect(await env.DB.prepare("SELECT allow_contact, show_email FROM users WHERE id = ?").bind(TO).first()).toEqual({ allow_contact: 1, show_email: 0 });
  });

  it("gives admins an Edit link to the account", async () => {
    await setUp();
    const admin = await sessionFor({ id: ADMIN, display_name: "Site Admin", role: "admin" }, { email: true });
    expect(await (await go("/author/reachable-person/", admin)).text()).toContain(`href="/admin/users/${TO}/">Edit</a>`);
  });
});
