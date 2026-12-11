import { Hono, type Context } from "hono";
import { csrf } from "hono/csrf";
import { raw } from "hono/html";
import { loadUser, type AppEnv } from "../auth";
import openapiV1 from "../api/openapi-v1.json";
import { openapiV2 } from "../api/v2";
import { MODIFIED_SQL, isoTime } from "../api/dates";
import { SITE } from "../api/format";
import { IS_DEVELOPMENT, IS_PRODUCTION, localise } from "../site";
import { xml } from "../api/metadata";
import { serveFile } from "../files";
import { browsePage } from "./browse";
import { Avatar, Formula, Layout, TYPE_NAMES, TypeBadge, devBanner, staffPages } from "./layout";
import { homePage } from "./home";
import { admin } from "../admin";
import { contact } from "../contact";
import { news } from "../news";
import { instruments } from "../instruments";
import { edit } from "../submit/edit";
import { submit } from "../submit/index";
import { account } from "./account";
import { spectrumPage } from "./spectrum";
import { downloadSpectrum } from "./download";
import { relatedSpectraJson, suggestSpectra } from "./suggest";
import { spectrumUsagePage, statsPage } from "./stats";
import { recordPage } from "../usage";
import { settings } from "./settings";
import { HAS_PAGE_SQL, LINK_FIELDS, STAFF_ROLES, hasProfile, linkText, linkUrl, parseLinks } from "./profile";
import { LinkIcon } from "./link-icons";
import { authorSlug } from "../submit/store";
import { decodeEntities } from "./entities";
import { authorMarkdown, authorNews, markdownHeaders, spectrumMarkdown } from "./markdown";
import { GRAVATAR_EMAIL_SQL, avatarUrl } from "../auth";
import { MAIL_ADDRESS } from "../email";
import { drafts } from "../submit/drafts";
import { og } from "../og/index";
import { unsubscribe } from "../email-summaries/unsubscribe";
import { christmasUnsubscribe } from "../christmas-card/routes";
import { emailSummaryPages } from "../email-summaries/archive";
import { parseAccession } from "../accession";

export const pages = new Hono<AppEnv>();
type C = Context<AppEnv>;

pages.use(async (c, next) => {
  await next();
  recordPage(c);
});
pages.route("/og", og);
pages.route("/email-summaries/unsubscribe", unsubscribe);
pages.route("/christmas-card/unsubscribe", christmasUnsubscribe);
pages.use(csrf());
pages.use(loadUser);
pages.route("/", account);
pages.route("/", settings);
pages.route("/", submit);
pages.route("/", instruments);
pages.route("/", edit);
pages.route("/", drafts);
pages.route("/", admin);
pages.route("/", contact);
pages.route("/", news);
pages.route("/", emailSummaryPages);

const markdown = (render: (db: D1Database, slug: string) => Promise<string | null>) => async (c: C) => {
  const body = await render(c.env.DB, c.req.param("file")!.slice(0, -3));
  return body ? c.body(body, 200, markdownHeaders) : c.notFound();
};
const mdLink = (path: string) => <link rel="alternate" type="text/markdown" href={path} />;

pages.get("/", homePage);
pages.get("/spectra/", browsePage);
pages.get("/spectra", (c) => c.redirect(`/spectra/${new URL(c.req.url).search}`, 301));
// Before the routes that add a missing trailing slash, which would catch "slug.md".
pages.get("/spectra/:file{.+\\.md}", markdown(spectrumMarkdown));
pages.get("/author/:file{.+\\.md}", markdown(authorMarkdown));
pages.get("/search/spectra.json", suggestSpectra);
pages.get("/submit-data/related.json", relatedSpectraJson);
pages.get("/spectra/:slug/", spectrumPage);
pages.get("/spectra/:slug/download/:format{msa|csv|json|hspy|xdi}", downloadSpectrum);
pages.get("/spectra/:slug/usage/", spectrumUsagePage);
pages.get("/spectra/:slug", (c) => c.redirect(`/spectra/${encodeURIComponent(c.req.param("slug"))}/`, 301));
pages.get("/wp-content/uploads/*", serveFile);
pages.get("/files/*", serveFile);
pages.get("/submissions/*", serveFile);

pages.get("/stats/", statsPage);

const MIRROR = "https://github.com/EELSdb/eelsdb-spectra";

pages.get("/downloads/", (c) =>
  c.html(
    <Layout user={c.get("user")} title="Bulk download" path="/downloads/" card="page/downloads">
      <div class="prose">
        <h1>Bulk download</h1>
        <p>
          Every public spectrum in one zip file: the data files, all metadata in the <a href="/docs/api/v2/">API v2</a> format (including where
          each acquisition value came from), and a README with the licence and how to cite. The files are a copy in the{" "}
          <a href={MIRROR}>eelsdb-spectra</a> repository on GitHub, updated every day.
        </p>
        <p class="download-row">
          <a class="button" href={`${MIRROR}/archive/refs/heads/main.zip`}>Download the zip from GitHub</a>
        </p>
        <p>
          To keep a copy up to date, clone the repository (<code>git clone {MIRROR}.git</code>) and run <code>git pull</code> now and then: it fetches
          only the spectra that changed.
        </p>
        <p>
          Most spectra are open data, under the <a href="https://opendatacommons.org/licenses/odbl/">Open Database License (ODbL)</a>. Please cite the contributors'
          papers and the EELS Data Base (<a href="/docs/about/citation/">how to cite</a>). To fetch selected spectra instead, use the{" "}
          <a href="/docs/use/api/">API</a>.
        </p>
      </div>
    </Layout>,
  ),
);

// Old addresses of pages that moved, mostly to the docs site (docs-site/). A fragment such as /about/#cite survives
// the redirect, and the docs About page forwards #cite and #logo to their own pages.
const MOVED: Record<string, string> = {
  "/about/": "/docs/about/",
  "/citation/": "/docs/about/citation/",
  "/logo/": "/docs/about/logo/",
  "/logo": "/docs/about/logo/",
  "/brand/": "/docs/about/logo/",
  "/brand": "/docs/about/logo/",
  "/api/": "/docs/api/v1/",
  "/api/v2/": "/docs/api/v2/",
  "/links/": "/docs/about/related/",
  "/mailing-list/": "/email-summaries/",
};
for (const [from, to] of Object.entries(MOVED)) pages.get(from, (c) => c.redirect(to, 301));

pages.get("/api/openapi-v2.json", (c) => c.json(openapiV2()));
pages.get("/api/openapi-v1.json", (c) => c.json(IS_PRODUCTION ? openapiV1 : JSON.parse(localise(JSON.stringify(openapiV1)))));

// Static files that link to the site, routed here by assets.run_worker_first.
pages.get("/robots.txt", async (c) => (IS_PRODUCTION ? c.env.ASSETS.fetch(c.req.raw) : c.text("User-agent: *\nDisallow: /\n")));
pages.on("GET", ["/llms.txt", "/docs/*"], async (c) => {
  const res = await c.env.ASSETS.fetch(c.req.raw);
  if (res.status === 404) return c.notFound();
  const banner = IS_DEVELOPMENT && res.headers.get("Content-Type")?.startsWith("text/html");
  if ((IS_PRODUCTION && !banner) || !/^text\/|json|xml/.test(res.headers.get("Content-Type") ?? "")) return res;
  const headers = new Headers(res.headers);
  headers.delete("Content-Length");
  headers.delete("ETag");
  let text = localise(await res.text());
  if (banner) text = text.replace(/<body[^>]*>/, (body) => body + devBanner(true));
  return new Response(text, { status: res.status, headers });
});

pages.get("/sitemap.xml", async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT s.slug, ${MODIFIED_SQL} AS modified FROM spectra s WHERE s.status = 'published' ORDER BY s.id`,
  ).all<{ slug: string; modified: string }>();
  const { results: posts } = await c.env.DB.prepare(
    "SELECT slug, COALESCE(updated_at, published_at) AS modified FROM news WHERE status = 'published' ORDER BY published_at",
  ).all<{ slug: string; modified: string }>();
  const url = (loc: string, modified?: string) => `<url><loc>${xml(loc)}</loc>${modified ? `<lastmod>${isoTime(modified)}</lastmod>` : ""}</url>`;
  const body = [`${SITE}/`, `${SITE}/spectra/`].map((u) => url(u)).concat(results.map((r) => url(`${SITE}/spectra/${encodeURIComponent(r.slug)}/`, r.modified)))
    .concat(url(`${SITE}/news/`), posts.map((p) => url(`${SITE}/news/${encodeURIComponent(p.slug)}/`, p.modified)));
  return c.body(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body.join("\n")}\n</urlset>\n`, 200, {
    "Content-Type": "application/xml; charset=utf-8",
  });
});

const STAFF_GROUPS = [
  { role: "admin", title: "Administrators", about: "Administrators run the site: they manage accounts and roles, and they moderate too." },
  { role: "moderator", title: "Moderators", about: "Moderators check each submitted spectrum before it is published." },
];

pages.get("/moderators/", async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT u.id, u.display_name, u.slug, u.role, u.use_gravatar, u.avatar_key,
            CASE WHEN u.use_gravatar THEN ${GRAVATAR_EMAIL_SQL} END AS email
     FROM users u WHERE u.role IN ('moderator', 'admin') ORDER BY u.display_name`,
  ).all<any>();
  // Staff made before every moderator and admin got a username get one here, once, so their names can link to a page.
  const people = await Promise.all(
    results.map(async (u) => ({
      ...u,
      slug: u.slug ?? (await authorSlug(c.env.DB, u)),
      avatar: await avatarUrl(u.avatar_key, u.email, u.use_gravatar),
    })),
  );
  const staff = staffPages(c.get("user")?.role);
  return c.html(
    <Layout user={c.get("user")} title="Moderators" path="/moderators/" card="page/moderators">
      <div class="prose">
        <h1>Moderators</h1>
        <p class="lede">
          The people who look after the EELS Data Base. To reach them, see <a href="/contact/">Contact</a>.
        </p>
        {staff.length > 0 && (
          <p class="notice info staff-links">
            Your staff pages:{" "}
            {staff.map(([href, label], i) => <>{i > 0 && " · "}<a href={href}>{label}</a></>)}
          </p>
        )}
        {people.length ? (
          STAFF_GROUPS.map((g) => {
            const members = people.filter((u) => u.role === g.role);
            return (
              members.length > 0 && (
                <section aria-labelledby={`h-${g.role}`}>
                  <h2 id={`h-${g.role}`}>{g.title}</h2>
                  <p class="muted">{g.about}</p>
                  <ul class="mod-list">
                    {members.map((u) => {
                      const face = (
                        <>
                          <Avatar name={u.display_name} seed={u.slug ?? u.display_name} src={u.avatar} />
                          <span class="by-name">{u.display_name}</span>
                        </>
                      );
                      return <li><a class="by" href={`/author/${u.slug}/`}>{face}</a></li>;
                    })}
                  </ul>
                </section>
              )
            );
          })
        ) : (
          <p class="muted">No moderators yet.</p>
        )}
        <section aria-labelledby="h-join">
          <h2 id="h-join">Become a moderator</h2>
          <p>
            Moderators are EELS and X-ray absorption specialists who give some of their time to check new spectra. If you would like to help,{" "}
            <a href="/contact/?topic=moderator">get in touch</a> and tell us about your experience. The <a href="/docs/moderate/review/">moderator guide</a> shows what the work involves.
          </p>
        </section>
      </div>
    </Layout>,
  );
});


async function authorPage(c: C) {
  const slug = c.req.param("slug");
  const db = c.env.DB;
  const person = await db.prepare(
    `SELECT u.id, u.display_name, u.job_title, u.affiliation, (SELECT i.subject FROM identities i WHERE i.user_id = u.id AND i.provider = 'orcid') AS orcid, u.links_json, u.use_gravatar, u.avatar_key, u.role,
            u.allow_contact, u.show_email, ${GRAVATAR_EMAIL_SQL} AS address, (${MAIL_ADDRESS}) AS mail_address
     FROM users u WHERE u.slug = ?`,
  ).bind(slug).first<any>();
  if (!person) {
    const renamed = await db.prepare("SELECT u.slug FROM user_slug_history h JOIN users u ON u.id = h.user_id WHERE h.slug = ?").bind(slug).first<string>("slug");
    if (renamed) return c.redirect(`/author/${renamed}/`, 301);
  }
  const { results } = await db.prepare(
    `SELECT slug, title, type, formula, author_display, published_at FROM spectra
     WHERE status = 'published' AND (author_slug = ? OR owner_id = ?) ORDER BY published_at DESC, id DESC`,
  ).bind(slug, person?.id ?? -1).all<any>();
  const role = STAFF_ROLES[person?.role];
  if (!results.length && !hasProfile(person) && !role) return c.notFound();
  const name = person?.display_name ?? results[0].author_display;
  const links = person ? parseLinks(person.links_json) : {};
  const [avatar, news] = await Promise.all([person ? avatarUrl(person.avatar_key, person.address, person.use_gravatar) : null, authorNews(db, slug!, person?.id ?? null)]);
  const viewer = c.get("user");
  const own = !!person && viewer?.id === person.id;
  const edit = own ? "/account/settings/profile/" : person && viewer?.role === "admin" ? `/admin/users/${person.id}/` : null;
  const contactable = !!person?.allow_contact && !!person.mail_address && !own;
  const shownEmail = viewer && person?.show_email ? person.address : null;
  const facts = (person ? [person.job_title, person.affiliation] : []).filter(Boolean).join(" · ");
  return c.html(
    <Layout user={viewer} title={name} path="/author/" card={`author/${encodeURIComponent(slug!)}`} head={mdLink(`/author/${slug}.md`)}>
      {c.req.query("notice") === "sent" && contactable && (
        <p class="notice success" role="status">Message sent. {name} replies to your email address if they want to.</p>
      )}
      <div class="profile-head">
        <Avatar name={name} seed={slug!} src={avatar?.replace("s=64", "s=160")} class="av-large" />
        <div>
          <h1 class="profile-name">
            {name}
            {role && <span class="chip role-badge" title={`${role} of the EELS Data Base`}>{role}</span>}
          </h1>
          {facts && <p class="lede profile-facts">{facts}</p>}
          {person && (person.orcid || Object.keys(links).length > 0) && (
            <ul class="profile-links">
              {person.orcid && <li><a href={`https://orcid.org/${person.orcid}`} rel="me"><LinkIcon name="orcid" />ORCID {person.orcid}</a></li>}
              {LINK_FIELDS.filter((f) => links[f.key]).map((f) => (
                <li><a href={linkUrl(f.key, links[f.key])} rel="me noopener"><LinkIcon name={f.key} />{linkText(f.key, links[f.key])}</a></li>
              ))}
            </ul>
          )}
          {viewer && (contactable || shownEmail) && (
            <p class="profile-contact">
              {contactable && <a class="button secondary" href={`/author/${slug}/contact/`}>Contact {name}</a>}
              {shownEmail && <a href={`mailto:${shownEmail}`}>{shownEmail}</a>}
            </p>
          )}
          {!viewer && contactable && (
            <p class="hint"><a href={`/login/?next=${encodeURIComponent(`/author/${slug}/contact/`)}`}>Sign in</a> to contact {name} through EELSdb.</p>
          )}
        </div>
        {edit && <a class="button secondary profile-edit" href={edit}>Edit</a>}
      </div>
      {results.length ? (
        <>
          <h2>Contributed spectra</h2>
          <p class="muted">
            {results.length === 1 ? "1 spectrum" : `${results.length} spectra`} · <a href={`/spectra/?author=${slug}`}>Filter in browse</a>
          </p>
          <div class="table-scroll">
            <table>
              <thead>
                <tr><th>Type</th><th>Title</th><th>Formula</th><th class="num">Added</th></tr>
              </thead>
              <tbody>
                {results.map((s) => (
                  <tr>
                    <td><TypeBadge type={s.type} /></td>
                    <td class="title"><a href={`/spectra/${encodeURIComponent(s.slug)}/`}>{s.title}</a></td>
                    <td class="formula-cell"><Formula formula={s.formula} /></td>
                    <td class="num">{String(s.published_at).slice(0, 10)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : (
        <p class="muted">No published spectra yet.</p>
      )}
      {news.length > 0 && (
        <>
          <h2>News articles by {name}</h2>
          <div class="table-scroll">
            <table>
              <thead>
                <tr><th>Title</th><th class="num">Date</th></tr>
              </thead>
              <tbody>
                {news.map((n) => (
                  <tr>
                    <td class="title"><a href={`/news/${encodeURIComponent(n.slug)}/`}>{n.title}</a></td>
                    <td class="num">{String(n.published_at).slice(0, 10)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </Layout>,
  );
}
pages.get("/author/:slug/", authorPage);
pages.get("/author/:slug", (c) => c.redirect(`/author/${c.req.param("slug")}/`, 301));

const gone = (c: C) =>
  c.html(
    <Layout user={c.get("user")} title="Removed" path="">
      <div class="prose">
        <h1>This page has been removed</h1>
        <p>
          The forum, events, jobs board and list of registered users were closed when the EELS Data Base moved to its new website. The spectra
          are all still here: <a href="/spectra/">browse them</a>.
        </p>
      </div>
    </Layout>,
    410,
  );
for (const path of ["/forum", "/forum/*", "/events", "/events/*", "/jobs", "/jobs/*", "/registered-users", "/registered-users/"]) pages.get(path, gone);

// Short addresses for reference numbers, such as eelsdb.eu/EELSDB-0042 on a poster.
for (const path of ["/:ref{[Ee][Ee][Ll][Ss][Dd][Bb]-?[0-9]+}", "/:ref{[Ee][Ee][Ll][Ss][Dd][Bb]-?[0-9]+}/"]) {
  pages.get(path, async (c) => {
    const slug = await c.env.DB.prepare("SELECT slug FROM spectra WHERE accession = ? AND status = 'published'").bind(parseAccession(c.req.param("ref") ?? "")).first<string>("slug");
    return slug ? c.redirect(`/spectra/${encodeURIComponent(slug)}/`, 302) : c.notFound();
  });
}

// The archive's old addresses at the site root, from before news moved under /news/.
const newsSlug = (c: C, slug: string) => c.env.DB.prepare("SELECT slug FROM news WHERE slug = ? AND status = 'published'").bind(slug).first<string>("slug");
pages.get("/:file{.+\\.md}", async (c) => {
  const slug = await newsSlug(c, c.req.param("file").slice(0, -3));
  return slug ? c.redirect(`/news/${slug}.md`, 301) : c.notFound();
});
pages.get("/:slug/", async (c) => {
  const slug = await newsSlug(c, c.req.param("slug"));
  return slug ? c.redirect(`/news/${slug}/`, 301) : c.notFound();
});

pages.notFound((c) =>
  c.html(
    <Layout user={c.get("user")} title="Not found" path="">
      <div class="prose">
        <h1>Page not found</h1>
        <p>
          There is nothing at this address. Try <a href="/spectra/">browsing the spectra</a> or the <a href="/">home page</a>.
        </p>
      </div>
    </Layout>,
    404,
  ),
);
