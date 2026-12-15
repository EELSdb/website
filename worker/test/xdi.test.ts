import { env, exports } from "cloudflare:workers";
import { describe, expect, it, vi } from "vitest";
import { makePreview, parseSpectrum } from "../src/preview";

const cu = `# XDI/1.0 GSE/1.0
# Column.1: energy eV
# Column.2: i0
# Column.3: itrans
# Column.4: mutrans
# ///
# Cu foil Room Temperature
#----
# energy i0 itrans mutrans
8779.0 149013.7 550643.089065 -1.3070486
8789.0 144864.7 531876.119084 -1.3006104
8799.0 132978.7 489591.10592  -1.3033816
8809.0 125444.7 463051.072056 -1.3059724`;

describe("stored XDI", () => {
  it("plots the measured absorption of the Cu foil in python/tests/test_xdi.py", () => {
    expect(parseSpectrum(cu)).toEqual([[8779, 8789, 8799, 8809], [-1.3070486, -1.3006104, -1.3033816, -1.3059724]]);
    expect(makePreview(cu)).toEqual({ e: [8779, 8809], y: [0, 100, 57, 17] });
  });

  it("uses the labelled energy and the preferred mu column, ignoring comments and the label row", () => {
    const text = "# XDI/1.0 Athena/0.9.26\r\n# Column.3: Energy keV\r\n# Column.1: norm\r\n# COLUMN.2: Xmu\r\n" +
      "# ///\r\n# Column.1: mutrans\r\n#----\r\n# Column.3: energy eV\r\n4 0.9 0.285\r\n3 0.1 0.280";
    expect(parseSpectrum(text)).toEqual([[280, 285], [0.1, 0.9]]);
  });

  it("uses the first available absorption label even with a missing monitor reading", () => {
    const labels = ["mutrans", "mufluor", "mu", "xmu", "mutey", "normtrans", "normfluor", "norm", "flat"];
    for (const label of labels) {
      const text = "# XDI/1.0\n# Column.1: energy\n# Column.2: i0\n# Column.3: " + label + "\n280 NaN 0.5\n281 10";
      expect(parseSpectrum(text), label).toEqual([[280], [0.5]]);
    }
  });

  it("derives transmission before fluorescence and skips invalid ratios", () => {
    const text = "# XDI/1.0\n# Column.1: energy\n# Column.2: mon\n# Column.3: TEY\n";
    expect(parseSpectrum(text + "# Column.4: it\n280 100 10 50\n281 100 20 0")).toEqual([[280], [Math.log(2)]]);
    expect(parseSpectrum(text + "280 100 10\n281 0 20")).toEqual([[280], [0.1]]);
  });

  it("converts angle to energy when the monochromator spacing is known", () => {
    const text = "# XDI/1.0\n# Column.1: angle degrees\n# Column.2: mutrans\n# Mono.d_spacing: 3.13553\n#----\n10 1\n10.1 2";
    const [x, y] = parseSpectrum(text);
    expect(x[1]).toBeCloseTo(12398.419843320026 / (2 * 3.13553 * Math.sin(Math.PI / 18)), 8);
    expect(y).toEqual([2, 1]);
  });

  it("falls back to the first non-energy column, ignoring fields after the separator", () => {
    const header = "# Column.1: unknown\n# Column.2: energy\n#----\n# Column.3: mu\n";
    expect(parseSpectrum("# XDI/1.0\n" + header + "7 40 9")).toEqual([[40], [7]]);
    expect(parseSpectrum("# XDI/1.0\n1 2\n2 3")).toEqual([[1, 2], [2, 3]]);
  });
});

it("refreshes old thumbnails, draws the original XDI and converts the selected variant", async () => {
  const key = "files/cu/foil.xdi";
  const raw = "files/cu/raw.xdi";
  const db = env.DB;
  const id = await db.prepare(
    "INSERT INTO spectra (slug, status, title, type, technique, intensity_units, preview_key, published_at) " +
      "VALUES ('test-cu', 'published', 'XDI foil', 'xrayabs', 'xas', 'mu', ?, '2026-01-01 00:00:00') RETURNING id",
  ).bind(key).first<number>("id");
  const get = (path: string) => exports.default.fetch(`https://eelsdb.eu${path}`);
  try {
    await db.prepare("INSERT INTO files (spectrum_id, role, r2_key, filename, variant) VALUES (?, 'original', ?, 'foil.xdi', NULL), (?, 'variant', ?, 'raw.xdi', 'raw')").bind(id, key, id, raw).run();
    await env.FILES.put(key, cu);
    await env.FILES.put(raw, "# XDI/1.0\n# Column.1: i0\n# Column.2: energy keV\n# Column.3: mu\n#----\n80 1.555 0.1\n90 1.556 0.2\n");
    const browse = await (await get("/spectra/?q=XDI")).text();
    expect(browse).toContain('href="/spectra/test-cu/" tabindex="-1" aria-hidden="true"><svg class="spark"');
    await vi.waitFor(async () => expect(await db.prepare("SELECT preview FROM spectra WHERE id = ?").bind(id).first("preview")).toBe(JSON.stringify(makePreview(cu))));
    expect((await get("/og/email-summaries/plot/test-cu.png")).status).toBe(200);
    expect(await (await get("/spectra/test-cu/")).text()).toContain(">Raw data</option>");
    const download = async (format: string) => (await get(`/spectra/test-cu/download/${format}?version=raw`)).text();
    expect(await download("csv")).toBe("energy_ev,mu\n1555,0.1\n1556,0.2\n");
    expect(JSON.parse(await download("json")).data).toEqual({ energy_ev: [1555, 1556], intensity: [0.1, 0.2] });
    expect(await download("msa")).toContain("1555, 0.1\r\n1556, 0.2");
    expect(await download("xdi")).toContain("1555 0.1\n1556 0.2");
  } finally {
    await db.prepare("DELETE FROM spectra WHERE id = ?").bind(id).run();
    await env.FILES.delete([key, raw]);
  }
});
