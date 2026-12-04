import { env, exports } from "cloudflare:workers";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import worker from "../src/index";
import { MAIL_ADDRESS, sendEmail, type EmailEvent } from "../src/email";
import { sha256 } from "../src/auth";
import { sessionFor } from "./helpers/session";

const SITE = "https://eelsdb.eu";
const go = (path: string, cookie = "") => exports.default.fetch(`${SITE}${path}`, { redirect: "manual", headers: cookie ? { Cookie: cookie } : {} });
const run = (sql: string, ...args: unknown[]) => env.DB.prepare(sql).bind(...args).run();

const OWNER = 9910140;
const VIEWER = 9910141;
const ADDRESS = `u${OWNER}@example.invalid`;
const ids = `${OWNER}, ${VIEWER}`;

const deliver = (...events: EmailEvent[]) => worker.queue({ messages: events.map((body) => ({ body })) } as unknown as MessageBatch<EmailEvent>, env);
const bounced = (type: string, classification: string): EmailEvent => ({ type: "cf.email.sending.message.bounced", payload: { recipient: ADDRESS.toUpperCase(), bounce: { type, classification } } });
const complained: EmailEvent = { type: "cf.email.sending.message.complained", payload: { recipient: ADDRESS } };
const marked = async () => (await env.DB.prepare("SELECT undeliverable_at FROM user_emails WHERE email = ?").bind(ADDRESS).first<string | null>("undeliverable_at")) !== null;
const mailAddress = () => env.DB.prepare(`SELECT (${MAIL_ADDRESS}) AS a FROM users u WHERE u.id = ?`).bind(OWNER).first<string | null>("a");

let owner = "";
let viewer = "";
beforeEach(async () => {
  owner = await sessionFor({ id: OWNER, display_name: "Bouncing Author", slug: "bouncing-author" }, { email: true });
  viewer = await sessionFor({ id: VIEWER, display_name: "Keen Reader" }, { email: true });
  await run("UPDATE users SET affiliation = 'Bounce Lab', email_summary = 1 WHERE id = ?", OWNER);
  await run("UPDATE user_emails SET undeliverable_at = NULL, failures = 0, first_failed_at = NULL WHERE user_id = ?", OWNER);
  await run("DELETE FROM user_emails WHERE user_id = ? AND is_primary = 0", OWNER);
  await run("UPDATE user_emails SET is_primary = 1 WHERE user_id = ? AND email = ?", OWNER, ADDRESS);
});

afterAll(async () => {
  await env.DB.batch([
    env.DB.prepare(`DELETE FROM sessions WHERE user_id IN (${ids})`),
    env.DB.prepare(`DELETE FROM user_emails WHERE user_id IN (${ids})`),
    env.DB.prepare(`DELETE FROM users WHERE id IN (${ids})`),
    env.DB.prepare("DELETE FROM rate_events WHERE kind = 'email_sent'"),
  ]);
});

describe("email bounce events", () => {
  it("marks an address on a hard, permanent bounce, but not on a soft one", async () => {
    await deliver(bounced("soft", "temporary_failure"));
    expect(await marked()).toBe(false);
    await deliver(bounced("hard", "permanent_failure"), bounced("hard", "permanent_failure"));
    expect(await marked()).toBe(true);
    expect(await mailAddress()).toBeNull();
    // Summaries stay on: a bounce is not a request to stop.
    expect(await env.DB.prepare("SELECT email_summary FROM users WHERE id = ?").bind(OWNER).first<number>("email_summary")).toBe(1);
  });

  it("marks an address on a complaint and turns its summary emails off", async () => {
    await deliver(complained);
    expect(await marked()).toBe(true);
    expect(await env.DB.prepare("SELECT email_summary FROM users WHERE id = ?").bind(OWNER).first<number>("email_summary")).toBe(0);
  });

  it("ignores events for addresses no account has", async () => {
    await deliver({ type: "cf.email.sending.message.complained", payload: { recipient: "nobody@example.invalid" } });
    expect(await marked()).toBe(false);
  });

  it("marks after 3 counted refusals that span 30 days, and a send that goes through clears it", async () => {
    const refuse = { EMAIL_PROVIDER: "cloudflare", EMAIL_FROM: "info@eelsdb.eu", DB: env.DB, EMAIL: { send: async () => { throw new Error("E_RECIPIENT_SUPPRESSED"); } } } as unknown as Env;
    const accept = { EMAIL_PROVIDER: "cloudflare", EMAIL_FROM: "info@eelsdb.eu", DB: env.DB, EMAIL: { send: async () => {} } } as unknown as Env;
    const email = { to: ADDRESS, subject: "Hello", text: "Body" };
    for (let i = 0; i < 3; i++) await expect(sendEmail(refuse, email)).rejects.toThrow();
    expect(await marked()).toBe(false);
    await run("UPDATE user_emails SET first_failed_at = datetime('now', '-31 days') WHERE email = ?", ADDRESS);
    await expect(sendEmail(refuse, email)).rejects.toThrow();
    expect(await marked()).toBe(true);
    await sendEmail(accept, email);
    expect(await marked()).toBe(false);
  });
});

describe("an undeliverable address", () => {
  it("hides Contact on the author page", async () => {
    expect(await (await go("/author/bouncing-author/", viewer)).text()).toContain("/author/bouncing-author/contact/");
    await deliver(bounced("hard", "permanent_failure"));
    expect(await (await go("/author/bouncing-author/", viewer)).text()).not.toContain("/author/bouncing-author/contact/");
    expect((await go("/author/bouncing-author/contact/", viewer)).status).toBe(404);
  });

  it("shows the owner a banner, and marks the address in their email settings", async () => {
    expect(await (await go("/account/", owner)).text()).not.toContain("cannot be delivered");
    await deliver(complained);
    expect(await (await go("/account/", owner)).text()).toContain(`Email to ${ADDRESS} cannot be delivered. Please add an address that works.`);
    expect(await (await go("/account/settings/emails/", owner)).text()).toContain("Mail bounces");
  });

  it("gives way to another address once that one is confirmed", async () => {
    await deliver(bounced("hard", "permanent_failure"));
    const id = (await env.DB.prepare("INSERT INTO user_emails (user_id, email) VALUES (?, ?) RETURNING id").bind(OWNER, "working@example.invalid").first<number>("id"))!;
    const token = crypto.randomUUID();
    await run("INSERT INTO email_verifications (token_hash, email_id, expires_at) VALUES (?, ?, ?)", await sha256(token), id, new Date(Date.now() + 3600_000).toISOString());
    await go(`/account/emails/verify/${token}/`, owner);
    expect(await env.DB.prepare("SELECT email FROM user_emails WHERE user_id = ? AND is_primary = 1").bind(OWNER).first<string>("email")).toBe("working@example.invalid");
    expect(await mailAddress()).toBe("working@example.invalid");
    expect(await (await go("/account/", owner)).text()).not.toContain("cannot be delivered");
  });
});
