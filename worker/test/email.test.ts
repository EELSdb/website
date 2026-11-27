import { env } from "cloudflare:workers";
import { afterEach, describe, expect, it } from "vitest";
import { EMAILS_PER_30_DAYS, EMAILS_PER_DAY, FOOTER, sendEmail, sent } from "../src/email";

const email = { to: "a@lab.org", subject: "Hello", text: "Body" };
const cloudflare = (calls: unknown[]) =>
  ({ EMAIL_PROVIDER: "cloudflare", EMAIL_FROM: "noreply@eelsdb.eu", EMAIL: { send: async (m: unknown) => void calls.push(m) }, DB: env.DB }) as unknown as Env;

describe("sendEmail", () => {
  afterEach(() => env.DB.prepare("DELETE FROM rate_events WHERE kind = 'email_sent'").run());

  it("log provider keeps the message with the footer", async () => {
    const before = sent.length;
    await sendEmail({ EMAIL_PROVIDER: "log" } as Env, email);
    expect(sent.length).toBe(before + 1);
    expect(sent.at(-1)).toEqual({ ...email, text: `Body\n\n-- \nEELS Data Base, https://eelsdb.eu\n${FOOTER}` });
  });

  it("cloudflare provider passes from, to, subject and text to the binding", async () => {
    const calls: unknown[] = [];
    await sendEmail(cloudflare(calls), email);
    expect(calls).toEqual([{ from: { email: "noreply@eelsdb.eu", name: "EELSdb" }, to: "a@lab.org", subject: "Hello", text: `Body\n\n-- \nEELS Data Base, https://eelsdb.eu\n${FOOTER}` }]);
  });

  const alreadySent = (n: number, ago: string) =>
    env.DB.prepare(
      "WITH RECURSIVE i(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM i WHERE n < ?) INSERT INTO rate_events (kind, key, at) SELECT 'email_sent', 'all', datetime('now', ?) FROM i",
    ).bind(n, ago).run();

  for (const [cap, count, ago] of [
    ["daily", EMAILS_PER_DAY - 1, "-1 hour"],
    ["30-day", EMAILS_PER_30_DAYS - 1, "-2 days"],
  ] as const) {
    it(`cloudflare provider stops at the ${cap} cap without throwing`, async () => {
      const calls: unknown[] = [];
      await alreadySent(count, ago);
      expect(await sendEmail(cloudflare(calls), email)).toBe(true);
      expect(await sendEmail(cloudflare(calls), email)).toBe(false);
      expect(calls).toHaveLength(1);
    });
  }

  it("counts sends refused for a blocked address, and starts again after one that goes through", async () => {
    await env.DB.batch([
      env.DB.prepare("INSERT INTO users (id, display_name) VALUES (9910130, 'Bouncing Person')"),
      env.DB.prepare("INSERT INTO user_emails (user_id, email, verified, is_primary) VALUES (9910130, 'gone@lab.org', 1, 1)"),
    ]);
    const blocked = (error: string) =>
      ({ EMAIL_PROVIDER: "cloudflare", EMAIL_FROM: "noreply@eelsdb.eu", EMAIL: { send: async () => { throw new Error(error); } }, DB: env.DB }) as unknown as Env;
    const row = () => env.DB.prepare("SELECT failures, first_failed_at IS NOT NULL AS started FROM user_emails WHERE user_id = 9910130").first();
    const to = { ...email, to: "Gone@lab.org" };
    await expect(sendEmail(blocked("E_RECIPIENT_SUPPRESSED: recipient is suppressed"), to)).rejects.toThrow();
    await expect(sendEmail(blocked("E_RECIPIENT_SUPPRESSED: recipient is suppressed"), to)).rejects.toThrow();
    expect(await row()).toEqual({ failures: 2, started: 1 });
    // A failure on our side says nothing about the address.
    await expect(sendEmail(blocked("E_SENDER_NOT_VERIFIED"), to)).rejects.toThrow();
    expect(await row()).toEqual({ failures: 2, started: 1 });
    await sendEmail(cloudflare([]), to);
    expect(await row()).toEqual({ failures: 0, started: 0 });
    await env.DB.batch([env.DB.prepare("DELETE FROM user_emails WHERE user_id = 9910130"), env.DB.prepare("DELETE FROM users WHERE id = 9910130")]);
  });

  it("cloudflare provider needs EMAIL_FROM; unknown providers throw", async () => {
    await expect(sendEmail({ EMAIL_PROVIDER: "cloudflare" } as Env, email)).rejects.toThrow("EMAIL_FROM");
    await expect(sendEmail({ EMAIL_PROVIDER: "x" } as Env, email)).rejects.toThrow("not implemented");
  });
});
