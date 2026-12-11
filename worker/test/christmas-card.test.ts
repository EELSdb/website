import { env, exports } from "cloudflare:workers";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { sent } from "../src/email";
import { setSetting } from "../src/settings";
import { TREE_SIZE, christmasCardData, christmasCardMe, type ChristmasCardMe } from "../src/christmas-card/data";
import { yourYear } from "../src/christmas-card/render";
import { buildChristmasCard, runChristmasCard, sendWaitingCards } from "../src/christmas-card/send";
import { sessionFor } from "./helpers/session";

const SITE = "https://eelsdb.eu";
const YEAR = 2026;
const UNTIL = "2026-12-10";
const MIXED = { id: 9917201, display_name: "Card Mixed" };
const FIRST = { id: 9917202, display_name: "Card First" };
const MOD = { id: 9917203, display_name: "Card Moderator", role: "moderator" };
const PLAIN = { id: 9917204, display_name: "Card Plain" };
const OFF = { id: 9917205, display_name: "Card Off" };
const NO_ADDRESS = { id: 9917206, display_name: "Card No Address" };
const ADMIN = { id: 9917207, display_name: "Card Admin", role: "admin" };
const USERS: { id: number; display_name: string; role?: string }[] = [MIXED, FIRST, MOD, PLAIN, OFF, NO_ADDRESS, ADMIN];
const IDS = USERS.map((u) => u.id);
// [id, owner, published_at]
const SPECTRA: [number, number, string][] = [
  [9917301, MIXED.id, "2025-05-01 10:00:00"],
  [9917302, MIXED.id, "2026-03-01 10:00:00"],
  [9917303, FIRST.id, "2026-06-12 10:00:00"],
  [9917304, OFF.id, "2026-02-01 10:00:00"],
  [9917305, NO_ADDRESS.id, "2026-02-01 10:00:00"],
  [9917306, PLAIN.id, "2026-04-01 10:00:00"],
];
const SPECTRUM_IDS = SPECTRA.map(([id]) => id);

const db = env.DB;
const reset = async () => {
  await db.batch([
    db.prepare("DELETE FROM christmas_cards"),
    db.prepare("DELETE FROM site_settings WHERE key = 'christmas_card_enabled'"),
    db.prepare("DELETE FROM usage_daily WHERE day LIKE '2026-%' OR day LIKE '2019-%'"),
    db.prepare(`DELETE FROM submissions WHERE spectrum_id IN (${SPECTRUM_IDS.join(",")})`),
    db.prepare(`DELETE FROM spectra WHERE id IN (${SPECTRUM_IDS.join(",")})`),
    db.prepare(`DELETE FROM users WHERE id IN (${IDS.join(",")})`),
  ]);
};

async function setUp() {
  await db.batch([
    ...USERS.map((u) => db.prepare("INSERT INTO users (id, display_name, role, christmas_card) VALUES (?, ?, ?, ?)").bind(u.id, u.display_name, u.role ?? "user", u === OFF ? 0 : 1)),
    ...USERS.filter((u) => u !== NO_ADDRESS).map((u) => db.prepare("INSERT INTO user_emails (user_id, email, verified, is_primary) VALUES (?, ?, 1, 1)").bind(u.id, `u${u.id}@example.invalid`)),
    ...SPECTRA.map(([id, owner, at]) =>
      db.prepare("INSERT INTO spectra (id, slug, status, title, type, formula, owner_id, published_at) VALUES (?, ?, 'published', ?, 'coreloss', 'BN', ?, ?)").bind(id, `card-test-${id}`, `Card test ${id}`, owner, at),
    ),
    // PLAIN's spectrum is still waiting, so PLAIN has nothing published.
    db.prepare("UPDATE spectra SET status = 'pending' WHERE id = 9917306"),
    db.prepare("INSERT INTO spectrum_edges (spectrum_id, element, edge, position) VALUES (9917303, 'B', 'K', 0), (9917303, 'N', 'K', 1)"),
    db.prepare("INSERT INTO submissions (spectrum_id, submitted_by, status, decided_at, decided_by) VALUES (9917302, ?, 'approved', '2026-03-01 09:00:00', ?)").bind(MIXED.id, MOD.id),
    db.prepare("INSERT INTO submissions (spectrum_id, submitted_by, status, decided_at, decided_by) VALUES (9917306, ?, 'changes_requested', '2026-04-02 09:00:00', ?)").bind(PLAIN.id, MOD.id),
    db.prepare(
      `INSERT INTO usage_daily (dimension, surface, value, day, n) VALUES
       ('kind', 'view', 'browser', '2026-03-02', 100), ('kind', 'view', 'browser', '2026-10-14', 300), ('kind', 'view', 'browser', '2026-12-09', 50),
       ('total', 'download', '', '2026-03-02', 40), ('total', 'v2', '', '2026-03-02', 1000), ('total', 'v1', '', '2026-03-02', 500),
       ('country', 'view', 'DE', '2026-03-02', 60), ('country', 'view', 'other', '2026-03-02', 5), ('country', 'v2', 'FR', '2026-03-02', 30),
       ('spectrum', 'view', '9917301', '2026-03-02', 7), ('spectrum', 'view', '9917302', '2026-03-02', 11), ('spectrum', 'download', '9917302', '2026-03-02', 3),
       ('spectrum', 'view', '9917303', '2026-10-14', 86), ('spectrum', 'download', '9917303', '2026-10-14', 14),
       ('spectrum', 'view', '9917302', '2026-12-10', 999)`,
    ),
  ]);
}

const me = (m: Partial<ChristmasCardMe>): ChristmasCardMe => ({ shared: 0, thisYear: 0, reviewed: 0, approved: 0, views: 10, downloads: 2, first: null, ...m });

describe("Christmas card wording", () => {
  it("says what the person did, then what the numbers cover", () => {
    const say = (m: Partial<ChristmasCardMe>) => {
      const y = yourYear(me(m), YEAR);
      return [...y.lines, y.lead].filter(Boolean).join(" ");
    };
    expect(say({ shared: 666, thisYear: 666 })).toBe("You shared 666 spectra on EELSdb this year. In 2026 they had:");
    expect(say({ shared: 233, thisYear: 42 })).toBe("You shared 42 spectra on EELSdb this year, bringing you to a total of 233. In 2026 your spectra had:");
    expect(say({ shared: 12 })).toBe("You have shared 12 spectra on EELSdb. In 2026 they had:");
    expect(say({ shared: 1 })).toBe("You have shared 1 spectrum on EELSdb. In 2026 they had:");
    expect(say({ shared: 1, thisYear: 1, first: { slug: "x", title: "X", formula: null, phase: "solid", edges: [], views: 1, downloads: 0 } })).toBe("You shared your first spectrum on EELSdb this year.");
    expect(say({ reviewed: 23, approved: 19 })).toBe("This year you reviewed 23 submissions and approved 19. In 2026 the spectra you approved had:");
    expect(say({ reviewed: 2 })).toBe("This year you reviewed 2 submissions.");
    expect(say({ shared: 40, thisYear: 3, reviewed: 1, approved: 1 })).toBe(
      "You shared 3 spectra on EELSdb this year, bringing you to a total of 40. You also reviewed 1 submission and approved 1. In 2026 your spectra had:",
    );
    expect(say({ shared: 12, views: null, downloads: null })).toBe("You have shared 12 spectra on EELSdb.");
    expect(say({})).toBe("");
  });
});

describe("Christmas card data", () => {
  beforeEach(async () => {
    await reset();
    await setUp();
  });
  afterAll(reset);

  it("counts the site's year up to the day it is built", async () => {
    const d = await christmasCardData(db, YEAR, UNTIL);
    expect(d.tree).toHaveLength(TREE_SIZE);
    expect(d.spectra).toBeGreaterThanOrEqual(666 + 4);
    expect(d.usage).toEqual({ views: 450, downloads: 40, countries: 2, api: 1500, busiest: { day: "2026-10-14", n: 300 }, months: [0, 0, 100, 0, 0, 0, 0, 0, 0, 300, 0] });
    expect(d.top).toMatchObject({ slug: "card-test-9917303", isNew: true, views: 86 });
  });

  it("leaves usage out of a year without it, and keeps a full tree in a year without new spectra", async () => {
    const d = await christmasCardData(db, 2019, "2019-12-10");
    expect(d.spectra).toBe(0);
    expect(d.firstEdges).toEqual([]);
    expect(d.usage).toBeNull();
    expect(d.top).toBeNull();
    expect(d.tree).toHaveLength(TREE_SIZE);
  });

  it("counts each person's spectra, reviews and usage", async () => {
    const m = await christmasCardMe(db, YEAR, UNTIL, [MIXED.id, FIRST.id, MOD.id], true);
    expect(m.get(MIXED.id)).toEqual({ shared: 2, thisYear: 1, reviewed: 0, approved: 0, views: 18, downloads: 3, first: null });
    expect(m.get(FIRST.id)).toMatchObject({ shared: 1, thisYear: 1, views: 86, first: { slug: "card-test-9917303", edges: [{ element: "B", edge: "K" }, { element: "N", edge: "K" }], views: 86, downloads: 14 } });
    expect(m.get(MOD.id)).toEqual({ shared: 0, thisYear: 0, reviewed: 2, approved: 1, views: 11, downloads: 3, first: null });
  });
});

describe("Christmas card sending", () => {
  beforeEach(async () => {
    await reset();
    await setUp();
  });
  afterAll(reset);
  afterEach(() => db.prepare("DELETE FROM rate_events WHERE kind = 'email_sent'").run());

  const recipients = async () =>
    (await db.prepare("SELECT user_id FROM christmas_card_sends WHERE year = ? ORDER BY user_id").bind(YEAR).all<{ user_id: number }>()).results.map((r) => r.user_id).filter((id) => IDS.includes(id));

  it("builds once, for contributors and staff who have it on and an address", async () => {
    expect(await buildChristmasCard(db, YEAR, UNTIL)).toBe(true);
    expect(await buildChristmasCard(db, YEAR, UNTIL)).toBe(false);
    expect(await recipients()).toEqual([MIXED.id, FIRST.id, MOD.id, ADMIN.id]);
    const tokens = await db.prepare(`SELECT COUNT(christmas_card_token) AS n FROM users WHERE id IN (${IDS.join(",")})`).first<number>("n");
    expect(tokens).toBe(4);
  });

  it("only builds on 10 December, and not while switched off", async () => {
    for (const day of ["2026-11-30", "2026-12-09", "2026-12-11", "2027-01-10"]) await runChristmasCard(env, new Date(`${day}T03:17:00Z`));
    expect(await db.prepare("SELECT COUNT(*) AS n FROM christmas_cards").first("n")).toBe(0);
    await setSetting(db, "christmas_card_enabled", "0", ADMIN.id);
    await runChristmasCard(env, new Date("2026-12-10T03:17:00Z"));
    expect(await db.prepare("SELECT COUNT(*) AS n FROM christmas_cards").first("n")).toBe(0);
    await setSetting(db, "christmas_card_enabled", "1", ADMIN.id);
    const before = sent.length;
    await runChristmasCard(env, new Date("2026-12-10T03:17:00Z"));
    const mails = sent.slice(before).filter((m) => IDS.some((id) => m.to === `u${id}@example.invalid`));
    expect(mails.map((m) => m.to).sort()).toEqual([MIXED, FIRST, MOD, ADMIN].map((u) => `u${u.id}@example.invalid`).sort());
    const mixed = mails.find((m) => m.to === `u${MIXED.id}@example.invalid`)!;
    expect(mixed.subject).toBe("Merry Christmas from EELSdb");
    expect(mixed.text).toContain("You shared 1 spectrum on EELSdb this year, bringing you to a total of 2. In 2026 your spectra had:");
    expect(mixed.text).toContain("18 views, 3 downloads");
    expect(mixed.html).toContain("Merry Christmas");
    expect(mixed.headers?.["List-Unsubscribe"]).toMatch(new RegExp(`^<${SITE}/christmas-card/unsubscribe/[0-9a-f]{32}/>$`));
    expect(mixed.headers?.["List-Unsubscribe-Post"]).toBe("List-Unsubscribe=One-Click");
    expect(await sendWaitingCards(env, YEAR)).toBe(0);
  });

  it("skips people who turned it off after it was built", async () => {
    await buildChristmasCard(db, YEAR, UNTIL);
    await db.prepare("UPDATE users SET christmas_card = 0 WHERE id = ?").bind(FIRST.id).run();
    const before = sent.length;
    await sendWaitingCards(env, YEAR);
    expect(sent.slice(before).some((m) => m.to === `u${FIRST.id}@example.invalid`)).toBe(false);
    expect(await recipients()).not.toContain(FIRST.id);
  });

  it("turns the card off from the unsubscribe link, and on and off in settings", async () => {
    await buildChristmasCard(db, YEAR, UNTIL);
    const token = await db.prepare("SELECT christmas_card_token FROM users WHERE id = ?").bind(MIXED.id).first<string>("christmas_card_token");
    const link = `${SITE}/christmas-card/unsubscribe/${token}/`;
    const page = await (await exports.default.fetch(link)).text();
    expect(page).toContain("Stop Christmas emails");
    expect(page).toContain('href="/account/settings/emails/"');
    expect((await exports.default.fetch(link, { method: "POST" })).status).toBe(200);
    expect(await db.prepare("SELECT christmas_card FROM users WHERE id = ?").bind(MIXED.id).first("christmas_card")).toBe(0);

    const cookie = await sessionFor(MIXED);
    expect(await (await exports.default.fetch(`${SITE}/account/settings/emails/`, { headers: { Cookie: cookie } })).text()).toContain('id="christmas-card"');
    const res = await exports.default.fetch(`${SITE}/account/christmas-card/`, {
      method: "POST",
      redirect: "manual",
      headers: { Cookie: cookie, Origin: SITE, "Content-Type": "application/x-www-form-urlencoded" },
      body: "on=0&on=1",
    });
    expect(res.status).toBe(302);
    expect(await db.prepare("SELECT christmas_card FROM users WHERE id = ?").bind(MIXED.id).first("christmas_card")).toBe(1);
    expect(await (await exports.default.fetch(`${SITE}/account/settings/emails/`, { headers: { Cookie: await sessionFor(PLAIN) } })).text()).not.toContain('id="christmas-card"');
  });

  it("lets admins pick any account, flags who gets no card, and previews or emails a card", async () => {
    const get = (path: string, cookie: string) => exports.default.fetch(`${SITE}${path}`, { headers: { Cookie: cookie } });
    expect((await get("/admin/christmas-card/preview/", await sessionFor(MOD))).status).toBe(403);
    const cookie = await sessionFor(ADMIN);
    const page = await (await get("/admin/email-summaries/", cookie)).text();
    expect(page).toContain(`name="account" id="cc-account" value="${ADMIN.id}"`);
    const people = JSON.parse(page.match(/id="cc-people">(.*?)<\/script>/)![1]) as { id: number; gets: boolean }[];
    expect(people.find((p) => p.id === FIRST.id)?.gets).toBe(true);
    expect(people.find((p) => p.id === PLAIN.id)?.gets).toBe(false);
    const preview = await (await get(`/admin/christmas-card/preview/?account=${FIRST.id}`, cookie)).text();
    expect(preview).toContain("You shared your first spectrum on EELSdb this year.");
    expect(preview).toContain(`${SITE}/og/email-summaries/plot/card-test-9917303.png`);
    const before = sent.length;
    const res = await exports.default.fetch(`${SITE}/admin/christmas-card/test/`, {
      method: "POST",
      redirect: "manual",
      headers: { Cookie: cookie, Origin: SITE, "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ account: String(FIRST.id) }).toString(),
    });
    expect(res.headers.get("Location")).toBe("/admin/email-summaries/?notice=christmas-sent#christmas-card");
    const mails = sent.slice(before);
    expect(mails.map((m) => [m.to, m.subject])).toEqual([[`u${ADMIN.id}@example.invalid`, "[Test] Merry Christmas from EELSdb"]]);
    expect(mails[0].text).toContain("You shared your first spectrum on EELSdb this year.");
  });
});
