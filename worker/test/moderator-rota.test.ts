import { env, exports } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { sent } from "../src/email";
import { renderReminder, runModeratorRota, waitingCount, waitingFor } from "../src/moderator-rota";
import { sessionFor } from "./helpers/session";

const MOD_A = { id: 9918101, display_name: "Rota Mod A", role: "moderator" };
const MOD_B = { id: 9918102, display_name: "Rota Mod B", role: "moderator" };
const ADMIN = { id: 9918103, display_name: "Rota Admin", role: "admin" };
const USER = { id: 9918104, display_name: "Rota User", role: "user" };
const ALL = [MOD_A, MOD_B, ADMIN, USER];
const mail = (u: { id: number }) => `u${u.id}@example.invalid`;

const db = env.DB;
const reset = () =>
  db.batch([
    db.prepare(`DELETE FROM submissions WHERE submitted_by IN (${ALL.map((u) => u.id).join(",")})`),
    db.prepare("DELETE FROM spectra WHERE slug = 'rota-spectrum'"),
    db.prepare("DELETE FROM site_settings WHERE key IN ('moderator_rota_last', 'require_2fa_admin')"),
    db.prepare(`DELETE FROM users WHERE id IN (${ALL.map((u) => u.id).join(",")})`),
  ]);

const recipients = async () => {
  const before = sent.length;
  await runModeratorRota(env);
  return sent.slice(before).map((m) => m.to);
};

describe("moderator rota", () => {
  beforeEach(async () => {
    await reset();
    await db.batch([
      ...ALL.flatMap((u) => [
        db.prepare("INSERT INTO users (id, display_name, role) VALUES (?, ?, ?)").bind(u.id, u.display_name, u.role),
        db.prepare("INSERT INTO user_emails (user_id, email, verified, is_primary) VALUES (?, ?, 1, 1)").bind(u.id, mail(u)),
      ]),
      // The admin alert goes to admins with two-step sign-in unless this is off.
      db.prepare("INSERT INTO site_settings (key, value) VALUES ('require_2fa_admin', '0')"),
    ]);
  });
  afterEach(reset);

  const submit = async () => {
    const spectrum = await db.prepare("INSERT INTO spectra (slug, status, title, type, owner_id) VALUES ('rota-spectrum', 'pending', 'Rota spectrum', 'lowloss', ?) RETURNING id")
      .bind(USER.id).first<number>("id");
    await db.prepare("INSERT INTO submissions (spectrum_id, submitted_by, status) VALUES (?, ?, 'pending')").bind(spectrum, USER.id).run();
  };

  it("emails nobody while nothing is waiting", async () => {
    expect(await recipients()).toEqual([]);
  });

  it("emails one moderator or admin a run, in id order, and wraps round", async () => {
    await submit();
    expect(await recipients()).toEqual([mail(MOD_A)]);
    expect(sent.at(-1)!.text).toContain("Rota spectrum");
    expect(sent.at(-1)!.html).toContain("waiting less than a day");
    expect(await recipients()).toEqual([mail(MOD_B)]);
    expect(await recipients()).toEqual([mail(ADMIN)]);
    expect(await recipients()).toEqual([mail(MOD_A)]);
  });

  it("counts the wait from the last return to the queue", async () => {
    await submit();
    await db.prepare("UPDATE submissions SET created_at = datetime('now', '-9 days'), resubmitted_at = datetime('now', '-2 days') WHERE submitted_by = ?").bind(USER.id).run();
    await recipients();
    expect(sent.at(-1)!.html).toContain("waiting 2 days");
  });

  it("skips people who paused or whom an admin took out", async () => {
    await submit();
    await db.batch([
      db.prepare("UPDATE users SET review_paused_until = date('now', '+3 days') WHERE id = ?").bind(MOD_A.id),
      db.prepare("UPDATE users SET review_reminders = 0 WHERE id = ?").bind(MOD_B.id),
    ]);
    expect(await recipients()).toEqual([mail(ADMIN)]);
    await db.prepare("UPDATE users SET review_paused_until = date('now') WHERE id = ?").bind(MOD_A.id).run();
    expect(await recipients()).toEqual([mail(MOD_A)]);
  });

  it("carries on from the last turn after the queue empties", async () => {
    await submit();
    await recipients();
    await db.prepare("UPDATE submissions SET status = 'approved' WHERE submitted_by = ?").bind(USER.id).run();
    expect(await recipients()).toEqual([]);
    await db.prepare("UPDATE submissions SET status = 'pending' WHERE submitted_by = ?").bind(USER.id).run();
    expect(await recipients()).toEqual([mail(MOD_B)]);
  });

  it("skips a moderator with no working address and tells the admins", async () => {
    await submit();
    await db.prepare("UPDATE user_emails SET undeliverable_at = datetime('now') WHERE user_id = ?").bind(MOD_A.id).run();
    expect(await recipients()).toEqual([mail(MOD_B), mail(ADMIN)]);
    expect(sent.at(-1)!.subject).toBe("[EELSdb] Review reminder could not reach a moderator");
    expect(sent.at(-1)!.text).toContain(`Rota Mod A (no working email address): https://eelsdb.eu/admin/users/${MOD_A.id}/`);
  });
});

describe("review reminder email", () => {
  const sub = (id: number, title = `Spectrum ${id}`) => ({ id, title, type: "coreloss", submitter: "Sam <b>", avatar: null, since: "2026-12-10 09:00:00" });

  it("escapes names and titles and lists submissions and profiles", () => {
    const r = renderReminder({ subs: [sub(1, "Fe <L>"), { ...sub(2), submitter: "Pic", avatar: "https://eelsdb.eu/avatars/1/a.png" }], profiles: [{ instrument_id: 7, version: 2, name: "Titan", submitter: null, avatar: "https://eelsdb.eu/avatars/1/a.png", since: "2026-12-10 09:00:00" }] }, "mo@example.invalid");
    expect(r.subject).toBe("[EELSdb] 3 items waiting for review");
    expect(r.html).toContain("Fe &lt;L&gt;");
    expect(r.html).toMatch(/Core loss &middot; <span class="av\d"[^>]*>S<\/span>Sam &lt;b&gt; &middot; waiting/);
    expect(r.html).toContain("https://eelsdb.eu/instruments/7/?version=2");
    expect(r.html).toMatch(/<img src="https:\/\/eelsdb.eu\/avatars\/1\/a.png"[^>]*>Pic &middot;/);
    expect(r.text).toContain("- Titan\n  https://eelsdb.eu/instruments/7/?version=2");
  });

  it("names what is waiting", () => {
    expect(waitingCount(1, 0)).toBe("1 submission");
    expect(waitingCount(0, 1)).toBe("1 instrument profile");
    expect(waitingCount(0, 2)).toBe("2 instrument profiles");
    expect(waitingCount(2, 1)).toBe("3 items");
  });

  it("counts whole days waiting", () => {
    const now = Date.parse("2026-12-11T14:00:00Z");
    expect(waitingFor("2026-12-11 09:00:00", now)).toBe("waiting less than a day");
    expect(waitingFor("2026-12-10 13:59:00", now)).toBe("waiting 1 day");
    expect(waitingFor("2026-12-08 09:00:00", now)).toBe("waiting 3 days");
  });

  it("lists at most 20 and counts the rest", () => {
    const r = renderReminder({ subs: Array.from({ length: 25 }, (_, i) => sub(i + 1)), profiles: [] }, "mo@example.invalid");
    expect(r.subject).toBe("[EELSdb] 25 submissions waiting for review");
    expect(r.html).toContain("Spectrum 20<");
    expect(r.html).not.toContain("Spectrum 21<");
    expect(r.html).toContain("And 5 more on the moderation page.");
    expect(r.text).toContain("- and 5 more");
  });
});

describe("review reminder settings", () => {
  const SITE = "https://eelsdb.eu";
  const post = (path: string, cookie: string, body: Record<string, string>) =>
    exports.default.fetch(`${SITE}${path}`, { method: "POST", redirect: "manual", headers: { Cookie: cookie, Origin: SITE, "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(body).toString() });
  const page = (path: string, cookie: string) => exports.default.fetch(`${SITE}${path}`, { headers: { Cookie: cookie } }).then((r) => r.text());
  const MOD = { id: 9918201, display_name: "Pause Mod", role: "moderator" };
  const ADM = { id: 9918202, display_name: "Rota Admin Two", role: "admin" };
  const USR = { id: 9918203, display_name: "Pause User" };
  const user = (id: number) => db.prepare("SELECT review_reminders, review_paused_until FROM users WHERE id = ?").bind(id).first<any>();
  const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
  afterEach(() =>
    db.batch([
      db.prepare("DELETE FROM admin_actions WHERE admin_id IN (9918201, 9918202, 9918203) OR user_id IN (9918201, 9918202, 9918203)"),
      db.prepare("DELETE FROM users WHERE id IN (9918201, 9918202, 9918203)"),
    ]),
  );

  it("lets moderators pause and resume their own reminders", async () => {
    const mod = await sessionFor(MOD, { email: true });
    expect(await page("/account/settings/profile/", mod)).toContain('name="until"');
    await post("/account/settings/review-reminders/", mod, { until: day(7) });
    expect((await user(MOD.id)).review_paused_until).toBe(day(7));
    expect(await page("/account/settings/profile/", mod)).toContain("Resume now");
    for (const bad of [day(0), day(400), "soon"]) {
      expect((await post("/account/settings/review-reminders/", mod, { until: bad })).headers.get("Location")).toContain("pause-bad");
    }
    await post("/account/settings/review-reminders/", mod, { until: "" });
    expect((await user(MOD.id)).review_paused_until).toBeNull();
    // No admin-only switch for moderators.
    expect(await page("/account/settings/profile/", mod)).not.toContain(`/admin/users/${MOD.id}/review-reminders/`);
  });

  it("is not there for ordinary users", async () => {
    const usr = await sessionFor(USR, { email: true });
    expect(await page("/account/settings/profile/", usr)).not.toContain("h-review-reminders");
    expect((await post("/account/settings/review-reminders/", usr, { until: day(3) })).status).toBe(403);
  });

  it("lets admins take anyone out of the rotation, including themselves", async () => {
    const adm = await sessionFor(ADM, { email: true });
    await sessionFor(MOD, { email: true });
    expect(await page(`/admin/users/${MOD.id}/`, adm)).toContain(`action="/admin/users/${MOD.id}/review-reminders/"`);
    await post(`/admin/users/${MOD.id}/review-reminders/`, adm, { on: "0" });
    expect((await user(MOD.id)).review_reminders).toBe(0);
    expect(sent.at(-1)!).toMatchObject({ to: mail(MOD), text: expect.stringContaining("You no longer get review reminder emails.") });
    expect(await page(`/account/settings/profile/`, adm)).toContain(`action="/admin/users/${ADM.id}/review-reminders/"`);
    await post(`/admin/users/${ADM.id}/review-reminders/`, adm, { on: "0" });
    expect((await user(ADM.id)).review_reminders).toBe(0);
  });
});
