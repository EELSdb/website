import { Hono } from "hono";
import { raw } from "hono/html";
import type { AppEnv, User } from "../auth";
import { Layout } from "../pages/layout";
import { SITE } from "../site";
import { MONTH, emailSummaryMonths, monthEmailSummary, type EmailSummaryMonth } from "./data";
import { renderEmailSummary } from "./render";
import { monthCounts, monthName } from "./routes";

/** Every past month's summary email on the web, including months from before summary emails existed (ADR 0039). */
export const emailSummaryPages = new Hono<AppEnv>();

const listAnd = (items: string[]) => (items.length > 1 ? `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}` : items[0] ?? "");
const people = (names: string[]) => listAnd(names.length > 3 ? [...names.slice(0, 2), `${names.length - 2} others`] : names);

/** Asks for summary emails in the way that fits who is looking. */
function GetIt(props: { user: User | null; next: string }) {
  const { user } = props;
  if (!user) {
    return (
      <div class="email-summary-cta">
        <a class="button" href={`/login/?next=${encodeURIComponent(props.next)}`}>Sign in to get them by email</a>
        <p>Anyone with an EELSdb account can have them.</p>
      </div>
    );
  }
  if (!user.email_summary_address) {
    return (
      <div class="email-summary-cta">
        <a class="button secondary" href="/account/settings/emails/">Email settings</a>
        <p>Confirm an email address to get summary emails.</p>
      </div>
    );
  }
  if (user.email_summary) {
    return (
      <div class="email-summary-cta">
        <a class="button secondary" href="/account/settings/emails/#email-summaries">Email settings</a>
        <p>You get summary emails at <strong>{user.email_summary_address}</strong>.</p>
      </div>
    );
  }
  return (
    <div class="email-summary-cta">
      <form method="post" action="/account/email-summary/">
        <input type="hidden" name="on" value="1" />
        <input type="hidden" name="next" value={props.next} />
        <button class="button" type="submit">Email me summaries</button>
      </form>
      <p>Sent to {user.email_summary_address} only when something is new, at most once a month.</p>
    </div>
  );
}

emailSummaryPages.get("/email-summaries/", async (c) => {
  const month = c.req.query("month");
  if (month && MONTH.test(month)) return c.redirect(`/email-summaries/${month}/`);
  const db = c.env.DB;
  const [months, [{ results: firsts }, { results: authors }, { results: news }]] = await Promise.all([
    emailSummaryMonths(db),
    db.batch<any>([
      db.prepare(
        `SELECT month, slug FROM (SELECT substr(published_at, 1, 7) AS month, slug, ROW_NUMBER() OVER (PARTITION BY substr(published_at, 1, 7) ORDER BY published_at, id) AS i
         FROM spectra WHERE status = 'published' AND published_at IS NOT NULL) WHERE i = 1`,
      ),
      db.prepare(
        `SELECT substr(published_at, 1, 7) AS month, author_display AS name, COUNT(*) AS n FROM spectra WHERE status = 'published' AND published_at IS NOT NULL
         GROUP BY 1, 2 ORDER BY 1, 3 DESC, 2`,
      ),
      db.prepare("SELECT substr(published_at, 1, 7) AS month, title FROM news WHERE status = 'published' ORDER BY published_at DESC, id DESC"),
    ]),
  ]);
  const plotOf = new Map(firsts.map((r: { month: string; slug: string }) => [r.month, r.slug]));
  const namesOf = Map.groupBy(authors as { month: string; name: string }[], (r) => r.month);
  const newsOf = Map.groupBy(news as { month: string; title: string }[], (r) => r.month);
  const years = Map.groupBy(months, (m) => m.month.slice(0, 4));
  const user = c.get("user") ?? null;
  return c.html(
    <Layout user={user} title="Email summaries" path="/email-summaries/" description="Summaries of new spectra and news from the EELS Data Base.">
      <div class="email-summary-index">
        <h1>Email summaries</h1>
        <p class="lede">Each month's news and new spectra from the EELS Data Base, as one email. Months with nothing new send nothing.</p>
        <GetIt user={user} next="/email-summaries/" />
        {months.length === 0 && <p class="muted">Nothing yet.</p>}
        {[...years].map(([year, list]) => (
          <section class="email-summary-year" aria-labelledby={`y${year}`}>
            <h2 id={`y${year}`}>{year}</h2>
            <ul class="email-summary-months">
              {list.map((m: EmailSummaryMonth) => {
                const slug = plotOf.get(m.month);
                const titles = newsOf.get(m.month)?.map((n) => n.title) ?? [];
                const names = namesOf.get(m.month)?.map((n) => n.name) ?? [];
                return (
                  <li class="email-summary-month">
                    {slug ? <img src={`/og/email-summaries/tile/${slug}.png`} alt="" width="262" height="86" loading="lazy" /> : <span class="email-summary-month-news" aria-hidden="true">News</span>}
                    <div>
                      <h3><a href={`/email-summaries/${m.month}/`}>{monthName(m.month).replace(` ${year}`, "")}</a></h3>
                      <p class="email-summary-counts">{monthCounts(m)}</p>
                      {titles.map((t) => <p class="email-summary-highlight">{t}</p>)}
                      {names.length > 0 && <p class="email-summary-from">From {people(names)}</p>}
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
    </Layout>,
  );
});

// Follows the site's theme into the email, which otherwise follows the system's, and sizes the frame to the email.
const FRAME_SCRIPT = `(function(){var f=document.querySelector(".email-summary-frame"),b=f.dataset.src,r=document.documentElement;function set(){var t=r.dataset.theme,u=b+(t?"?scheme="+t:"");if(f.getAttribute("src")!==u)f.setAttribute("src",u)}function fit(){try{f.style.height=f.contentDocument.body.scrollHeight+"px"}catch(e){}}f.addEventListener("load",function(){fit();try{new ResizeObserver(fit).observe(f.contentDocument.body)}catch(e){}});new MutationObserver(set).observe(r,{attributes:true,attributeFilter:["data-theme"]});set();var s=document.getElementById("email-summary-pick");s.addEventListener("change",function(){location.href="/email-summaries/"+s.value+"/"})})()`;

emailSummaryPages.get("/email-summaries/:month{[0-9]{4}-[0-9]{2}}/", async (c) => {
  const month = c.req.param("month");
  const months = await emailSummaryMonths(c.env.DB);
  const i = months.findIndex((m) => m.month === month);
  if (i < 0) return c.notFound();
  const newer = months[i - 1];
  const older = months[i + 1];
  const user = c.get("user") ?? null;
  const src = `/email-summaries/${month}/email/`;
  return c.html(
    <Layout user={user} title={`${monthName(month)} summary`} path={`/email-summaries/${month}/`} description={`${monthCounts(months[i])} on the EELS Data Base in ${monthName(month)}.`}>
      <div class="email-summary-issue">
        <p class="email-summary-up"><a href="/email-summaries/">Email summaries</a></p>
        <h1>{monthName(month)}</h1>
        <p class="lede">{monthCounts(months[i])[0].toUpperCase() + monthCounts(months[i]).slice(1)}.</p>
        <nav class="email-summary-nav" aria-label="Other months">
          {older ? <a href={`/email-summaries/${older.month}/`} rel="prev">‹ {monthName(older.month)}</a> : <span />}
          <form method="get" action="/email-summaries/">
            <label class="email-summary-pick-label" for="email-summary-pick">Month</label>
            <select id="email-summary-pick" name="month">
              {months.map((m) => <option value={m.month} selected={m.month === month}>{monthName(m.month)}</option>)}
            </select>
            <noscript><button class="button secondary" type="submit">Go</button></noscript>
          </form>
          {newer ? <a href={`/email-summaries/${newer.month}/`} rel="next">{monthName(newer.month)} ›</a> : <span />}
        </nav>
        <iframe class="email-summary-frame" src={src} data-src={src} title={`The EELSdb summary email for ${monthName(month)}`} />
        <script>{raw(FRAME_SCRIPT)}</script>
        <GetIt user={user} next={`/email-summaries/${month}/`} />
      </div>
    </Layout>,
  );
});

/** The email itself, for the frame on the month's page. */
emailSummaryPages.get("/email-summaries/:month{[0-9]{4}-[0-9]{2}}/email/", async (c) => {
  const month = c.req.param("month");
  if (!(await emailSummaryMonths(c.env.DB)).some((m) => m.month === month)) return c.notFound();
  const data = await monthEmailSummary(c.env.DB, month);
  if (!data) return c.notFound();
  const scheme = c.req.query("scheme");
  let html = renderEmailSummary(data, null)
    .html.replace("<head>", '<head><base target="_top">')
    // Local servers keep the live SITE_URL, so point images and links at this server.
    .replaceAll(SITE, new URL(c.req.url).origin);
  if (scheme === "light" || scheme === "dark") html = html.replace("@media (prefers-color-scheme:dark)", scheme === "dark" ? "@media all" : "@media not all");
  return c.html(html, 200, { "Content-Security-Policy": "frame-ancestors 'self'", "X-Robots-Tag": "noindex" });
});
