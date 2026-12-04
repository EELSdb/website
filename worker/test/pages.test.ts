import { env, exports } from "cloudflare:workers";
import { describe, expect, it, vi } from "vitest";
import { htmlToMarkdown } from "../src/pages/markdown";
import { xdiEdge } from "../src/pages/download";
import { sessionFor } from "./helpers/session";
import { ABOUT_NAV } from "../src/nav";

const page = async (path: string) => {
  const res = await exports.default.fetch(`https://eelsdb.eu${path}`, { redirect: "manual" });
  return { status: res.status, html: await res.text(), res };
};
const rows = (html: string) => (html.match(/<tbody>([\s\S]*?)<\/tbody>/)?.[1].match(/<tr>/g) ?? []).length;

describe("pages", () => {
  it("old addresses of moved pages redirect there", async () => {
    const moved: Record<string, string> = {
      "/about/": "/docs/about/",
      "/citation/": "/docs/about/citation/",
      "/logo/": "/docs/about/logo/",
      "/logo": "/docs/about/logo/",
      "/brand/": "/docs/about/logo/",
      "/api/": "/docs/api/v1/",
      "/api/v2/": "/docs/api/v2/",
      "/links/": "/docs/about/related/",
      "/mailing-list/": "/email-summaries/",
    };
    for (const [from, to] of Object.entries(moved)) {
      const r = await page(from);
      expect(r.status, from).toBe(301);
      expect(r.res.headers.get("location")).toBe(to);
    }
  });

  it("moderators page lists admins and moderators in separate groups, without private details", async () => {
    await env.DB.batch([
      env.DB.prepare("INSERT INTO users (id, display_name, role, slug, use_gravatar) VALUES (6400001, 'Public Mod', 'moderator', 'public-mod', 1)"),
      env.DB.prepare("INSERT INTO user_emails (user_id, email, verified, is_primary) VALUES (6400001, 'public-mod@example.org', 1, 1)"),
      env.DB.prepare("INSERT INTO users (id, display_name, role, use_gravatar) VALUES (6400002, 'Quiet Admin', 'admin', 0)"),
      env.DB.prepare("INSERT INTO users (id, display_name, role, slug, use_gravatar, affiliation) VALUES (6400003, 'Plain User', 'user', 'plain-user', 1, 'Plain Lab')"),
    ]);
    const { status, html } = await page("/moderators/");
    expect(status).toBe(200);
    expect(html).toContain('href="/contact/"');
    const admins = html.slice(html.indexOf('id="h-admin"'), html.indexOf('id="h-moderator"'));
    const mods = html.slice(html.indexOf('id="h-moderator"'));
    // An admin without a username gets one, so every name links to a page.
    expect(admins).toMatch(/<a class="by" href="\/author\/quiet-admin\/">[\s\S]*?Quiet Admin<\/span><\/a>/);
    expect(admins).not.toContain("Public Mod");
    expect(mods).toMatch(/<a class="by" href="\/author\/public-mod\/">[\s\S]*?Public Mod<\/span><\/a>/);
    expect(mods).not.toContain("Quiet Admin");
    expect(html).toContain("gravatar.com/avatar/");
    expect(html).not.toContain("Plain User");
    expect(html).not.toContain("example.org");

    // Staff pages exist even with no spectra and a private profile, showing only what the list shows.
    const admin = await page("/author/quiet-admin/");
    expect(admin.status).toBe(200);
    expect(admin.html).toMatch(/<h1 class="profile-name">Quiet Admin<span class="chip role-badge"[^>]*>Administrator<\/span><\/h1>/);
    expect(admin.html).not.toContain("Administrator of the EELS Data Base ·");
    expect(admin.html).not.toContain("gravatar.com/avatar/");
    expect((await page("/author/quiet-admin.md")).html).toContain("Administrator of the EELS Data Base.");
    expect((await page("/author/plain-user/")).status).toBe(200);
    await env.DB.prepare("INSERT INTO users (id, display_name, role, slug, use_gravatar) VALUES (6400004, 'Hidden User', 'user', 'hidden-user', 0)").run();
    expect((await page("/author/hidden-user/")).status).toBe(404);
  });

  it("header has a burger button that controls the menu panel", async () => {
    const { html } = await page("/moderators/");
    const button = html.match(/<button class="menu-toggle"[^>]*>/)?.[0] ?? "";
    expect(button).toContain('aria-expanded="false"');
    const id = button.match(/aria-controls="([^"]+)"/)?.[1];
    expect(id).toBeTruthy();
    expect(html).toMatch(new RegExp(`<div class="menu" id="${id}">[\\s\\S]*?class="nav-search"[\\s\\S]*?class="theme-toggle wide"[\\s\\S]*?href="/docs/about/"[\\s\\S]*?Sign in[\\s\\S]*?class="theme-toggle narrow"`));
  });

  it("About is a disclosure menu, marked current on the Moderators page", async () => {
    for (const path of ["/moderators/"]) {
      const { html } = await page(path);
      const button = html.match(/<button[^>]*class="drop-toggle[^"]*"[^>]*>/)?.[0] ?? "";
      expect(button, path).toContain("current");
      expect(button).toContain('aria-expanded="false"');
      const id = button.match(/aria-controls="([^"]+)"/)?.[1];
      expect(html).toMatch(new RegExp(`<ul class="drop-panel" id="${id}">(<li><a href="[^"]+"[^>]*>[^<]+</a></li>){${ABOUT_NAV.length}}</ul>`));
      expect(html).toContain(`<li><a href="${path}" aria-current="page">`);
    }
    const browse = (await page("/spectra/")).html;
    expect(browse).toMatch(/<button[^>]*class="drop-toggle"/);
  });

  it("names the specimen above its formula and labels the original file by type", async () => {
    const s = await env.DB.prepare("SELECT slug, title FROM spectra WHERE id = 30417").first<any>();
    const { html } = await page(`/spectra/${s.slug}/`);
    const title = s.title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/&/g, "&(?:amp;)?");
    expect(html).toMatch(new RegExp(`<dt>Name</dt>\\s*<dd>${title}</dd>\\s*<dt>Formula</dt>`));
    expect(html).toContain("Original file (.os)");
  });

  it("welcomes spectroscopists on the home page", async () => {
    const { html } = await page("/");
    expect(html).toContain("shared by spectroscopists, microscopists and spectromicroscopists");
  });

  it("home shows live counts", async () => {
    const { status, html } = await page("/");
    expect(status).toBe(200);
    expect(html).toMatch(/^<!doctype html>/);
    expect(html).toContain("956 spectra from 42 contributors, shared since 2005.");
    expect(html).toContain('aria-label="Oxygen: 508 spectra"');
  });

  it("browse filters, sorts and pages through the query string", async () => {
    const all = await page("/spectra/");
    expect(all.html).toContain("956 spectra");
    expect(rows(all.html)).toBe(50);
    expect(all.html).toContain('href="/spectra/?page=2"');

    const lowloss = await page("/spectra/?type=lowloss&element=Al");
    expect(lowloss.html).toMatch(/\d+ spectra|1 spectrum/);
    expect(lowloss.html).toContain('<select id="f-element" name="element" multiple=""');
    expect(lowloss.html).toMatch(/<option value="Al" selected="" data-name="Aluminium" data-count="\d+">Al · Aluminium \(\d+\)<\/option>/);
    expect(lowloss.html).toMatch(/<option value="O" data-name="Oxygen"/);

    const count = async (q: string) => Number((await page(`/spectra/?${q}`)).html.match(/role="status">(\d+) spectr/)?.[1]);
    const oLow = await count("element=O&type=lowloss");
    const oXas = await count("element=O&type=xrayabs");
    expect(oLow).toBeGreaterThan(0);
    expect(oXas).toBeGreaterThan(0);
    const both = await page("/spectra/?element=O&type=lowloss&type=xrayabs");
    expect(both.html).toContain(`${oLow + oXas} spectra`);
    expect(both.html).toContain('name="type" value="lowloss" checked=""');
    expect(both.html).toContain('name="type" value="xrayabs" checked=""');
    expect(both.html).not.toContain('name="type" value="coreloss" checked=""');
    // Links from before the browse page used API v2 names still work.
    expect(await count("element[]=O&type[]=lowloss")).toBe(oLow);

    const sorted = await page("/spectra/?sort=title&order=desc");
    expect(sorted.html).toContain('aria-sort="descending"');

    const none = await page("/spectra/?formula=NoSuchFormula");
    expect(none.html).toContain("No spectra match these filters");

    const bad = await page("/spectra/?element=Qq&type=lowloss");
    expect(bad.html).toContain("left out: element");
    expect(bad.html).toContain(`${await count("type=lowloss")} spectra`);
  });

  it("browse and API v2 filter the same way", async () => {
    const search = "element=O&type=lowloss&min_energy_ev=0&sort=title";
    const api = await (await exports.default.fetch(`https://api.eelsdb.eu/v2/spectra?${search}&per_page=50`)).json<any>();
    const { html } = await page(`/spectra/?${search}`);
    expect(html).toContain(`${api.total} spectr`);
    const slugs = [...html.matchAll(/<td class="material">\s*<a href="\/spectra\/([^/]+)\/"/g)].map((m) => m[1]);
    expect(slugs).toEqual(api.results.map((r: any) => r.slug));
  });

  it("browse filters by keyword, ignoring case", async () => {
    const { id } = (await env.DB.prepare("SELECT id FROM spectra WHERE slug = 'diamond'").first<{ id: number }>())!;
    await env.DB.prepare("INSERT OR IGNORE INTO spectrum_keywords (spectrum_id, keyword, position) VALUES (?, 'Test Keyword', 9)").bind(id).run();
    const { html } = await page("/spectra/?keyword=test%20keyword");
    expect(html).toContain("1 spectrum");
    expect(html).toContain('href="/spectra/diamond/"');
    expect(html).toContain("keyword: test keyword ×");
    expect(html).toMatch(/<option value="Test Keyword" selected="" data-count="1">/);
    const spectrum = await page("/spectra/diamond/");
    expect(spectrum.html).toContain('href="/spectra/?keyword=Test%20Keyword"');
  });

  it("suggests spectra for the associated-spectra type-ahead", async () => {
    const get = async (q: string, cookie?: string) =>
      (await exports.default.fetch(`https://eelsdb.eu/search/spectra.json?${q}`, { headers: cookie ? { Cookie: cookie } : {} })).json<any[]>();
    expect((await get("q=graph")).map((s) => s.slug)).toContain("graphite");
    expect((await get("slug=graphite&slug=diamond")).map((s) => s.slug).sort()).toEqual(["diamond", "graphite"]);
    expect(await get("q=")).toEqual([]);
    const cookie = await sessionFor({ id: 6000099, display_name: "Suggest Owner" });
    await env.DB.prepare("INSERT INTO spectra (slug, status, title, type, owner_id) VALUES ('my-pending-zz', 'pending', 'Zzpending', 'coreloss', 6000099)").run();
    expect((await get("q=Zzpending")).length).toBe(0);
    expect((await get("q=Zzpending", cookie))[0]).toMatchObject({ slug: "my-pending-zz", status: "pending" });
  });

  it("suggests spectra to compare: overlapping the energy range, those sharing an element first", async () => {
    const get = async (q: string) => (await exports.default.fetch(`https://eelsdb.eu/search/spectra.json?${q}`)).json<any[]>();
    const ref = (await env.DB.prepare("SELECT min_energy_ev AS lo, max_energy_ev AS hi FROM spectra WHERE slug = 'graphite'").first<any>())!;
    const suggested = await get("overlaps=graphite");
    expect(suggested.length).toBeGreaterThan(0);
    expect(suggested.map((s) => s.slug)).not.toContain("graphite");
    for (const s of suggested) expect(s.min_energy_ev < ref.hi && s.max_energy_ev > ref.lo).toBe(true);
    const carbon = await env.DB.prepare("SELECT 1 FROM spectrum_elements e JOIN spectra s ON s.id = e.spectrum_id WHERE s.slug = ? AND e.element = 'C'");
    expect(await carbon.bind(suggested[0].slug).first()).not.toBeNull();
    expect((await get("overlaps=graphite&q=diamond")).map((s) => s.slug)).toContain("diamond");
    expect(await get("overlaps=no-such-spectrum")).toEqual([]);
  });

  it("browse rows lead with a thumbnail built from the spectrum file", async () => {
    const { id, key } = (await env.DB.prepare(
      "SELECT s.id, f.r2_key AS key FROM spectra s JOIN files f ON f.spectrum_id = s.id WHERE s.slug = 'graphite' LIMIT 1",
    ).first<{ id: number; key: string }>())!;
    await env.FILES.put(key, Array.from({ length: 400 }, (_, i) => `${270 + i * 0.5}\t${i < 30 ? 10 : 100 - i / 10}`).join("\n"));
    const { html } = await page("/spectra/?q=graphite");
    expect(html).toMatch(/<a href="\/spectra\/graphite\/" tabindex="-1" aria-hidden="true"><svg class="spark"[^>]*><line class="edge"/);
    expect(html).toContain('<span class="edge-chip">C\u00a0K</span>');
    expect(html).toMatch(/<span class="conditions">\d+ kV<\/span>/);
    await vi.waitFor(async () => expect(await env.DB.prepare("SELECT preview_key FROM spectra WHERE id = ?").bind(id).first("preview_key")).toBe(key));
  });

  it("browse keeps the author and energy fields filled from the URL", async () => {
    const { html } = await page("/spectra/?author=Sigle&min_energy_ev=400&max_energy_ev=800&covers_ev=500&max_resolution_ev=1");
    expect(html).toContain('<input type="text" id="f-author" name="author" value="Sigle" list="f-author-list"');
    expect(html).toMatch(/<datalist id="f-author-list"><option value="[^"]+" data-count="\d+" label="\d+ spectra">/);
    expect(html).toMatch(/<option value="Wilfried Sigle" data-count="(\d+)"/);
    for (const [name, value] of [["min_energy_ev", "400"], ["max_energy_ev", "800"], ["covers_ev", "500"], ["max_resolution_ev", "1"]]) {
      expect(html).toContain(`name="${name}" value="${value}"`);
    }
  });

  it("browse compares resolution exactly", async () => {
    const { html } = await page("/spectra/?max_resolution_ev=0.5");
    expect(html).toContain(">0.3 eV<");
    expect(html).not.toContain(">0.9 eV<");
  });

  it("converts a spectrum's data to MSA, CSV and JSON", async () => {
    await env.FILES.put("wp-content/uploads/2023/10/Y20.txt", "Energy Counts\n100.0 5\n100.5 7\n101.0 6\n");
    const get = (f: string) => exports.default.fetch(`https://eelsdb.eu/spectra/mlc-nanotube-ylas-tas2/download/${f}`);
    const csv = await get("csv");
    expect(csv.headers.get("content-type")).toBe("text/csv; charset=utf-8");
    expect(csv.headers.get("content-disposition")).toContain('filename="mlc-nanotube-ylas-tas2.csv"');
    const rows = (await csv.text()).trim().split("\n");
    expect(rows[0]).toMatch(/^energy_ev,/);
    const msa = await (await get("msa")).text();
    expect(msa).toContain("#FORMAT      : EMSA/MAS Spectral Data File");
    expect(msa).toContain(`#NPOINTS     : ${rows.length - 1}`);
    const json = await (await get("json")).json<any>();
    expect(json.data.energy_ev).toHaveLength(rows.length - 1);
    expect(json.title).toBeTruthy();
    await env.FILES.put("files/22236/mlc-nanotube-ylas-tas2.hspy", "HDF5 bytes");
    const hspy = await get("hspy");
    expect(hspy.headers.get("content-type")).toBe("application/x-hdf5");
    expect(hspy.headers.get("content-disposition")).toContain('filename="mlc-nanotube-ylas-tas2.hspy"');
    expect(await hspy.text()).toBe("HDF5 bytes");
    expect((await get("xlsx")).status).toBe(404);
    expect((await exports.default.fetch("https://eelsdb.eu/spectra/no-such-spectrum/download/csv")).status).toBe(404);
    const html = await (await page("/spectra/mlc-nanotube-ylas-tas2/")).html;
    expect(html).toContain('name="download-format" value="/spectra/mlc-nanotube-ylas-tas2/download/msa"');
    expect(html).toContain('name="export-format" value="svg"');
    expect(html).toContain('value="/spectra/mlc-nanotube-ylas-tas2/download/hspy"');
    expect(html).toContain("https://eelsdb.eu/spectra/mlc-nanotube-ylas-tas2/download/hspy");
    expect(html).not.toContain('signal_type');
    expect(html).not.toContain('id="download-versions"');
  });

  it("warns that oscillator strength is derived, only where a spectrum has it", async () => {
    const note = "Oscillator strength is derived from the measured spectrum";
    const html = (await page("/spectra/alanine-c-k-gas/")).html;
    expect(html.split(note)).toHaveLength(3);
    expect(html).toMatch(/id="os-note" hidden/);
    expect((await page("/spectra/mlc-nanotube-ylas-tas2/")).html).not.toContain(note);
  });

  it("lists other spectra from the contributor with their comments", async () => {
    const id = await env.DB.prepare("SELECT id FROM spectra WHERE slug = 'graphite'").first<number>("id");
    await env.DB.prepare("INSERT INTO files (spectrum_id, role, r2_key, filename, variant, note) VALUES (?, 'variant', 'test/other-1/damaged.msa', 'damaged.msa', 'other_1', 'Same area after 60 s of beam exposure')").bind(id).run();
    const html = (await page("/spectra/graphite/")).html;
    expect(html).toContain("Other spectra from the contributor");
    expect(html).toContain("Same area after 60 s of beam exposure");
    expect(html).toContain(">Other: Same area after 60 s of beam exposure</option>");
    const api = await (await exports.default.fetch(`https://api.eelsdb.eu/v2/spectra/${id}`)).json<any>();
    expect(api.files.find((f: any) => f.variant === "other_1").note).toBe("Same area after 60 s of beam exposure");
    await env.DB.prepare("DELETE FROM files WHERE r2_key = 'test/other-1/damaged.msa'").run();
  });

  it("offers X-ray absorption spectra as XDI in place of the EELS formats", async () => {
    const key = await env.DB.prepare("SELECT r2_key FROM files f JOIN spectra s ON s.id = f.spectrum_id WHERE s.slug = 'alumina-alpha' AND f.role = 'legacy'").first<string>("r2_key");
    await env.FILES.put(key!, "1555 0.0096785\n1555.2 0.0063186\n1555.4 0.0049268\n");
    const res = await exports.default.fetch("https://eelsdb.eu/spectra/alumina-alpha/download/xdi");
    expect(res.headers.get("content-disposition")).toContain('filename="alumina-alpha.xdi"');
    const xdi = await res.text();
    expect(xdi.split("\n").slice(0, 5)).toEqual(["# XDI/1.0 EELSdb/2", "# Column.1: energy eV", "# Column.2: mu", "# Element.symbol: Al", "# Element.edge: K"]);
    expect(xdi).toContain("# EELSdb.url: https://eelsdb.eu/spectra/alumina-alpha/\n");
    expect(xdi).toMatch(/#----\n# energy mu\n1555 0\.0096785\n/);
    const html = await (await page("/spectra/alumina-alpha/")).html;
    expect(html).toContain('value="/spectra/alumina-alpha/download/xdi"');
    expect(html).not.toContain('value="/spectra/alumina-alpha/download/msa"');
    expect((await exports.default.fetch("https://eelsdb.eu/spectra/diamond/download/xdi")).status).toBe(404);
    expect(xdiEdge("L2,3")).toBe("L3");
    expect(xdiEdge("M4,5")).toBe("M5");
    expect(xdiEdge("K")).toBe("K");
  });

  it("shows signed-in viewers the masked address of a migrated uploader until a sign-in is linked", async () => {
    await env.DB.prepare("INSERT INTO users (id, display_name, legacy_email) VALUES (8100001, 'Masked Uploader', 'uploader@lab.org')").run();
    await env.DB.prepare("UPDATE spectra SET owner_id = 8100001 WHERE slug = 'diamond'").run();
    const cookie = await sessionFor({ id: 9910050, display_name: "Viewer" });
    const signedIn = async () => (await exports.default.fetch("https://eelsdb.eu/spectra/diamond/", { headers: { cookie } })).text();
    expect(await signedIn()).toContain("u•••@lab.org");
    expect(await signedIn()).not.toContain("uploader@lab.org");
    expect((await page("/spectra/diamond/")).html).not.toContain("u•••@lab.org");
    await env.DB.prepare("INSERT INTO identities (user_id, provider, subject) VALUES (8100001, 'orcid', '0000-0000-0000-8101')").run();
    expect(await signedIn()).not.toContain("u•••@lab.org");
    await env.DB.prepare("DELETE FROM users WHERE id = 9910050").run();
  });

  it("spectrum page has the plot, metadata and a citation-first download", async () => {
    const { status, html } = await page("/spectra/mlc-nanotube-ylas-tas2/");
    expect(status).toBe(200);
    expect(html).toContain('data-src="/wp-content/uploads/2023/10/Y20.txt"');
    expect(html).toContain('<input type="file" id="compare-file" multiple');
    expect(html).toContain("Thermo Fisher Scientific Titan Low-Base");
    expect(html).toContain('<dialog id="download-dialog"');
    expect(html).toContain("10.1017/S1431927616000179");
    expect(html).toContain("@misc{");
    expect(html).toContain('href="/spectra/mlc-nanotube-ys-tas2/"');
  });

  it("missing pages, also under /docs/, get the site's 404 page", async () => {
    for (const missing of ["/no-such-page/", "/docs/no-such-page/"]) {
      const r = await page(missing);
      expect(r.status, missing).toBe(404);
      expect(r.html, missing).toContain("<h1>Page not found</h1>");
    }
  });

  it("spectrum pages work for non-ASCII slugs and redirect without the slash", async () => {
    expect((await page("/spectra/%ce%b1-moo3/")).status).toBe(200);
    const r = await page("/spectra/mlc-nanotube-ylas-tas2");
    expect(r.status).toBe(301);
    expect((await page("/spectra/not-a-spectrum/")).status).toBe(404);
  });

  it("contributor, news and info pages", async () => {
    expect((await page("/author/simon/")).html).toContain("3 spectra");
    expect((await page("/author/nobody/")).status).toBe(404);
    const news = (await page("/news/")).html;
    expect(news).toContain('href="/news/hyperspy/"');
    expect(news).not.toMatch(/&amp;(#\d+|hellip);/);
    const post = await page("/news/hyperspy/");
    expect(post.status).toBe(200);
    expect(post.html).toContain('<a href="http://hyperspy.org/hyperspy-doc/current/api/hyperspy.misc.eels.eelsdb.html">');
    expect((await page("/submit-data/")).res.headers.get("location")).toBe("/login/?next=%2Fsubmit-data%2F");
    expect((await page("/api/openapi-v1.json")).res.headers.get("content-type")).toContain("application/json");
  });

  it("spectrum, author and news pages have Markdown versions, linked from the HTML", async () => {
    const md = await page("/spectra/mlc-nanotube-ylas-tas2.md");
    expect(md.status).toBe(200);
    expect(md.res.headers.get("content-type")).toBe("text/markdown; charset=utf-8");
    expect(md.html).toMatch(/^# MLC Nanotube \(Y,La\)S-TaS2\n/);
    expect(md.html).toContain("- Beam energy: 300 kV (typed by the contributor)");
    expect(md.html).toContain("- API v2 record (JSON): https://api.eelsdb.eu/v2/spectra/22236");
    expect(md.html).toContain("@article{ewels2016eelsdb,");
    expect(md.html).toContain("- Energy range: 1700 to 2574 eV, step 0.5 eV\n");
    await env.DB.prepare("UPDATE spectra SET step_ev = NULL WHERE id = 22236").run();
    expect((await page("/spectra/mlc-nanotube-ylas-tas2.md")).html).toContain("- Energy range: 1700 to 2574 eV\n");
    await env.DB.prepare("UPDATE spectra SET step_ev = 0.5 WHERE id = 22236").run();
    const html = (await page("/spectra/mlc-nanotube-ylas-tas2/")).html;
    expect(html).toContain('<link rel="alternate" type="text/markdown" href="/spectra/mlc-nanotube-ylas-tas2.md"/>');
    expect(html).toContain('<link rel="alternate" type="application/json" href="https://api.eelsdb.eu/v2/spectra/22236"/>');

    const author = await page("/author/simon.md");
    expect(author.html).toContain("## Contributed spectra (3)");
    expect(author.html).toContain("(https://eelsdb.eu/spectra/mlc-nanotube-ys-tas2.md)");
    expect((await page("/author/simon/")).html).toContain('href="/author/simon.md"');

    const news = await page("/news/hyperspy.md");
    expect(news.html).toMatch(/^# Hyperspy\n/);
    expect(news.html).not.toContain("<p>");
    for (const missing of ["/spectra/nope.md", "/author/nobody.md", "/nope.md"]) expect((await page(missing)).status, missing).toBe(404);
  });

  it("tells the static docs who is signed in, and every page saves it for the docs header", async () => {
    const out = await exports.default.fetch("https://eelsdb.eu/account/me.json");
    expect(out.headers.get("cache-control")).toBe("no-store");
    expect(await out.json()).toEqual({ signed_in: false });
    expect((await page("/news/")).html).toContain('localStorage.setItem("account",JSON.stringify(Object.assign({"signed_in":false}');

    const cookie = await sessionFor({ id: 7300001, display_name: "Ada </script> Lovelace", slug: "ada" });
    const me = await (await exports.default.fetch("https://eelsdb.eu/account/me.json", { headers: { cookie } })).json<any>();
    expect(me).toMatchObject({ signed_in: true, name: "Ada </script> Lovelace", initials: "AL", theme: "system" });
    expect(me.hue).toMatch(/^av-[a-e]$/);
    const html = await (await exports.default.fetch("https://eelsdb.eu/news/", { headers: { cookie } })).text();
    expect(html).toContain('"name":"Ada \\u003c/script> Lovelace"');
    expect(html).not.toContain("Ada </script>");
  });

  it("turns the news archive's HTML into Markdown", () => {
    expect(htmlToMarkdown('<p>See <a href="https://x.org">this</a>, <strong>now</strong>.<br>Next&#8217;s</p><blockquote><p>Quote</p></blockquote>')).toBe(
      "See [this](https://x.org), **now**.  \nNext\u2019s\n\n> Quote",
    );
  });

  it("closed sections return 410", async () => {
    for (const path of ["/forum/", "/forum/topic/x/", "/events/", "/events/2015/x/", "/jobs/", "/registered-users/"]) {
      expect((await page(path)).status, path).toBe(410);
    }
  });
});
