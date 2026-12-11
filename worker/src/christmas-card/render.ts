import { FONT, T, button, e, edgeHtml, edgeText, emailHtml, formulaHtml, plainFormula } from "../email-summaries/render";
import { SITE } from "../site";
import type { CardSpectrum, ChristmasCardData, ChristmasCardMe } from "./data";

// The card's own colours stay the same in dark mode: the panel is dark already.
const X = { pine: "#173d2f", snow: "#e9f2ec", frost: "#a9c9b6", gold: "#e7b54a", berry: "#c23a2c", trunk: "#6b4a2b", leaf: ["#2e7a50", "#3a8c5e", "#256b45", "#33834f"] };
const SUB = 'style="font-size:72%;line-height:0"';
const MONTHS = "JFMAMJJASOND";
const SETTINGS = `${SITE}/account/settings/emails/#christmas-card`;
export const CHRISTMAS_SUBJECT = "Merry Christmas from EELSdb";

const n0 = (n: number) => n.toLocaleString("en-US");
const spectra = (n: number) => `${n0(n)} ${n === 1 ? "spectrum" : "spectra"}`;

function tree(elements: [string, number][]) {
  const cell = (bg: string, inner: string) =>
    `<td width="38" height="38" align="center" bgcolor="${bg}" style="width:38px;height:38px;background-color:${bg};border-radius:5px;font-family:${FONT};color:#ffffff;font-size:14px;line-height:15px;font-weight:700">${inner}</td>`;
  const gap = '<td width="4" style="width:4px;font-size:0;line-height:0">&nbsp;</td>';
  const row = (cells: string[]) => `<table role="presentation" align="center" cellpadding="0" cellspacing="0" style="margin:0 auto 4px"><tr>${cells.join(gap)}</tr></table>`;
  const rows = [`<div style="text-align:center;font-size:34px;line-height:34px;color:${X.gold};padding-bottom:2px">&#9733;&#xFE0E;</div>`];
  let i = 0;
  for (let width = 1; i < elements.length; width++) {
    const cells: string[] = [];
    for (let k = 0; k < width && i < elements.length; k++, i++) {
      const [el, n] = elements[i];
      // Every fifth tile is a red bauble, and from the second row on, another a gold one.
      const bg = i % 5 === 2 ? X.berry : i % 5 === 4 && i > 4 ? X.gold : X.leaf[i % 4];
      cells.push(cell(bg, `${e(el)}<br><span style="font-size:8px;line-height:9px;font-weight:500;opacity:.85">${n0(n)}</span>`));
    }
    rows.push(row(cells));
  }
  rows.push(row([`<td width="30" height="20" bgcolor="${X.trunk}" style="width:30px;height:20px;background-color:${X.trunk};border-radius:0 0 4px 4px;font-size:0;line-height:0">&nbsp;</td>`]));
  return rows.join("");
}

const FLAKES = "&#10052;&#xFE0E; &middot; &#10043; &middot; &#10052;&#xFE0E; &middot; &middot; &#10043; &middot; &#10052;&#xFE0E; &middot; &#10043; &middot; &#10052;&#xFE0E;";
const snow = `<div style="font-size:14px;line-height:18px;letter-spacing:14px;color:${X.frost};opacity:.55;text-align:center;height:18px;overflow:hidden">${FLAKES}</div>`;

function hero(d: ChristmasCardData) {
  return (
    `<tr><td class="px" style="padding:24px 32px 0">` +
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="${X.pine}" style="background-color:${X.pine};border-radius:10px;border-collapse:separate;border:1px solid ${X.gold}">` +
    `<tr><td style="padding:18px 16px 0">${snow}</td></tr>` +
    `<tr><td align="center" style="padding:14px 24px 0;font-family:${FONT}">` +
    `<p style="margin:0;font-size:13px;line-height:18px;font-weight:600;letter-spacing:.14em;text-transform:uppercase;color:${X.gold}">EELSdb &middot; Christmas ${d.year}</p>` +
    `<h1 class="h1" style="margin:8px 0 0;font-size:34px;line-height:40px;font-weight:700;letter-spacing:-0.025em;color:#ffffff">Merry Christmas</h1>` +
    `<p style="margin:8px 0 0;font-size:17px;line-height:25px;color:${X.snow}">Thank you for being part of EELSdb this year.</p>` +
    `</td></tr>` +
    (d.tree.length
      ? `<tr><td align="center" style="padding:24px 16px 0">${tree(d.tree)}</td></tr>` +
        `<tr><td align="center" style="padding:10px 24px 0;font-family:${FONT};font-size:13px;line-height:19px;color:${X.frost}">A tree of the ${d.tree.length} elements with the most spectra on EELSdb, with the number of spectra on each.</td></tr>`
      : "") +
    `<tr><td style="padding:14px 16px 18px">${snow}</td></tr>` +
    `</table></td></tr>`
  );
}

const p = (html: string, mt = 0) => `<p class="ink" style="margin:${mt}px 0 0;font-size:16px;line-height:25px;color:${T.ink[0]}">${html}</p>`;

function statGrid(stats: [number, string][], festive: boolean) {
  const cols = Math.min(3, stats.length);
  const cells = stats.map(([num, label], i) => {
    const [c, cls] = festive ? (i % 2 ? [T.holly[0], "xg"] : [T.berry[0], "xr"]) : [T.ink[0], "ink"];
    return (
      `<td class="k-bg" width="${Math.floor(100 / cols)}%" valign="top" bgcolor="${T.sunken[0]}" style="background-color:${T.sunken[0]};border-radius:8px;padding:14px 14px 12px">` +
      `<div class="${cls} stn" style="font-size:28px;line-height:32px;font-weight:700;letter-spacing:-0.02em;color:${c}">${n0(num)}</div>` +
      `<div class="mut" style="padding-top:3px;font-size:13px;line-height:18px;color:${T.muted[0]}">${label}</div></td>`
    );
  });
  const gap = '<td width="8" style="width:8px;font-size:0">&nbsp;</td>';
  const rows: string[] = [];
  for (let i = 0; i < cells.length; i += cols) rows.push(`<tr>${cells.slice(i, i + cols).join(gap)}</tr>`);
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:separate;table-layout:fixed">${rows.join(`<tr><td colspan="${cols * 2 - 1}" style="height:8px;font-size:0;line-height:0">&nbsp;</td></tr>`)}</table>`;
}

function bars(months: number[]) {
  const mx = Math.max(...months);
  const H = 90;
  const cols = months.map((v) => {
    const h = Math.max(3, Math.round((v / mx) * H));
    const c = v === mx ? X.berry : X.leaf[0];
    return `<td valign="bottom" align="center" style="padding:0 3px;height:${H}px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td height="${h}" bgcolor="${c}" style="height:${h}px;background-color:${c};border-radius:3px 3px 0 0;font-size:0;line-height:0">&nbsp;</td></tr></table></td>`;
  });
  const labels = months.map((_, i) => `<td align="center" class="mut" style="padding-top:5px;font-size:11px;line-height:14px;color:${T.muted[0]}">${MONTHS[i]}</td>`);
  return (
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="table-layout:fixed"><tr>${cols.join("")}</tr><tr>${labels.join("")}</tr></table>` +
    `<p class="mut" style="margin:8px 0 0;font-size:13px;line-height:19px;color:${T.muted[0]}">Views each month. The busiest month is in red.</p>`
  );
}

function chips(edges: ChristmasCardData["firstEdges"]) {
  return edges
    .slice(0, 12)
    .map(
      (x) =>
        `<span class="k-bg ink" style="display:inline-block;background-color:${T.sunken[0]};color:${T.ink[0]};border-radius:999px;padding:3px 10px;margin:0 4px 6px 0;font-size:13px;line-height:18px;font-weight:600;white-space:nowrap">` +
        `<span style="color:${X.gold}">&#9733;&#xFE0E;</span> ${edgeHtml(x)}&nbsp;<span class="mut" style="color:${T.muted[0]};font-weight:500">${n0(x.n)}</span></span>`,
    )
    .join("");
}

const edgesLabel = (s: CardSpectrum, html: boolean) => (s.edges.length ? `${s.edges.map(html ? edgeHtml : edgeText).join(", ")} ${s.edges.length === 1 ? "edge" : "edges"}` : "");
const phaseLabel = (s: CardSpectrum) => (s.phase && s.phase !== "solid" ? `${s.phase[0].toUpperCase()}${s.phase.slice(1)} phase` : "");

function spectrumCard(label: string, s: CardSpectrum, usage: string) {
  const url = `${SITE}/spectra/${encodeURIComponent(s.slug)}/`;
  const meta = [formulaHtml(s.formula), edgesLabel(s, true), e(phaseLabel(s)), e(usage)].filter(Boolean).join(" &middot; ");
  const alt = [`Plot of ${s.title}`, edgesLabel(s, false)].filter(Boolean).join(", ");
  return (
    `<table role="presentation" class="s-bg b-line" width="100%" cellpadding="0" cellspacing="0" style="background-color:${T.surface[0]};border:1px solid ${T.line[0]};border-radius:6px;border-collapse:separate;table-layout:fixed">` +
    `<tr><td style="padding:16px 20px 0"><p class="mut" style="margin:0;font-size:13px;line-height:18px;font-weight:600;letter-spacing:.08em;text-transform:uppercase;color:${T.muted[0]}">${label}</p>` +
    `<a class="ink" href="${url}" style="display:block;padding-top:4px;font-size:20px;line-height:25px;font-weight:600;color:${T.ink[0]};text-decoration:none">${e(s.title)}</a>` +
    `<div class="mut" style="padding-top:2px;font-size:14px;line-height:20px;color:${T.muted[0]}">${meta}</div></td></tr>` +
    `<tr><td style="padding:10px 0 0"><a href="${url}"><img src="${SITE}/og/email-summaries/plot/${encodeURIComponent(s.slug)}.png" width="532" alt="${e(alt)}" style="display:block;width:100%;max-width:532px;height:auto;border:0;border-radius:0 0 5px 5px;font-size:13px;color:${T.muted[0]}"></a></td></tr></table>`
  );
}

/** What the person did, in sentences, and what their numbers cover. */
export function yourYear(m: ChristmasCardMe, year: number) {
  const lines: string[] = [];
  const mixed = m.thisYear > 0 && m.thisYear < m.shared;
  if (m.shared)
    lines.push(
      !m.thisYear ? `You have shared ${spectra(m.shared)} on EELSdb.`
      : m.shared === 1 ? "You shared your first spectrum on EELSdb this year."
      : mixed ? `You shared ${spectra(m.thisYear)} on EELSdb this year, bringing you to a total of ${n0(m.shared)}.`
      : `You shared ${spectra(m.shared)} on EELSdb this year.`,
    );
  if (m.reviewed) {
    const what = `reviewed ${n0(m.reviewed)} ${m.reviewed === 1 ? "submission" : "submissions"}${m.approved ? ` and approved ${n0(m.approved)}` : ""}.`;
    lines.push(m.shared ? `You also ${what}` : `This year you ${what}`);
  }
  const numbers = m.views !== null && !m.first && (m.shared > 0 || m.approved > 0);
  const lead = !numbers ? "" : !m.shared ? `In ${year} the spectra you approved had:` : m.reviewed || mixed ? `In ${year} your spectra had:` : `In ${year} they had:`;
  return { lines, lead, numbers };
}

export type ChristmasCardRecipient = { email: string; unsubscribeUrl: string };

export function renderChristmasCard(d: ChristmasCardData, m: ChristmasCardMe, to: ChristmasCardRecipient) {
  const { lines, lead, numbers } = yourYear(m, d.year);
  const u = d.usage;
  const firstUsage = m.first && m.views !== null ? `${n0(m.first.views)} views, ${n0(m.first.downloads)} downloads in ${d.year}` : "";
  const you = lines.length
    ? `<tr><td class="px" style="padding:28px 32px 0">${p([...lines, lead].filter(Boolean).join(" "))}` +
      (numbers ? `<div style="padding-top:14px">${statGrid([[m.views!, "views"], [m.downloads!, "downloads"]], false)}</div>` : "") +
      (m.first ? `<div style="padding-top:14px">${spectrumCard("Your spectrum", m.first, firstUsage)}</div>` : "") +
      `</td></tr>`
    : "";

  const stats = (
    [
      [d.spectra, "new spectra"],
      [d.elements, "elements"],
      [d.firstEdges.length, "first-ever edges"],
      [u?.views ?? 0, "views"],
      [u?.downloads ?? 0, "downloads"],
      [u?.countries ?? 0, "from countries"],
      [d.accounts, "new accounts"],
      [u?.api ?? 0, "API requests"],
      [u?.busiest?.n ?? 0, "views on the busiest day"],
    ] as [number, string][]
  ).filter(([n]) => n > 0);
  const subtitle = d.spectra && u ? p("New spectra, and the people who came to use them.", 6) : "";
  const top = d.top ? spectrumCard(d.top.isNew ? "Most viewed new spectrum" : "Most viewed spectrum", d.top, `${n0(d.top.views)} views in ${d.year}`) : "";

  const body = [
    hero(d),
    you,
    stats.length
      ? `<tr><td class="px" style="padding:36px 32px 0"><h2 class="ink" style="margin:0;font-size:22px;line-height:28px;font-weight:700;letter-spacing:-0.02em;color:${T.ink[0]}">EELSdb in ${d.year}</h2>${subtitle}</td></tr>` +
        `<tr><td class="px" style="padding:16px 32px 0">${statGrid(stats, true)}</td></tr>`
      : "",
    u && u.months.some(Boolean) ? `<tr><td class="px" style="padding:24px 32px 0">${bars(u.months)}</td></tr>` : "",
    d.firstEdges.length
      ? `<tr><td class="px" style="padding:28px 32px 0"><p class="ink" style="margin:0 0 10px;font-size:16px;line-height:24px;font-weight:600;color:${T.ink[0]}">Firsts on EELSdb this year</p>${chips(d.firstEdges)}</td></tr>`
      : "",
    top ? `<tr><td class="px" style="padding:18px 32px 0">${top}</td></tr>` : "",
    `<tr><td class="px" style="padding:36px 32px 0" align="center">` +
      `<div style="font-size:16px;line-height:20px;letter-spacing:10px;color:${X.berry}">&#10052;&#xFE0E; <span style="color:${X.leaf[0]}">&#9733;&#xFE0E;</span> &#10052;&#xFE0E;</div>` +
      `<p class="ink" style="margin:12px 0 0;font-size:18px;line-height:27px;color:${T.ink[0]}">From everyone who looks after EELSdb: thank you, and a merry Christmas and a happy new year.</p>` +
      `<p class="mut" style="margin:8px 0 18px;font-size:15px;line-height:22px;color:${T.muted[0]}">The EELSdb team</p>` +
      `<table role="presentation" align="center" cellpadding="0" cellspacing="0"><tr><td>${button(`${SITE}/stats/`, "See the full statistics", true)}</td></tr></table>` +
      `</td></tr>`,
  ].join("\n");

  const why = m.shared ? "You get this once a year because you have shared spectra on EELSdb." : "You get this once a year because you help run EELSdb.";
  const preheader = `${lines.length ? lines.join(" ") : "Thank you for being part of EELSdb this year."} Here is EELSdb's ${d.year} in numbers.`;
  const link = (href: string, label: string) => `<a class="mut" href="${e(href)}" style="color:${T.muted[0]};text-decoration:underline">${label}</a>`;
  const html = emailHtml({
    subject: CHRISTMAS_SUBJECT,
    preheader,
    intro: "",
    body,
    footer: `<p style="margin:0 0 8px">Sent to ${e(to.email)}. ${why}</p><p style="margin:0 0 8px">${link(to.unsubscribeUrl, "No more Christmas emails")} &nbsp;&middot;&nbsp; ${link(SETTINGS, "Email settings")}</p>`,
  });

  const text: string[] = [`Merry Christmas from EELSdb`, "", "Thank you for being part of EELSdb this year.", ""];
  if (lines.length) {
    text.push([...lines, lead].filter(Boolean).join(" "));
    if (numbers) text.push(`${n0(m.views!)} views, ${n0(m.downloads!)} downloads`);
    if (m.first) text.push(`Your spectrum: ${m.first.title}${firstUsage ? ` (${firstUsage})` : ""}: ${SITE}/spectra/${m.first.slug}/`);
    text.push("");
  }
  if (stats.length) text.push(`EELSdb in ${d.year}`, "", ...stats.map(([n, label]) => `${n0(n)} ${label}`), "");
  if (d.firstEdges.length) text.push(`Firsts on EELSdb this year: ${d.firstEdges.slice(0, 12).map((x) => `${edgeText(x)} (${x.n})`).join(", ")}`, "");
  if (d.top) text.push(`${d.top.isNew ? "Most viewed new spectrum" : "Most viewed spectrum"}: ${d.top.title}${d.top.formula ? ` (${plainFormula(d.top.formula)})` : ""}, ${n0(d.top.views)} views: ${SITE}/spectra/${d.top.slug}/`, "");
  text.push(
    "From everyone who looks after EELSdb: thank you, and a merry Christmas and a happy new year.",
    "The EELSdb team",
    "",
    `See the full statistics: ${SITE}/stats/`,
    "",
    "-- ",
    `Sent to ${to.email}. ${why}`,
    `No more Christmas emails: ${to.unsubscribeUrl}`,
    `Email settings: ${SETTINGS}`,
  );
  return { subject: CHRISTMAS_SUBJECT, preheader, html, text: text.join("\n") + "\n" };
}
