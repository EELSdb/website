// Markdown versions of the spectrum, author and news pages, at the page address with ".md" in place of the
// trailing slash. Each HTML page links to its version with <link rel="alternate" type="text/markdown">.
import { SITE, loadBundle } from "../api/format";
import { formatV2 } from "../api/v2";
import { decodeEntities } from "./entities";
import { HAS_PAGE_SQL, STAFF_ROLES } from "./profile";
import { GRAVATAR_EMAIL_SQL, avatarUrl } from "../auth";
import { TYPE_NAMES } from "./layout";
import { spectrumCitation } from "./spectrum";

type Row = Record<string, any>;

export const markdownHeaders = { "Content-Type": "text/markdown; charset=utf-8", "Access-Control-Allow-Origin": "*" };

const list = (items: [string, unknown][]) =>
  items
    .filter(([, v]) => v !== null && v !== undefined && v !== "" && !(Array.isArray(v) && !v.length))
    .map(([k, v]) => `- ${k}: ${Array.isArray(v) ? v.join(", ") : v}`)
    .join("\n");

const SOURCE: Record<string, string> = {
  file: "from the data file",
  companion: "from a companion file",
  profile: "from an instrument profile",
  user: "typed by the contributor",
  estimate: "approximate",
};

function measured(m: Row | null, unit: "kv" | "mrad", label: string) {
  if (!m) return null;
  if (m.source === "unknown") return "unknown";
  const value = `${m[`value_${unit}`]} ${label}${m[`uncertainty_${unit}`] ? ` ± ${m[`uncertainty_${unit}`]} ${label}` : ""}`;
  return SOURCE[m.source] ? `${value} (${SOURCE[m.source]})` : value;
}

export async function spectrumMarkdown(db: D1Database, slug: string) {
  const id = await db.prepare("SELECT id FROM spectra WHERE slug = ? AND status = 'published'").bind(slug).first<number>("id");
  const b = id === null ? null : await loadBundle(db, id);
  if (!b) return null;
  const s = formatV2(b);
  const a = s.acquisition;
  const t = s.treatment;
  const r = s.reference;
  const cite = spectrumCitation(b);
  const sections = [
    `# ${s.title}`,
    `${TYPE_NAMES[s.type] ?? s.type} spectrum${s.formula ? ` of ${s.formula}` : ""}, contributed by ${s.author.name}${s.published_at ? `, published ${s.published_at.slice(0, 10)}` : ""}.`,
    list([
      ["Reference number", s.accession],
      ["Web page", s.url],
      ["API v2 record (JSON)", s.api_url],
      ["Data file", s.download_url],
      ["Licence", s.licence],
    ]),
    "## Specimen",
    list([
      ["Name", s.title],
      ["Formula", s.formula],
      ["Elements", s.elements],
      ["Edges", s.edges.map((e) => `${e.element} ${e.edge}`)],
      ["Phase", s.phase],
      ["Intensity units", s.intensity_units],
      ["Source and purity", s.source_purity],
      ["Keywords", s.keywords],
      ["Energy range", s.energy.min_ev !== null && s.energy.max_ev !== null ? `${s.energy.min_ev} to ${s.energy.max_ev} eV${b.spectrum.step_uniform === 0 ? ", step variable" : s.energy.step_ev !== null ? `, step ${s.energy.step_ev} eV` : ""}` : null],
    ]),
    s.description?.trim() ?? "",
    a &&
      [
        "## Acquisition",
        list([
          ["Microscope", a.microscope],
          ["Detector", a.detector],
          ["Gun type", a.gun_type],
          ["Mode", a.mode],
          ["Beam energy", measured(a.beam_energy, "kv", "kV")],
          ["Convergence semi-angle", measured(a.convergence_angle, "mrad", "mrad")],
          ["Collection semi-angle", measured(a.collection_angle, "mrad", "mrad")],
          ["Resolution", a.resolution_ev !== null ? `${a.resolution_ev} eV` : null],
          ["Monochromated", a.monochromated === null ? null : a.monochromated ? "yes" : "no"],
          ["Dispersion", a.dispersion_ev !== null ? `${a.dispersion_ev} eV` : null],
          ["Integration time", a.integration_time_s !== null ? `${a.integration_time_s} s` : null],
          ["Readouts", a.readouts],
        ]),
      ].join("\n\n"),
    s.xas && ["## X-ray absorption", list(Object.entries(s.xas))].join("\n\n"),
    t &&
      [
        "## Treatment",
        list([
          ["Background subtracted", t.background_subtracted === null ? null : t.background_subtracted ? "yes" : "no"],
          ["Dark current corrected", t.dark_current_corrected === null ? null : t.dark_current_corrected ? "yes" : "no"],
          ["Gain variation corrected", t.gain_variation_corrected === null ? null : t.gain_variation_corrected ? "yes" : "no"],
          ["Calibration", t.calibration],
          ["Thickness", t.thickness ? `${t.thickness.value_t_lambda} t/λ` : null],
          ["Deconvolutions", t.deconvolutions],
        ]),
      ].join("\n\n"),
    r && ["## Reference", list([["Title", r.title], ["Authors", r.authors], ["Journal", r.journal], ["Year", r.year], ["DOI", r.doi_url], ["Link", r.url], ["Reference", r.freetext]])].join("\n\n"),
    s.associated.length && ["## Associated spectra", s.associated.map((x) => `- ${x.title}${x.accession ? ` (${x.accession})` : ""}, ${TYPE_NAMES[x.type] ?? x.type}${x.comment ? ` (${x.comment})` : ""}: ${x.api_url}`).join("\n")].join("\n\n"),
    s.files.length &&
      ["## Files\n", "| Role | File | Bytes | SHA-256 |\n| --- | --- | --- | --- |", ...s.files.map((f) => `| ${f.variant ? `${f.role}: ${f.variant}${f.note ? ` (${f.note.replace(/\|/g, "/")})` : ""}` : f.role} | [${f.filename}](${f.url}) | ${f.bytes ?? ""} | ${f.sha256 ?? ""} |`)].join("\n"),
    "## Cite this spectrum",
    "Cite the contributor's paper, if there is one, and the EELS Data Base:",
    "```text\n" + cite.text + "\n```",
    "```bibtex\n" + cite.bib + "\n```",
  ];
  return sections.filter(Boolean).join("\n\n").replace(/\n{3,}/g, "\n\n") + "\n";
}

export async function authorMarkdown(db: D1Database, slug: string) {
  const person = await db.prepare("SELECT u.id, u.display_name, u.job_title, u.affiliation, (SELECT i.subject FROM identities i WHERE i.user_id = u.id AND i.provider = 'orcid') AS orcid, u.show_details, u.show_links, u.role FROM users u WHERE u.slug = ?").bind(slug).first<Row>();
  const { results } = await db.prepare(
    `SELECT slug, title, type, formula, author_display, published_at FROM spectra
     WHERE status = 'published' AND (author_slug = ? OR owner_id = ?) ORDER BY published_at DESC, id DESC`,
  ).bind(slug, person?.id ?? -1).all<Row>();
  const details = !!person?.show_details;
  const links = !!person?.show_links;
  const role = STAFF_ROLES[person?.role];
  if (!results.length && !details && !links && !role) return null;
  const name = person?.display_name ?? results[0].author_display;
  const news = await authorNews(db, slug, person?.id ?? null);
  return [
    `# ${name}`,
    role && `${role} of the EELS Data Base.`,
    list([...(details ? [["Job title", person!.job_title], ["Affiliation", person!.affiliation]] : []), ...(links ? [["ORCID", person!.orcid && `https://orcid.org/${person!.orcid}`]] : [])] as [string, any][]),
    `- Web page: ${SITE}/author/${slug}/`,
    results.length > 0 && `## Contributed spectra (${results.length})`,
    results.map((s) => `- [${s.title}](${SITE}/spectra/${encodeURIComponent(s.slug)}.md): ${TYPE_NAMES[s.type] ?? s.type}${s.formula ? `, ${s.formula}` : ""}, ${String(s.published_at).slice(0, 10)}`).join("\n"),
    news.length > 0 && `## News (${news.length})`,
    news.map((n) => `- [${n.title}](${SITE}/news/${encodeURIComponent(n.slug)}.md): ${String(n.published_at).slice(0, 10)}`).join("\n"),
  ].filter(Boolean).join("\n\n") + "\n";
}

/** The news archive holds only p, a, br, strong, em, sup and blockquote (see python/record_news.py). */
export function htmlToMarkdown(html: string) {
  return decodeEntities(
    html
      .replace(/<a [^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/g, "[$2]($1)")
      .replace(/<\/?(strong|b)>/g, "**")
      .replace(/<\/?(em|i)>/g, "*")
      .replace(/<sup>([\s\S]*?)<\/sup>/g, "^$1^")
      .replace(/<br\s*\/?>/g, "  \n")
      .replace(/<blockquote>([\s\S]*?)<\/blockquote>/g, (_, q) => q.replace(/<\/?p>/g, "\n").trim().split("\n").map((l: string) => `> ${l.trim()}`).join("\n") + "\n\n")
      .replace(/<p[^>]*>([\s\S]*?)<\/p>/g, "$1\n\n")
      .replace(/<[^>]+>/g, ""),
  )
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** `slug` and `avatar` are set only for authors with a public page (ADR 0031). */
export type NewsAuthor = { id: number | null; name: string; slug: string | null; avatar: string | null };

const LEGACY_AUTHOR_URL = "https://eelsdb.eu/author/";
const ACCOUNT_SQL = `u.id, u.display_name, u.slug, ${HAS_PAGE_SQL} AS public, u.avatar_key, u.use_gravatar, ${GRAVATAR_EMAIL_SQL} AS email`;

/** An article's byline in order. Archived posts without rows keep their recorded author, matched to an account by the old profile address. */
export async function newsAuthors(db: D1Database, post: { id: number; legacy_v1: string | null }): Promise<NewsAuthor[]> {
  const author = async (r: Row, name: string): Promise<NewsAuthor> =>
    r.public ? { id: r.id, name: r.display_name, slug: r.slug, avatar: await avatarUrl(r.avatar_key, r.email, r.use_gravatar) } : { id: r.id, name, slug: null, avatar: null };
  const { results } = await db.prepare(
    `SELECT a.name, ${ACCOUNT_SQL} FROM news_authors a LEFT JOIN users u ON u.id = a.user_id WHERE a.news_id = ? ORDER BY a.position`,
  ).bind(post.id).all<Row>();
  if (results.length) return Promise.all(results.map((r) => author(r, r.display_name ?? r.name)));
  const legacy = post.legacy_v1 ? JSON.parse(post.legacy_v1).author : null;
  if (!legacy?.name) return [];
  const url: string = legacy.profile_url ?? "";
  if (!url.startsWith(LEGACY_AUTHOR_URL)) return [{ id: null, name: legacy.name, slug: null, avatar: null }];
  const slug = url.slice(LEGACY_AUTHOR_URL.length).replace(/\/$/, "");
  const r = (await db.prepare(
    `SELECT ${ACCOUNT_SQL}, EXISTS (SELECT 1 FROM spectra s WHERE s.status = 'published' AND s.author_slug = ?1) AS contributor
     FROM (SELECT 1) LEFT JOIN users u ON u.slug = ?1 OR u.id = (SELECT user_id FROM user_slug_history WHERE slug = ?1)`,
  ).bind(slug).first<Row>())!;
  // Old-site contributors without an account have a page through their spectra.
  return [!r.id && r.contributor ? { id: null, name: legacy.name, slug, avatar: null } : await author(r, legacy.name)];
}

/** Published articles by the person at /author/{slug}/: through the authors table, or for archived posts, their old profile address. */
export async function authorNews(db: D1Database, slug: string, userId: number | null) {
  const { results } = await db.prepare(
    `SELECT n.slug, n.title, n.published_at FROM news n WHERE n.status = 'published' AND (
       EXISTS (SELECT 1 FROM news_authors a WHERE a.news_id = n.id AND a.user_id = ?2)
       OR (NOT EXISTS (SELECT 1 FROM news_authors a WHERE a.news_id = n.id) AND json_extract(n.legacy_v1, '$.author.profile_url') IN (
         SELECT '${LEGACY_AUTHOR_URL}' || h.slug || '/' FROM (SELECT ?1 AS slug UNION ALL SELECT slug FROM user_slug_history WHERE user_id = ?2) h)))
     ORDER BY n.published_at DESC, n.id DESC`,
  ).bind(slug, userId ?? -1).all<Row>();
  return results;
}

export const listAnd = (items: string[]) => (items.length > 1 ? `${items.slice(0, -1).join(", ")} and ${items.at(-1)}` : items[0] ?? "");

export async function newsMarkdown(db: D1Database, slug: string) {
  const post = await db.prepare("SELECT id, title, published_at, body_md, body_html, legacy_v1 FROM news WHERE slug = ? AND status = 'published'").bind(slug).first<Row>();
  if (!post) return null;
  const authors = listAnd((await newsAuthors(db, post as any)).map((a) => a.name));
  const body = post.body_md ?? htmlToMarkdown(post.body_html ?? "");
  return [`# ${post.title}`, `${String(post.published_at).slice(0, 10)}${authors ? `, ${authors}` : ""}. ${SITE}/news/${slug}/`, body].join("\n\n") + "\n";
}
