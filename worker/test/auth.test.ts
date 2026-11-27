import { env, exports } from "cloudflare:workers";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createUserForIdentity, sha256, syncEmails } from "../src/auth";
import { sent } from "../src/email";
import { createIfWelcomed } from "./helpers/welcome";

const SITE = "https://eelsdb.eu";
const go = (path: string, init: RequestInit = {}) => exports.default.fetch(`${SITE}${path}`, { redirect: "manual", ...init });
const cookieOf = (res: Response, name: string) =>
  res.headers.getSetCookie().map((c) => c.split(";")[0]).find((c) => c.startsWith(`${name}=`) && c.length > name.length + 1);
const post = (path: string, cookie: string, body?: Record<string, string>) =>
  go(path, {
    method: "POST",
    headers: { Cookie: cookie, Origin: SITE, "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(body ?? {}).toString(),
  });

/** Stubs the provider's token and profile endpoints, runs the whole redirect flow, returns the session cookie. */
async function signIn(provider: "github" | "google" | "orcid", profile: Record<string, any>) {
  vi.stubGlobal("fetch", async (url: string) => {
    const u = String(url);
    if (u.includes("token")) return Response.json({ access_token: "tok", orcid: profile.orcid, name: profile.name });
    if (u.endsWith("/user/emails")) return Response.json(profile.emails ?? []);
    return Response.json(profile);
  });
  const start = await go(`/auth/${provider}/start?next=/spectra/`);
  expect(start.status).toBe(302);
  const authorize = new URL(start.headers.get("location")!);
  const state = authorize.searchParams.get("state")!;
  const callback = await createIfWelcomed(await go(`/auth/${provider}/callback?code=abc&state=${state}`, { headers: { Cookie: cookieOf(start, "eelsdb_oauth")! } }));
  // A new account with no confirmed address from the service passes the email step on the way.
  expect(["/spectra/", "/account/welcome/email/?next=%2Fspectra%2F"]).toContain(callback.headers.get("location"));
  return cookieOf(callback, "eelsdb_session")!;
}

afterEach(() => vi.unstubAllGlobals());

describe("sign-in", () => {
  it("lists the configured providers", async () => {
    const html = await (await go("/login/")).text();
    for (const label of ["ORCID", "Google", "GitHub"]) expect(html).toContain(`Continue with ${label}`);
  });

  it("creates an account and a session with GitHub, then signs out", async () => {
    const cookie = await signIn("github", { id: 101, login: "octo", name: "Octo Cat", emails: [{ email: "o@x.org", primary: true, verified: true }] });
    const page = await go("/account/", { headers: { Cookie: cookie } });
    expect(page.status).toBe(200);
    expect(await page.text()).toContain("Octo Cat");

    expect((await go("/logout/", { method: "POST", headers: { Cookie: cookie, Origin: "https://evil.example" } })).status).toBe(403);
    expect((await post("/logout/", cookie)).status).toBe(302);
    expect((await go("/account/", { headers: { Cookie: cookie } })).headers.get("location")).toBe("/login/?next=%2Faccount%2F");
  });

  it("signs in to the same account the second time", async () => {
    const profile = { sub: "g-1", name: "Gee", email: "gee@x.org", email_verified: true };
    await signIn("google", profile);
    await signIn("google", profile);
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM identities WHERE subject = 'g-1'").first("n")).toBe(1);
  });

  it("links a migrated account by verified email only", async () => {
    await env.DB.prepare("INSERT INTO users (id, display_name, legacy_email) VALUES (9000001, 'Old User', 'Old@Lab.org')").run();
    await signIn("google", { sub: "g-unverified", name: "X", email: "old@lab.org", email_verified: false });
    expect(await env.DB.prepare("SELECT user_id FROM identities WHERE subject = 'g-unverified'").first("user_id")).not.toBe(9000001);
    await signIn("google", { sub: "g-verified", name: "X", email: "old@lab.org", email_verified: true });
    expect(await env.DB.prepare("SELECT user_id FROM identities WHERE subject = 'g-verified'").first("user_id")).toBe(9000001);
  });

  it("rejects a callback with the wrong state", async () => {
    const start = await go("/auth/orcid/start");
    const res = await go("/auth/orcid/callback?code=abc&state=wrong", { headers: { Cookie: cookieOf(start, "eelsdb_oauth")! } });
    expect(res.headers.get("location")).toBe("/login/?error=state");
  });

  it("only redirects to paths on this site after sign-in", async () => {
    const start = await go("/auth/github/start?next=//evil.example/");
    expect(decodeURIComponent(cookieOf(start, "eelsdb_oauth")!)).toMatch(/\|\/account\/$/);
  });
});

describe("favourites", () => {
  it("toggles from the spectrum page and shows on the account page", async () => {
    const cookie = await signIn("github", { id: 202, login: "fav", name: "Fav Person" });
    await post("/favourites/22236/", cookie);
    expect(await (await go("/account/", { headers: { Cookie: cookie } })).text()).toContain("MLC Nanotube (Y,La)S-TaS2");
    expect(await (await go("/spectra/mlc-nanotube-ylas-tas2/", { headers: { Cookie: cookie } })).text()).toContain('aria-pressed="true"');
    await post("/favourites/22236/", cookie);
    expect(await (await go("/account/", { headers: { Cookie: cookie } })).text()).not.toContain("MLC Nanotube (Y,La)S-TaS2");
  });

  it("needs a signed-in user", async () => {
    expect((await go("/favourites/22236/", { method: "POST", headers: { Origin: SITE } })).status).toBe(302);
  });
});

describe("adding the address of a migrated account", () => {
  it("merges that account, with its favourites and spectra, once the address is confirmed", async () => {
    await env.DB.batch([
      env.DB.prepare("INSERT INTO users (id, display_name, legacy_email, slug) VALUES (8000002, 'Legacy Person', 'legacy@lab.org', 'legacy')"),
      env.DB.prepare("INSERT INTO favourites (user_id, spectrum_id) VALUES (8000002, 22237)"),
    ]);
    const cookie = await signIn("orcid", { orcid: "0000-0002-1825-0097", name: "Legacy Person" });
    await post("/account/settings/emails/", cookie, { email: "LEGACY@lab.org" });
    expect(sent.at(-1)!.to).toBe("legacy@lab.org");
    const path = new URL(sent.at(-1)!.text.match(/https?:\/\/\S+/)![0]).pathname;
    expect((await go(path, { headers: { Cookie: cookie } })).headers.get("location")).toContain("notice=verified-merged");
    expect(await env.DB.prepare("SELECT 1 FROM users WHERE id = 8000002").first()).toBeNull();
    const page = await (await go("/account/", { headers: { Cookie: cookie } })).text();
    expect(page).toContain("MLC Nanotube (Y0.6La0.4)S-TaS2");
  });
});

describe("avatar", () => {
  it("links the sign-in email's Gravatar by hash and never shows the email", async () => {
    await env.DB.prepare("INSERT INTO users (id, display_name, use_gravatar) VALUES (9101, 'Ada Avatar', 1)").run();
    await env.DB.prepare("INSERT INTO identities (user_id, provider, subject, email, email_verified) VALUES (9101, 'github', 'ada-9101', ' Ada@Example.org ', 1)").run();
    await syncEmails(env.DB, 9101);
    const token = crypto.randomUUID();
    await env.DB.prepare("INSERT INTO sessions (id, user_id, expires_at) VALUES (?, 9101, ?)")
      .bind(await sha256(token), new Date(Date.now() + 86400_000).toISOString())
      .run();
    const html = await (await go("/", { headers: { Cookie: `eelsdb_session=${token}` } })).text();
    expect(html).toContain(`https://gravatar.com/avatar/${await sha256("ada@example.org")}?s=64&amp;d=blank`);
    expect(html.toLowerCase()).not.toContain("ada@example.org");
  });

  it("makes new accounts from a sign-in service with Gravatar on", async () => {
    const id = await createUserForIdentity(env.DB, { provider: "github", subject: `new-${crypto.randomUUID()}`, name: "New Person", email: null, emailVerified: false });
    expect(await env.DB.prepare("SELECT use_gravatar FROM users WHERE id = ?").bind(id).first("use_gravatar")).toBe(1);
  });

  it("never looks up Gravatar for an address that is not confirmed", async () => {
    await env.DB.prepare("INSERT INTO users (id, display_name, slug, use_gravatar, job_title) VALUES (9102, 'Una Confirmed', 'una-confirmed', 1, 'Microscopist')").run();
    await env.DB.prepare("INSERT INTO user_emails (user_id, email, verified, is_primary) VALUES (9102, 'someone-else@example.org', 0, 1)").run();
    const token = crypto.randomUUID();
    await env.DB.prepare("INSERT INTO sessions (id, user_id, expires_at) VALUES (?, 9102, ?)")
      .bind(await sha256(token), new Date(Date.now() + 86400_000).toISOString())
      .run();
    const hash = await sha256("someone-else@example.org");
    expect(await (await go("/", { headers: { Cookie: `eelsdb_session=${token}` } })).text()).not.toContain(hash);
    expect(await (await go("/author/una-confirmed/")).text()).not.toContain(hash);
  });
});
