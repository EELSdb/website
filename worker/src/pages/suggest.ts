import type { Context } from "hono";
import type { AppEnv } from "../auth";
import { accessionId, spectrumName } from "../accession";
import { parseForm } from "../submit/form";

const like = (s: string) => "%" + s.replace(/[\\%_]/g, (ch) => "\\" + ch) + "%";

/**
 * Spectra for the "associated spectra" and "compare" type-aheads: published ones, and the signed-in user's own pending
 * ones (a core-loss and its low-loss are often submitted together). `q` searches title, formula and slug; `slug`
 * (repeatable) looks spectra up by address, to show the ones already chosen. `overlaps` (a slug) keeps only spectra
 * whose energy range overlaps that spectrum's, those sharing an edge (then an element) with it first, and suggests some without `q`.
 */
export async function suggestSpectra(c: Context<AppEnv>) {
  const user = c.get("user");
  const q = (c.req.query("q") ?? "").trim().slice(0, 100);
  const slugs = (c.req.queries("slug") ?? []).slice(0, 20);
  const overlaps = c.req.query("overlaps");
  if (!q && !slugs.length && !overlaps) return c.json([]);
  // Chosen links may point to the user's own drafts; the search itself does not offer them.
  const visible = `(s.status = 'published' OR (s.status IN (${slugs.length ? "'pending', 'draft'" : "'pending'"}) AND s.owner_id = ?))`;
  const where = [visible];
  const binds: unknown[] = [user?.id ?? -1];
  if (slugs.length) {
    where.push(`s.slug IN (${slugs.map(() => "?").join(",")})`);
    binds.push(...slugs);
  } else if (q) {
    where.push("(s.title LIKE ? ESCAPE '\\' OR s.formula LIKE ? ESCAPE '\\' OR s.slug LIKE ? ESCAPE '\\')");
    binds.push(like(q), like(q), like(q));
  }
  const order = [];
  const orderBinds: unknown[] = [];
  if (overlaps) {
    where.push("r.slug = ? AND s.id != r.id AND s.min_energy_ev < r.max_energy_ev AND s.max_energy_ev > r.min_energy_ev");
    binds.push(overlaps);
    order.push(
      "EXISTS (SELECT 1 FROM spectrum_edges a JOIN spectrum_edges b USING (element, edge) WHERE a.spectrum_id = s.id AND b.spectrum_id = r.id) DESC",
      "EXISTS (SELECT 1 FROM spectrum_elements a JOIN spectrum_elements b USING (element) WHERE a.spectrum_id = s.id AND b.spectrum_id = r.id) DESC",
    );
  }
  order.push("s.title LIKE ? ESCAPE '\\' DESC", "s.title COLLATE NOCASE");
  orderBinds.push(q ? q.replace(/[\\%_]/g, (ch) => "\\" + ch) + "%" : "");
  const { results } = await c.env.DB.prepare(
    `SELECT s.slug, s.title, s.accession, s.formula, s.type, s.status, s.author_display AS author, s.min_energy_ev, s.max_energy_ev
     FROM spectra s${overlaps ? ", spectra r" : ""} WHERE ${where.join(" AND ")} ORDER BY ${order.join(", ")} LIMIT 10`,
  )
    .bind(...binds, ...orderBinds)
    .all();
  // `name` is how the page shows the spectrum: its title and reference number.
  const named = results.map((r: any) => ({ ...r, accession: r.accession ? accessionId(r.accession) : null, name: spectrumName(r.title, r.accession) }));
  return c.json(named, 200, { "Cache-Control": "private, no-store" });
}

export type Related = { slug: string; title: string; formula: string | null; accession: string | null; status: string; reason: string };

/**
 * Spectra the submit form suggests linking to: published ones, and the user's own pending spectra and drafts.
 * Rules run from the most specific to the broadest, so a common formula only fills what is left of the 8;
 * a spectrum found by several keeps the first rule's reason.
 */
export async function relatedSpectra(
  db: D1Database,
  user: { id: number } | null,
  q: { formula?: string; title?: string; doi?: string; edges?: string; exclude?: string[] },
): Promise<Related[]> {
  const { form } = parseForm({ formula: q.formula ?? "", title: q.title ?? "", ref_doi: q.doi ?? "", edges: q.edges ?? "" });
  const uid = user?.id ?? null;
  const exclude = (q.exclude ?? []).slice(0, 20);
  const rules: [string, string, unknown[]][] = [];
  if (form.reference.doi) rules.push(["same reference", "EXISTS (SELECT 1 FROM reference r WHERE r.spectrum_id = s.id AND r.doi = ? COLLATE NOCASE)", [form.reference.doi]]);
  if (form.edges.length && uid) {
    const keys = form.edges.map((e) => `${e.element}_${e.edge}`);
    rules.push([
      "same author and edge",
      `s.owner_id = ? AND EXISTS (SELECT 1 FROM spectrum_edges e WHERE e.spectrum_id = s.id AND e.element || '_' || e.edge IN (${keys.map(() => "?").join(",")}))`,
      [uid, ...keys],
    ]);
  }
  if (form.spectrum.title) rules.push(["same name", "s.title = ? COLLATE NOCASE", [form.spectrum.title]]);
  if (form.spectrum.formula) rules.push(["same formula", "s.formula = ?", [form.spectrum.formula]]);
  if (!rules.length) return [];
  const where = `(s.status = 'published' OR (s.status IN ('pending', 'draft') AND s.owner_id = ?))${exclude.length ? ` AND s.slug NOT IN (${exclude.map(() => "?").join(",")})` : ""}`;
  const found = await db.batch<Omit<Related, "reason"> & { accession: number | null }>(
    rules.map(([, cond, binds]) =>
      db.prepare(`SELECT s.slug, s.title, s.formula, s.accession, s.status FROM spectra s WHERE ${where} AND ${cond} ORDER BY s.owner_id IS ? DESC, s.id DESC LIMIT 8`).bind(uid, ...exclude, ...binds, uid),
    ),
  );
  const out = new Map<string, Related>();
  found.forEach((res, i) => {
    for (const r of res.results) if (!out.has(r.slug)) out.set(r.slug, { ...r, accession: r.accession ? accessionId(r.accession) : null, reason: rules[i][0] });
  });
  return [...out.values()].slice(0, 8);
}

export async function relatedSpectraJson(c: Context<AppEnv>) {
  const q = (k: string) => c.req.query(k)?.slice(0, 200);
  const found = await relatedSpectra(c.env.DB, c.get("user") ?? null, {
    formula: q("formula"), title: q("title"), doi: q("doi"), edges: q("edges"), exclude: c.req.queries("exclude"),
  });
  return c.json(found, 200, { "Cache-Control": "private, no-store" });
}
