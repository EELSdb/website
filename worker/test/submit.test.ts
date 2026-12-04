import { env, exports } from "cloudflare:workers";
import { afterAll, describe, expect, it } from "vitest";
import { checkUpload, normaliseEdge, parseForm, sharedValues, slugify } from "../src/submit/form";
import type { SpectrumBundle } from "../src/api/format";
import submitJs from "../public/submit.js?raw";
import formTs from "../src/submit/form.ts?raw";
import axis2000Py from "../../python/eelsdb/axis2000.py?raw";
import { MAX_PER_HOUR, canonicalNames } from "../src/submit/index";
import { sessionFor } from "./helpers/session";
import { createSpectrum } from "../src/submit/store";

const MSA = `#FORMAT      : EMSA/MAS Spectral Data File
#NPOINTS     : 3
#DATATYPE    : XY
#SPECTRUM    : Spectral Data Starts Here
280.0, 100
280.1, 120
280.2, 150
#ENDOFDATA   :
`;

const fields = {
  title: "Test graphite",
  type: "coreloss",
  formula: "C",
  edges: "C_K",
  beam_energy_choice: "200",
  convergence: "21.5",
  collection_unknown: "1",
  microscope: "Titan",
  ref_doi: "https://doi.org/10.1017/S1431927616000179",
  agreement: "1",
};

function formData(values: Record<string, string>, file: File | null = new File([MSA], "graphite.msa")) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(values)) fd.append(k, v);
  if (file) fd.append("file", file);
  return fd;
}

const postSubmit = (cookie: string, fd: FormData) =>
  exports.default.fetch("https://eelsdb.eu/submit-data/", { method: "POST", redirect: "manual", headers: { Cookie: cookie, Origin: "https://eelsdb.eu" }, body: fd });

describe("form parsing", () => {
  it("records where each acquisition value came from", () => {
    const { form, errors } = parseForm({ ...fields, convergence_approx: "1", convergence_uncertainty: "2", collection: "30", collection_unknown: "", collection_source: "profile" });
    expect(errors).toEqual({});
    expect(form.acquisition).toMatchObject({
      beam_energy_kv: 200, beam_energy_source: "user",
      convergence_mrad: 21.5, convergence_source: "estimate", convergence_uncertainty: 2,
      collection_mrad: 30, collection_source: "profile",
    });
    expect(form.elements).toEqual(["C"]);
    expect(form.reference.doi).toBe("10.1017/S1431927616000179");
  });

  it("treats unknown as a valid answer but requires an answer", () => {
    expect(parseForm({ ...fields, beam_energy_choice: "unknown" }).form.acquisition.beam_energy_source).toBe("unknown");
    const { errors } = parseForm({ ...fields, beam_energy_choice: "", convergence: "", convergence_approx: "1" });
    expect(Object.keys(errors).sort()).toEqual(["beam_energy", "convergence"]);
  });

  it("needs an uncertainty for approximate values", () => {
    expect(parseForm({ ...fields, convergence_approx: "1" }).errors).toHaveProperty("convergence_uncertainty");
  });

  it("validates edges, numbers and DOIs", () => {
    const { errors } = parseForm({ ...fields, edges: "C_K; Qq_K", resolution_ev: "-1", ref_doi: "nope" });
    expect(Object.keys(errors).sort()).toEqual(["edges", "ref_doi", "resolution_ev"]);
  });

  it("reads XAS edge names", () => {
    const want = [
      { element: "C", edge: "K" }, { element: "N", edge: "K" }, { element: "Fe", edge: "L3" },
      { element: "Cu", edge: "L2,3" }, { element: "Ni", edge: "L2" }, { element: "Zn", edge: "M4,5" },
    ];
    expect(parseForm({ ...fields, edges: "C 1s; N1s; Fe 2p3/2; Cu 2p; Ni 2p1/2; Zn 3d" }).form.edges).toEqual(want);
    expect(parseForm({ ...fields, edges: "C 1s, N 1s" }).form.edges).toEqual(want.slice(0, 2));
    expect(parseForm({ ...fields, edges: "Fe_L2,3, O K" }).form.edges).toEqual([{ element: "Fe", edge: "L2,3" }, { element: "O", edge: "K" }]);
    expect(normaliseEdge("C_1s")).toBe("C_K");
    expect(parseForm({ ...fields, edges: "C 4s" }).errors).toHaveProperty("edges");
  });

  it("keeps the three shell maps in step", () => {
    const shells = (src: string) => JSON.parse(src.match(/^(?:const )?SHELLS(?:: [^=]+)? = (\{.*\})/m)![1]);
    const want = shells(formTs);
    expect(want["2p3/2"]).toBe("L3");
    expect(shells(submitJs)).toEqual(want);
    expect(shells(axis2000Py)).toEqual(want);
  });

  it("shares only the fields of the spectrum's technique, and no value read from its file", () => {
    const bundle = (type: string) => ({
      spectrum: { type, title: "t", phase: "solid", intensity_units: "counts" },
      acquisition: {
        microscope: "Titan", dispersion_ev: 0.05, monochromated: 1, beam_energy_kv: 200, beam_energy_source: "file",
        convergence_mrad: 10, convergence_source: "companion", collection_mrad: 20, collection_source: "profile",
      },
      xas: { facility: "Soleil", beamline: "SEXTANTS" },
      treatment: null, reference: { doi: "10.1/x" },
      elements: [], edges: [], keywords: [], otherUrls: [], links: [],
    }) as unknown as SpectrumBundle;
    const eels = sharedValues(bundle("coreloss"));
    expect(eels).toMatchObject({ microscope: "Titan", beam_energy_choice: "200", convergence: "10", collection: "20", collection_source: "profile", ref_doi: "10.1/x" });
    expect(eels).not.toHaveProperty("beam_energy_source");
    expect(eels).not.toHaveProperty("convergence_source");
    expect(Object.keys(eels).filter((k) => k.startsWith("xas_"))).toEqual([]);

    const xas = sharedValues(bundle("xrayabs"));
    expect(xas).toMatchObject({ microscope: "Titan", xas_facility: "Soleil", xas_beamline: "SEXTANTS", ref_doi: "10.1/x" });
    expect(Object.keys(xas).filter((k) => /^(beam_energy|convergence|collection|monochromated)/.test(k))).toEqual([]);
    for (const v of [eels, xas]) expect(v).not.toHaveProperty("dispersion_ev");
  });

  it("does not require angles for X-ray absorption", () => {
    expect(parseForm({ title: "x", type: "xrayabs", formula: "C" }).errors).toEqual({});
  });

  it.each([
    ["fe2o3", []],
    ["Zircaloy-4", []],
    ["Fe2O3 @ Xx#", ["Fe", "O"]],
    ["(La0.7,Sr0.3MnO3", ["La", "Sr", "Mn", "O"]],
  ])("accepts the odd formula %s and keeps only real elements", (formula, elements) => {
    const { form, errors } = parseForm({ ...fields, formula, elements: "" });
    expect(errors).toEqual({});
    expect(form.spectrum.formula).toBe(formula);
    expect(form.elements).toEqual(elements);
  });

  it("slugifies titles", () => {
    expect(slugify("α-MoO₃ (rutile) – 2 nm")).toBe("moo3-rutile-2-nm");
  });
});

describe("upload checks", () => {
  it("accepts real files and rejects empty or mislabelled ones", async () => {
    expect(await checkUpload(new File([MSA], "a.msa"), ["msa"], "File")).toBeNull();
    expect(await checkUpload(new File([""], "a.msa"), ["msa"], "File")).toMatch(/no file/);
    expect(await checkUpload(new File(["hello"], "a.exe"), ["msa"], "File")).toMatch(/not accepted/);
    expect(await checkUpload(new File(["no numbers here"], "a.txt"), ["txt"], "File")).toMatch(/rows of numbers/);
    expect(await checkUpload(new File(["not hdf5"], "a.hspy"), ["hspy"], "File")).toMatch(/HDF5/);
    expect(await checkUpload(new File([new Uint8Array([0, 0, 0, 4, 1])], "a.dm4"), ["dm4"], "File")).toBeNull();
  });
});

describe("submitting", () => {
  it("stores a pending spectrum, its files and the submission", async () => {
    const cookie = await sessionFor({ id: 6000001, display_name: "Sub Mitter" }, { email: true });
    const res = await postSubmit(cookie, formData({ ...fields, browser_checks: '{"findings":[]}' }));
    expect(res.status).toBe(302);
    const id = Number(new URL(res.headers.get("location")!, "https://x").searchParams.get("submitted"));
    const spectrum = await env.DB.prepare("SELECT * FROM spectra WHERE id = ?").bind(id).first<any>();
    expect(spectrum).toMatchObject({ slug: "test-graphite", status: "pending", owner_id: 6000001, author_slug: "sub-mitter", licence: "ODbL-1.0", completeness: "partial" });
    expect(id).toBeGreaterThan(22237);
    const file = await env.DB.prepare("SELECT * FROM files WHERE spectrum_id = ?").bind(id).first<any>();
    expect(await (await env.FILES.get(file.r2_key))!.text()).toBe(MSA);
    const checks = await env.DB.prepare("SELECT browser_checks_json FROM submissions WHERE spectrum_id = ?").bind(id).first<string>("browser_checks_json");
    expect(JSON.parse(checks!).findings).toEqual([]);
    expect(await env.DB.prepare("SELECT edge FROM spectrum_edges WHERE spectrum_id = ?").bind(id).first("edge")).toBe("K");

    // Pending spectra are not public.
    expect((await exports.default.fetch("https://eelsdb.eu/spectra/test-graphite/")).status).toBe(404);
    expect((await exports.default.fetch("https://api.eelsdb.eu/spectra/test-graphite/")).status).toBe(404);

    const list = await (await exports.default.fetch("https://eelsdb.eu/account/submissions/", { headers: { Cookie: cookie } })).text();
    expect(list).toContain("Test graphite");
    expect(list).toContain("Waiting for review");

    const again = await postSubmit(cookie, formData(fields));
    const second = Number(new URL(again.headers.get("location")!, "https://x").searchParams.get("submitted"));
    expect(await env.DB.prepare("SELECT slug FROM spectra WHERE id = ?").bind(second).first("slug")).toBe("test-graphite-2");
  });

  it("asks for and stores the licence an admin agreed with the person", async () => {
    const cookie = await sessionFor({ id: 6000010, display_name: "Licence Person" }, { email: true });
    expect(await (await exports.default.fetch("https://eelsdb.eu/submit-data/", { headers: { Cookie: cookie } })).text()).toContain("contact the administrators");
    await env.DB.prepare("UPDATE users SET licence = 'CC-BY-4.0' WHERE id = 6000010").run();
    const form = await (await exports.default.fetch("https://eelsdb.eu/submit-data/", { headers: { Cookie: cookie } })).text();
    expect(form).toContain("Creative Commons Attribution 4.0 International (CC BY 4.0)");
    expect(form).not.toContain("Open Data Commons Open Database Licence (ODbL)</a>");
    const id = Number(new URL((await postSubmit(cookie, formData({ ...fields, title: "CC BY graphite" }))).headers.get("location")!, "https://x").searchParams.get("submitted"));
    expect(await env.DB.prepare("SELECT licence FROM spectra WHERE id = ?").bind(id).first("licence")).toBe("CC-BY-4.0");
  });

  it("merges instrument names that differ only in case into the most-used spelling", () => {
    expect(
      canonicalNames([
        { names: ["ARM 200cF", "GIF Quantum", "Cold FEG"], n: 5 },
        { names: ["arm 200cf", "GIF Quantum", "cold FEG"], n: 2 },
        { names: ["ARM 200cF", null, "Cold FEG"], n: 1 },
      ]),
    ).toEqual([
      { names: ["ARM 200cF", "GIF Quantum", "Cold FEG"], n: 7 },
      { names: ["ARM 200cF", null, "Cold FEG"], n: 1 },
    ]);
  });

  it("gives the form the published instrument names to suggest", async () => {
    const cookie = await sessionFor({ id: 6000011, display_name: "Suggestion Person" }, { email: true });
    const form = await (await exports.default.fetch("https://eelsdb.eu/submit-data/", { headers: { Cookie: cookie } })).text();
    const groups = [...form.matchAll(/data-suggest="([^"]*)"/g)].map((m) => JSON.parse(m[1].replaceAll("&quot;", '"').replaceAll("&amp;", "&")));
    expect(groups.map((g) => g.prefix).sort()).toEqual(["", "xas_"]);
    const guns = groups.find((g) => g.prefix === "").rows.map((r: string[]) => r[2]);
    expect(guns).toContain("Cold FEG");
    expect(guns).not.toContain("cold FEG");
  });

  it("stores processed versions next to the spectrum", async () => {
    const cookie = await sessionFor({ id: 6000009, display_name: "Variant Web" }, { email: true });
    const fd = formData(fields);
    fd.append("variant_os_smoothed_file", new File([MSA], "os-smooth.msa"));
    const id = Number(new URL((await postSubmit(cookie, fd)).headers.get("location")!, "https://x").searchParams.get("submitted"));
    const { results } = await env.DB.prepare("SELECT role, variant, r2_key FROM files WHERE spectrum_id = ? ORDER BY id").bind(id).all<any>();
    expect(results.map((f) => [f.role, f.variant])).toEqual([["original", null], ["variant", "os_smoothed"]]);
    expect(results[1].r2_key).toBe(`submissions/${id}/variant-os_smoothed/os-smooth.msa`);
  });

  it("stores other spectra with their comments, and needs a comment for each", async () => {
    const cookie = await sessionFor({ id: 6000013, display_name: "Other Person" }, { email: true });
    const missing = formData(fields);
    missing.append("variant_other_1_file", new File([MSA], "damaged.msa"));
    const bad = await postSubmit(cookie, missing);
    expect(bad.status).toBe(422);
    expect(await bad.text()).toContain("say what this spectrum is");

    const fd = formData(fields);
    fd.append("variant_other_1_file", new File([MSA], "damaged.msa"));
    fd.append("variant_other_1_note", "Same area after 60 s of beam exposure");
    const id = Number(new URL((await postSubmit(cookie, fd)).headers.get("location")!, "https://x").searchParams.get("submitted"));
    const { results } = await env.DB.prepare("SELECT role, variant, note FROM files WHERE spectrum_id = ? ORDER BY id").bind(id).all<any>();
    expect(results.map((f) => [f.role, f.variant, f.note])).toEqual([["original", null, null], ["variant", "other_1", "Same area after 60 s of beam exposure"]]);
  });

  it("stores a background-subtracted spectrum with its raw data", async () => {
    const cookie = await sessionFor({ id: 6000012, display_name: "Background Person" }, { email: true });
    const fd = formData({ ...fields, background_subtracted: "1" });
    fd.append("variant_raw_file", new File([MSA], "raw.msa"));
    const id = Number(new URL((await postSubmit(cookie, fd)).headers.get("location")!, "https://x").searchParams.get("submitted"));
    const { results } = await env.DB.prepare("SELECT role, variant FROM files WHERE spectrum_id = ? ORDER BY id").bind(id).all<any>();
    expect(results.map((f) => [f.role, f.variant])).toEqual([["original", null], ["variant", "raw"]]);
    const t = await env.DB.prepare("SELECT background_subtracted FROM treatment WHERE spectrum_id = ?").bind(id).first<any>();
    expect(t.background_subtracted).toBe(1);
  });

  it("shows errors, keeps typed values and stores nothing", async () => {
    const cookie = await sessionFor({ id: 6000002, display_name: "Err Or" }, { email: true });
    const res = await postSubmit(cookie, formData({ ...fields, title: "", agreement: "" }, null));
    expect(res.status).toBe(422);
    const html = await res.text();
    expect(html).toContain("Enter the specimen name.");
    expect(html).toContain("Please agree to the licence");
    expect(html).toContain('value="Titan"');
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM spectra WHERE owner_id = 6000002").first("n")).toBe(0);
  });

  it("answers the stepped form's background posts with JSON", async () => {
    const cookie = await sessionFor({ id: 6000004, display_name: "Json Sender" }, { email: true });
    const post = (fd: FormData) =>
      exports.default.fetch("https://eelsdb.eu/submit-data/", {
        method: "POST",
        headers: { Cookie: cookie, Origin: "https://eelsdb.eu", Accept: "application/json" },
        body: fd,
      });
    const bad = await post(formData({ ...fields, title: "" }));
    expect(bad.status).toBe(422);
    expect((await bad.json<any>()).errors.title).toBe("Enter the specimen name.");
    const good = await post(formData({ ...fields, title: "Json graphite" }));
    expect(good.status).toBe(200);
    expect((await good.json<any>()).redirect).toMatch(/^\/account\/submissions\/\?submitted=\d+$/);
  });

  it("limits submissions per hour", async () => {
    const cookie = await sessionFor({ id: 6000003, display_name: "Busy Bee" }, { email: true });
    await env.DB.batch(
      Array.from({ length: MAX_PER_HOUR }, () =>
        env.DB.prepare("INSERT INTO submissions (spectrum_id, submitted_by, status) VALUES (22236, 6000003, 'rejected')"),
      ),
    );
    const res = await postSubmit(cookie, formData(fields));
    expect(res.status).toBe(422);
    expect(await res.text()).toContain(`up to ${MAX_PER_HOUR} spectra an hour`);
    // A backlog sent over a morning is fine: only the last hour counts.
    await env.DB.prepare("UPDATE submissions SET created_at = datetime('now', '-2 hours') WHERE submitted_by = 6000003").run();
    expect((await postSubmit(cookie, formData(fields))).status).not.toBe(422);
  });
});

describe("X-ray absorption", () => {
  const XDI = "# XDI/1.0\n# Column.1: energy eV\n# Column.2: mutrans\n# Facility.name: APS\n#----\n8779 1.0\n8789 1.1\n8799 1.3\n";

  it("accepts XDI files and stores the XAS fields", async () => {
    const cookie = await sessionFor({ id: 6000010, display_name: "Xas Person" }, { email: true });
    const fd = new FormData();
    for (const [k, v] of Object.entries({
      title: "Cu foil", type: "xrayabs", formula: "Cu", edges: "Cu_K", intensity_units: "mu", agreement: "1",
      xas_facility: "APS", xas_beamline: "13ID", xas_monochromator: "Si 111", xas_detection_mode: "transmission", xas_resolving_power: "7000",
    })) fd.append(k, v);
    fd.append("file", new File([XDI], "cu.xdi"));
    const res = await postSubmit(cookie, fd);
    expect(res.status).toBe(302);
    const id = Number(new URL(res.headers.get("location")!, "https://x").searchParams.get("submitted"));
    expect(await env.DB.prepare("SELECT technique, intensity_units, completeness FROM spectra WHERE id = ?").bind(id).first()).toEqual({
      technique: "xas", intensity_units: "mu", completeness: null,
    });
    expect(await env.DB.prepare("SELECT facility, beamline, monochromator, resolving_power FROM xas_acquisition WHERE spectrum_id = ?").bind(id).first()).toEqual({
      facility: "APS", beamline: "13ID", monochromator: "Si 111", resolving_power: 7000,
    });
    const page = await (await exports.default.fetch("https://eelsdb.eu/spectra/cu-foil/", { headers: { Cookie: cookie } })).text();
    expect(page).toContain("Si 111");
  });

  it("stores optical density per nm, as the spectrum's units or as a processed version", async () => {
    const cookie = await sessionFor({ id: 6000010, display_name: "Xas Person" }, { email: true });
    const send = async (units: string, od1?: File) => {
      const fd = new FormData();
      for (const [k, v] of Object.entries({ title: "CO2 O 1s", type: "xrayabs", formula: "CO2", edges: "O_K", intensity_units: units, agreement: "1" })) fd.append(k, v);
      fd.append("file", new File([XDI], "co2.xdi"));
      if (od1) fd.append("variant_od_per_nm_file", od1);
      const res = await postSubmit(cookie, fd);
      expect(res.status).toBe(302);
      return Number(new URL(res.headers.get("location")!, "https://x").searchParams.get("submitted"));
    };
    const alone = await send("optical_density_per_nm");
    expect(await env.DB.prepare("SELECT intensity_units FROM spectra WHERE id = ?").bind(alone).first("intensity_units")).toBe("optical_density_per_nm");

    const both = await send("optical_density", new File([XDI], "co2-od1.xdi"));
    const { results } = await env.DB.prepare("SELECT role, variant FROM files WHERE spectrum_id = ? ORDER BY id").bind(both).all<any>();
    expect(results.map((f) => [f.role, f.variant])).toEqual([["original", null], ["variant", "od_per_nm"]]);
  });

  it("asks EELS or X-ray absorption before anything else", async () => {
    const cookie = await sessionFor({ id: 6000010, display_name: "Xas Person" }, { email: true });
    const html = await (await exports.default.fetch("https://eelsdb.eu/submit-data/", { headers: { Cookie: cookie } })).text();
    expect(html.match(/data-step="(\w+)"/)?.[1]).toBe("technique");
    expect(html).toContain('name="technique" value="eels"');
    expect(html).toContain('name="technique" value="xas"');
  });

  it("drops EELS-only values from an X-ray absorption spectrum", async () => {
    const cookie = await sessionFor({ id: 6000010, display_name: "Xas Person" }, { email: true });
    const fd = new FormData();
    for (const [k, v] of Object.entries({
      title: "Cu foil EELS leftovers", type: "xrayabs", formula: "Cu", agreement: "1", microscope: "13ID",
      beam_energy_choice: "200", convergence: "20", collection: "30", dispersion_ev: "0.5", monochromated: "1", probe_size_nm2: "4",
      thickness_t_lambda: "0.3", deconv_stephens: "1", deconv_other: "Wiener", resolution_ev: "0.1",
    })) fd.append(k, v);
    fd.append("file", new File([XDI], "cu.xdi"));
    const res = await postSubmit(cookie, fd);
    expect(res.status).toBe(302);
    const id = Number(new URL(res.headers.get("location")!, "https://x").searchParams.get("submitted"));
    expect(await env.DB.prepare(
      "SELECT microscope, resolution_ev, beam_energy_kv, convergence_mrad, collection_mrad, dispersion_ev, monochromated, probe_size_nm2 FROM eels_acquisition WHERE spectrum_id = ?",
    ).bind(id).first()).toEqual({
      microscope: "13ID", resolution_ev: 0.1, beam_energy_kv: null, convergence_mrad: null, collection_mrad: null, dispersion_ev: null, monochromated: null, probe_size_nm2: null,
    });
    expect(await env.DB.prepare("SELECT thickness_t_lambda, thickness_source, deconv_stephens, deconv_other FROM treatment WHERE spectrum_id = ?").bind(id).first()).toEqual({
      thickness_t_lambda: null, thickness_source: null, deconv_stephens: null, deconv_other: null,
    });
  });

  it("rejects a file named .xdi that is not XDI", async () => {
    expect(await checkUpload(new File(["1 2\n3 4\n"], "a.xdi"), ["xdi"], "File")).toMatch(/not an XDI file/);
  });
});

describe("submitting needs a confirmed email address", () => {
  const page = (cookie: string) => exports.default.fetch("https://eelsdb.eu/submit-data/", { headers: { Cookie: cookie } }).then((r) => r.text());

  it("asks for one in place of the form, refuses posts, and opens once the address is confirmed", async () => {
    const cookie = await sessionFor({ id: 9957001, display_name: "Unconfirmed Submitter" });
    const none = await page(cookie);
    expect(none).toContain("Confirm your email address first.");
    expect(none).toContain('action="/account/welcome/email/"');
    expect(none).not.toContain('id="submit-form"');

    const row = (await env.DB.prepare("INSERT INTO user_emails (user_id, email, is_primary) VALUES (9957001, 'sub@example.invalid', 1) RETURNING id").first<number>("id"))!;
    const unconfirmed = await page(cookie);
    expect(unconfirmed).toContain("We sent a link to sub@example.invalid");
    expect(unconfirmed).toContain(`action="/account/settings/emails/${row}/send/"`);
    expect(unconfirmed).toContain('name="next" value="/submit-data/"');
    expect(unconfirmed).not.toContain('class="email-banner"');

    expect((await postSubmit(cookie, formData(fields))).status).toBe(403);
    const json = await exports.default.fetch("https://eelsdb.eu/submit-data/", {
      method: "POST", headers: { Cookie: cookie, Origin: "https://eelsdb.eu", Accept: "application/json" }, body: formData(fields),
    });
    expect((await json.json<any>()).errors.email).toContain("Confirm your email address first.");
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM submissions WHERE submitted_by = 9957001").first("n")).toBe(0);

    await env.DB.prepare("UPDATE user_emails SET verified = 1 WHERE id = ?").bind(row).run();
    expect(await page(cookie)).toContain('id="submit-form"');
    expect((await postSubmit(cookie, formData(fields))).status).toBe(302);
  });
});

describe("related spectra", () => {
  const OWNER = 9910330;
  const OTHER = 9910331;
  const owner = { id: OWNER, display_name: "Related Owner", slug: null, licence: null };
  const other = { id: OTHER, display_name: "Related Other", slug: null, licence: null };
  const page = (path: string, cookie?: string) => exports.default.fetch(`https://eelsdb.eu${path}`, { headers: cookie ? { Cookie: cookie } : {} });
  const make = (who: typeof owner, values: Record<string, string>, status: "draft" | "pending" = "draft") =>
    createSpectrum(env.DB, parseForm({ ...fields, ...values }).form, who, status);
  let cookie: string;

  afterAll(async () => {
    const owned = `SELECT id FROM spectra WHERE owner_id IN (${OWNER}, ${OTHER})`;
    await env.DB.batch([
      env.DB.prepare(`DELETE FROM spectrum_links WHERE spectrum_id IN (${owned}) OR related_id IN (${owned})`),
      env.DB.prepare(`DELETE FROM history WHERE spectrum_id IN (${owned})`),
      env.DB.prepare(`DELETE FROM submissions WHERE spectrum_id IN (${owned})`),
      env.DB.prepare(`DELETE FROM files WHERE spectrum_id IN (${owned})`),
      env.DB.prepare(`DELETE FROM spectra WHERE owner_id IN (${OWNER}, ${OTHER})`),
      env.DB.prepare(`DELETE FROM users WHERE id IN (${OWNER}, ${OTHER})`),
    ]);
  });

  it("suggests the contributor's own draft with the same formula, not other people's", async () => {
    cookie = await sessionFor({ id: OWNER, display_name: owner.display_name }, { email: true });
    await sessionFor({ id: OTHER, display_name: other.display_name }, { email: true });
    const own = await make(owner, { title: "Azobenzene film", formula: "C12H10N2" });
    const others = await make(other, { title: "Azobenzene powder", formula: "C12H10N2" });
    const othersPending = await make(other, { title: "Azobenzene crystal", formula: "C12H10N2" }, "pending");
    const rejected = await make(owner, { title: "Azobenzene old", formula: "C12H10N2" }, "pending");
    await env.DB.prepare("UPDATE spectra SET status = 'rejected' WHERE id = ?").bind(rejected.id).run();

    const r = await (await page(`/submit-data/related.json?formula=C12H10N2`, cookie)).json<any[]>();
    const slugs = r.map((x) => x.slug);
    expect(slugs).toContain(own.slug);
    expect(slugs).not.toContain(others.slug);
    expect(slugs).not.toContain(othersPending.slug);
    expect(slugs).not.toContain(rejected.slug);
    expect(r.find((x) => x.slug === own.slug)).toMatchObject({ reason: "same formula", status: "draft", title: "Azobenzene film" });
    expect(await (await page(`/submit-data/related.json?formula=C12H10N2`)).json()).toEqual([]);
    expect((await (await page(`/submit-data/related.json?formula=C12H10N2&exclude=${own.slug}`, cookie)).json<any[]>()).map((x) => x.slug)).not.toContain(own.slug);
  });

  it("suggests by name, reference, author and edge; the first reason wins", async () => {
    const edge = await make(owner, { title: "Iron oxide", formula: "Fe2O3", edges: "Fe_L2,3", ref_doi: "" });
    const get = async (params: string) =>
      Object.fromEntries((await (await page(`/submit-data/related.json?${params}`, cookie)).json<any[]>()).map((x) => [x.slug, x.reason]));

    expect((await get("title=azobenzene%20FILM"))["azobenzene-film"]).toBe("same name");
    expect((await get("doi=https://doi.org/10.1017/s1431927616000179"))["azobenzene-film"]).toBe("same reference");
    expect((await get("edges=Fe%20L2,3"))[edge.slug]).toBe("same author and edge");
    expect((await get("formula=C12H10N2&title=Azobenzene%20film"))["azobenzene-film"]).toBe("same name");
    expect(Object.keys(await get("doi=10.1017/S1431927616000179")).length).toBeLessThanOrEqual(8);
  });

  it("stores a comment on a related-spectrum link and shows it", async () => {
    const draft = await make(owner, { title: "Azobenzene reduced", formula: "C12H10N2" });
    const res = await postSubmit(cookie, formData({
      ...fields, title: "Azobenzene oxidised", formula: "C12H10N2",
      associated: `graphite ${draft.slug}`, "associated_note_graphite": "reduced / oxidised", [`associated_note_${draft.slug}`]: "same film, reduced",
    }));
    const id = Number(new URL(res.headers.get("location")!, "https://x").searchParams.get("submitted"));
    const slug = await env.DB.prepare("SELECT slug FROM spectra WHERE id = ?").bind(id).first<string>("slug");
    const links = await env.DB.prepare("SELECT r.slug, l.comment FROM spectrum_links l JOIN spectra r ON r.id = l.related_id WHERE spectrum_id = ? ORDER BY r.slug").bind(id).all<any>();
    expect(links.results).toEqual([{ slug: draft.slug, comment: "same film, reduced" }, { slug: "graphite", comment: "reduced / oxidised" }]);
    expect(await env.DB.prepare("SELECT comment FROM spectrum_links WHERE spectrum_id = ? AND related_id = ?").bind(draft.id, id).first("comment")).toBe("same film, reduced");

    // The draft's edit form keeps its link back to the pending spectrum, so saving the draft does not drop it.
    const edit = await (await page(`/spectra/${draft.slug}/edit/`, cookie)).text();
    expect(edit).toContain(`name="associated_note_${slug}" value="same film, reduced"`);

    await env.DB.prepare("UPDATE spectra SET status = 'published', published_at = datetime('now') WHERE id = ?").bind(id).run();
    expect(await (await page(`/spectra/${slug}/`)).text()).toContain("reduced / oxidised");
    const v2 = await (await exports.default.fetch(`https://api.eelsdb.eu/v2/spectra/${id}`)).json<any>();
    expect(v2.associated).toEqual([expect.objectContaining({ title: expect.any(String), comment: "reduced / oxidised" })]);
  });
});

describe("submitting another spectrum", () => {
  const OWNER = 9910310;
  const OTHER = 9910311;
  const MICROSCOPE = "Copytron 3000";
  const page = (path: string, cookie: string) => exports.default.fetch(`https://eelsdb.eu${path}`, { headers: { Cookie: cookie } });
  const submit = async (cookie: string, values: Record<string, string>) => {
    const id = Number(new URL((await postSubmit(cookie, formData({ ...fields, ...values }))).headers.get("location")!, "https://x").searchParams.get("submitted"));
    return { id, slug: (await env.DB.prepare("SELECT slug FROM spectra WHERE id = ?").bind(id).first<string>("slug"))! };
  };

  afterAll(async () => {
    const owned = `SELECT id FROM spectra WHERE owner_id IN (${OWNER}, ${OTHER})`;
    await env.DB.batch([
      env.DB.prepare(`DELETE FROM history WHERE spectrum_id IN (${owned})`),
      env.DB.prepare(`DELETE FROM submissions WHERE spectrum_id IN (${owned})`),
      env.DB.prepare(`DELETE FROM files WHERE spectrum_id IN (${owned})`),
      env.DB.prepare(`DELETE FROM spectra WHERE owner_id IN (${OWNER}, ${OTHER})`),
      env.DB.prepare(`DELETE FROM users WHERE id IN (${OWNER}, ${OTHER})`),
    ]);
  });

  it("offers it with the reference, instrument and acquisition filled in", async () => {
    const cookie = await sessionFor({ id: OWNER, display_name: "Copy Uploader" }, { email: true });
    const { id, slug } = await submit(cookie, { title: "Reduced film", microscope: MICROSCOPE });
    expect(await (await page(`/account/submissions/?submitted=${id}`, cookie)).text()).toContain(`<a href="/submit-data/?copy=${slug}">Submit another spectrum</a>`);

    const next = await (await page(`/submit-data/?copy=${slug}`, cookie)).text();
    expect(next).toContain(`value="${MICROSCOPE}"`);
    expect(next).toContain('value="10.1017/S1431927616000179"');
    expect(next).toContain("Copied from the spectrum you chose");
    expect(next).not.toContain('value="Reduced film"');
    expect(next).toContain("Copying settings from <strong>Reduced film</strong>");
    expect(next).toContain('value="eels" required="" checked=""');
  });

  it("keeps X-ray absorption, so the EELS-only fields stay off", async () => {
    const cookie = await sessionFor({ id: OWNER, display_name: "Copy Uploader" }, { email: true });
    const { slug } = await submit(cookie, { title: "CO2 C 1s", type: "xrayabs", formula: "CO2", edges: "C_K" });
    const next = await (await page(`/submit-data/?copy=${slug}`, cookie)).text();
    expect(next).toContain('value="xas" required="" checked=""');
    expect(next).toMatch(/<option value="xrayabs" selected="">/);
    expect(next).toContain('<fieldset class="eels-only" disabled="">');
  });

  it("copies from someone else's spectrum only once it is published", async () => {
    const cookie = await sessionFor({ id: OWNER, display_name: "Copy Uploader" }, { email: true });
    const stranger = await sessionFor({ id: OTHER, display_name: "Copy Stranger" }, { email: true });
    const theirs = await submit(stranger, { title: "Strangers film", microscope: "Strangertron" });
    const draft = await createSpectrum(env.DB, parseForm({ ...fields, title: "My draft film" }).form, { id: OWNER, display_name: "Copy Uploader", slug: null, licence: null }, "draft");

    const pending = await (await page(`/submit-data/?copy=${theirs.slug}`, cookie)).text();
    expect(pending).not.toContain("Strangertron");
    expect(pending).not.toContain("Copied from the spectrum you chose");
    expect(pending).toContain(`&quot;slug&quot;:&quot;${draft.slug}&quot;`);
    expect(pending).not.toContain(`&quot;slug&quot;:&quot;${theirs.slug}&quot;`);
    expect(await (await page(`/account/submissions/?submitted=${theirs.id}`, cookie)).text()).toContain('<a href="/submit-data/">Submit another spectrum</a>');

    await env.DB.prepare("UPDATE spectra SET status = 'published' WHERE id = ?").bind(theirs.id).run();
    const published = await (await page(`/submit-data/?copy=${theirs.slug}`, cookie)).text();
    expect(published).toContain('value="Strangertron"');
    expect(published).toContain("Copied from the spectrum you chose");
  });
});
