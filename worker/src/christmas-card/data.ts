import { MAIL_ADDRESS } from "../email";

/** The site's year, stored once per year in `christmas_cards.data_json` (ADR 0043). */
export type ChristmasCardData = {
  year: number;
  /** The first day not counted, "YYYY-MM-DD": the day the card was built. */
  until: string;
  /** The elements with the most published spectra, most first. */
  tree: [string, number][];
  spectra: number;
  elements: number;
  firstEdges: { element: string; edge: string; n: number }[];
  accounts: number;
  /** Null when the year has no usage data. */
  usage: {
    views: number;
    downloads: number;
    countries: number;
    api: number;
    busiest: { day: string; n: number } | null;
    /** Browser page views per complete month, January first. */
    months: number[];
  } | null;
  /** The most viewed spectrum published in the year, or of any age when the year had none. */
  top: (CardSpectrum & { isNew: boolean }) | null;
};

export type CardSpectrum = {
  slug: string;
  title: string;
  formula: string | null;
  phase: string;
  edges: { element: string; edge: string }[];
  views: number;
  downloads: number;
};

/** One recipient's year, stored in `christmas_card_sends.data_json`. */
export type ChristmasCardMe = {
  /** Published spectra the person owns. */
  shared: number;
  /** Of those, published in the year. */
  thisYear: number;
  /** Submissions whose last decision the person made in the year. */
  reviewed: number;
  approved: number;
  /** Usage in the year of the person's spectra, or of the spectra they approved when they own none. Null without usage data. */
  views: number | null;
  downloads: number | null;
  /** The spectrum, when the person's only spectrum was published in the year. */
  first: CardSpectrum | null;
};

export const TREE_SIZE = 21;
const API_SURFACES = "'v1', 'v2', 'oai', 'dcat'";
const PUBLISHED = "s.status = 'published' AND s.published_at < ?2";
const NEW = "s.status = 'published' AND s.published_at >= ?1 AND s.published_at < ?2";
const USAGE = "u.day >= ?1 AND u.day < ?2";

export const yearRange = (year: number, until: string) => [`${year}-01-01`, until] as const;

/** The site's numbers for the year, counted up to (not including) `until`. */
export async function christmasCardData(db: D1Database, year: number, until: string): Promise<ChristmasCardData> {
  const range = yearRange(year, until);
  const [tree, counts, firstEdges, usage, busiest, months, top] = await db.batch<any>([
    db.prepare(
      `SELECT e.element, COUNT(DISTINCT s.id) AS n FROM spectrum_elements e JOIN spectra s ON s.id = e.spectrum_id
       WHERE ${PUBLISHED} GROUP BY e.element ORDER BY n DESC, e.element LIMIT ${TREE_SIZE}`,
    ).bind(...range),
    db.prepare(
      `SELECT (SELECT COUNT(*) FROM spectra s WHERE ${NEW}) AS spectra,
              (SELECT COUNT(DISTINCT e.element) FROM spectrum_elements e JOIN spectra s ON s.id = e.spectrum_id WHERE ${NEW}) AS elements,
              (SELECT COUNT(*) FROM users WHERE created_at >= ?1 AND created_at < ?2) AS accounts`,
    ).bind(...range),
    db.prepare(
      `SELECT e.element, e.edge, COUNT(DISTINCT e.spectrum_id) AS n FROM spectrum_edges e JOIN spectra s ON s.id = e.spectrum_id
       WHERE ${NEW} AND NOT EXISTS (
         SELECT 1 FROM spectrum_edges e2 JOIN spectra s2 ON s2.id = e2.spectrum_id
         WHERE s2.status = 'published' AND s2.published_at < ?1 AND e2.element = e.element AND e2.edge = e.edge)
       GROUP BY e.element, e.edge ORDER BY n DESC, e.element, e.edge`,
    ).bind(...range),
    db.prepare(
      `SELECT COALESCE(SUM(CASE WHEN dimension = 'kind' AND surface = 'view' AND value = 'browser' THEN n END), 0) AS views,
              COALESCE(SUM(CASE WHEN dimension = 'total' AND surface = 'download' THEN n END), 0) AS downloads,
              COALESCE(SUM(CASE WHEN dimension = 'total' AND surface IN (${API_SURFACES}) THEN n END), 0) AS api,
              COUNT(DISTINCT CASE WHEN dimension = 'country' AND value NOT IN ('', 'other') THEN value END) AS countries
       FROM usage_daily u WHERE ${USAGE}`,
    ).bind(...range),
    db.prepare(`SELECT day, n FROM usage_daily u WHERE dimension = 'kind' AND surface = 'view' AND value = 'browser' AND ${USAGE} ORDER BY n DESC, day LIMIT 1`).bind(...range),
    db.prepare(
      `SELECT CAST(substr(day, 6, 2) AS INTEGER) AS month, SUM(n) AS n FROM usage_daily u
       WHERE dimension = 'kind' AND surface = 'view' AND value = 'browser' AND ${USAGE} AND day < substr(?2, 1, 7) || '-01' GROUP BY month`,
    ).bind(...range),
    db.prepare(
      `SELECT s.id, s.slug, s.title, s.formula, s.phase, s.published_at >= ?1 AS is_new,
              SUM(CASE WHEN u.surface = 'view' THEN u.n ELSE 0 END) AS views, SUM(CASE WHEN u.surface = 'download' THEN u.n ELSE 0 END) AS downloads
       FROM usage_daily u JOIN spectra s ON s.id = u.value
       WHERE u.dimension = 'spectrum' AND ${USAGE} AND ${PUBLISHED}
       GROUP BY s.id ORDER BY is_new DESC, views DESC, s.id LIMIT 1`,
    ).bind(...range),
  ]);
  const c = counts.results[0];
  const u = usage.results[0];
  const hasUsage = u.views + u.downloads + u.api > 0;
  const lastMonth = Number(until.slice(5, 7)) - 1 + (Number(until.slice(0, 4)) - year) * 12;
  const perMonth = Array.from({ length: Math.min(12, lastMonth) }, (_, i) => months.results.find((m: any) => m.month === i + 1)?.n ?? 0);
  const t = top.results[0];
  return {
    year,
    until,
    tree: tree.results.map((r: any) => [r.element, r.n]),
    spectra: c.spectra,
    elements: c.elements,
    firstEdges: firstEdges.results,
    accounts: c.accounts,
    usage: hasUsage ? { views: u.views, downloads: u.downloads, countries: u.countries, api: u.api, busiest: busiest.results[0] ?? null, months: perMonth } : null,
    top: hasUsage && t ? { ...(await withEdges(db, [t]))[0], isNew: !!t.is_new } : null,
  };
}

async function withEdges(db: D1Database, rows: any[]): Promise<CardSpectrum[]> {
  if (!rows.length) return [];
  const { results } = await db
    .prepare(`SELECT spectrum_id, element, edge FROM spectrum_edges WHERE spectrum_id IN (SELECT value FROM json_each(?)) ORDER BY spectrum_id, position`)
    .bind(JSON.stringify(rows.map((r) => r.id)))
    .all<{ spectrum_id: number; element: string; edge: string }>();
  return rows.map((r) => ({
    slug: r.slug,
    title: r.title,
    formula: r.formula,
    phase: r.phase,
    edges: results.filter((e) => e.spectrum_id === r.id).map(({ element, edge }) => ({ element, edge })),
    views: r.views ?? 0,
    downloads: r.downloads ?? 0,
  }));
}

/** Accounts that get the card: they own a published spectrum or are staff, have it on, and have an address that receives mail. */
export const RECIPIENTS_SQL = `SELECT u.id FROM users u WHERE u.christmas_card = 1 AND EXISTS (${MAIL_ADDRESS})
  AND (u.role IN ('moderator', 'admin') OR EXISTS (SELECT 1 FROM spectra s WHERE s.owner_id = u.id AND s.status = 'published'))`;

/** Each account's own year. */
export async function christmasCardMe(db: D1Database, year: number, until: string, userIds: number[], hasUsage: boolean): Promise<Map<number, ChristmasCardMe>> {
  const ids = JSON.stringify(userIds);
  const range = yearRange(year, until);
  const IDS = "(SELECT value FROM json_each(?3))";
  const usageOf = (spectra: string) =>
    `SELECT who, SUM(CASE WHEN u.surface = 'view' THEN u.n ELSE 0 END) AS views, SUM(CASE WHEN u.surface = 'download' THEN u.n ELSE 0 END) AS downloads
     FROM (${spectra}) x JOIN usage_daily u ON u.dimension = 'spectrum' AND u.value = x.id AND ${USAGE} GROUP BY who`;
  const owned = `SELECT s.owner_id AS who, s.id FROM spectra s WHERE ${PUBLISHED} AND s.owner_id IN ${IDS}`;
  const approved = `SELECT b.decided_by AS who, b.spectrum_id AS id FROM submissions b
    WHERE b.status = 'approved' AND b.kind = 'new' AND b.decided_at >= ?1 AND b.decided_at < ?2 AND b.decided_by IN ${IDS}`;
  const [shared, reviews, ownUsage, approvedUsage, firsts] = await db.batch<any>([
    db.prepare(`SELECT s.owner_id AS who, COUNT(*) AS shared, SUM(s.published_at >= ?1) AS this_year FROM spectra s WHERE ${PUBLISHED} AND s.owner_id IN ${IDS} GROUP BY who`).bind(...range, ids),
    db.prepare(
      `SELECT b.decided_by AS who, COUNT(*) AS reviewed, SUM(b.status = 'approved') AS approved FROM submissions b
       WHERE b.decided_at >= ?1 AND b.decided_at < ?2 AND b.decided_by IN ${IDS} GROUP BY who`,
    ).bind(...range, ids),
    db.prepare(usageOf(owned)).bind(...range, ids),
    db.prepare(usageOf(approved)).bind(...range, ids),
    db.prepare(
      `SELECT s.owner_id AS who, s.id, s.slug, s.title, s.formula, s.phase,
              (SELECT SUM(u.n) FROM usage_daily u WHERE u.dimension = 'spectrum' AND u.surface = 'view' AND u.value = s.id AND ${USAGE}) AS views,
              (SELECT SUM(u.n) FROM usage_daily u WHERE u.dimension = 'spectrum' AND u.surface = 'download' AND u.value = s.id AND ${USAGE}) AS downloads
       FROM spectra s WHERE ${PUBLISHED} AND s.published_at >= ?1 AND s.owner_id IN ${IDS}
         AND (SELECT COUNT(*) FROM spectra s2 WHERE s2.owner_id = s.owner_id AND s2.status = 'published' AND s2.published_at < ?2) = 1`,
    ).bind(...range, ids),
  ]);
  const by = (rows: any[]) => new Map<number, any>(rows.map((r) => [r.who, r]));
  const [s, r, own, appr] = [by(shared.results), by(reviews.results), by(ownUsage.results), by(approvedUsage.results)];
  const cards = await withEdges(db, firsts.results);
  const first = new Map<number, CardSpectrum>(firsts.results.map((row: any, i: number) => [row.who, cards[i]]));
  return new Map(
    userIds.map((id) => {
      const sh = s.get(id);
      const used = sh ? own.get(id) : appr.get(id);
      return [
        id,
        {
          shared: sh?.shared ?? 0,
          thisYear: sh?.this_year ?? 0,
          reviewed: r.get(id)?.reviewed ?? 0,
          approved: r.get(id)?.approved ?? 0,
          views: hasUsage ? (used?.views ?? 0) : null,
          downloads: hasUsage ? (used?.downloads ?? 0) : null,
          first: first.get(id) ?? null,
        },
      ];
    }),
  );
}
