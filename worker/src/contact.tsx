import { Hono } from "hono";
import { GRAVATAR_EMAIL_SQL, requireUser, type AppEnv, type User } from "./auth";
import { HAS_PAGE_SQL } from "./pages/profile";
import { emailIsLogOnly, sendEmail } from "./email";
import { getSettings, twoStepRequired } from "./settings";
import { AccountLayout, Avatar, Layout } from "./pages/layout";
import { turnstileOk } from "./turnstile";

export const contact = new Hono<AppEnv>();

export const TOPICS: Record<string, string> = {
  feature: "Feature request",
  spectrum: "A question about a spectrum",
  website: "A problem with the website",
  account: "My account",
  moderator: "Becoming a moderator",
  other: "Something else",
};
const MAX_PER_HOUR = 5;
const MAX_NAME = 100;
const MAX_MESSAGE = 5000;
const MIN_MESSAGE = 10;
const KEEP_DAYS = 365;

const validEmail = (e: string) => e.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);
/** Only a path on this site, so the "page" line in the email cannot carry a link elsewhere. */
const safePath = (v: unknown) => (typeof v === "string" && /^\/(?!\/)[^\s\\]*$/.test(v) && v.length <= 200 ? v : "");
const oneLine = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/[\r\n\t]+/g, " ").trim().slice(0, max) : "");

/** Admins who hold the role (with two-step sign-in, unless the admins switch is off, see loadUser), each with their primary confirmed address. */
export async function recipients(env: Env) {
  const need = twoStepRequired(await getSettings(env.DB), "admin");
  const { results } = await env.DB.prepare(
    `SELECT (SELECT e.email FROM user_emails e WHERE e.user_id = u.id AND e.verified = 1 ORDER BY e.is_primary DESC, e.id LIMIT 1) AS email
     FROM users u
     WHERE u.role = 'admin'
       AND (${need ? 0 : 1} OR EXISTS (SELECT 1 FROM user_totp t WHERE t.user_id = u.id AND t.enabled_at IS NOT NULL) OR EXISTS (SELECT 1 FROM passkeys p WHERE p.user_id = u.id))`,
  ).all<{ email: string | null }>();
  const found = [...new Set(results.map((r) => r.email).filter((e): e is string => !!e))];
  return found.length ? found : env.CONTACT_EMAIL ? [env.CONTACT_EMAIL] : [];
}

type Values = { name: string; email: string; topic: string; message: string; page: string };

async function prefill(c: { env: Env }, user: User | null): Promise<Partial<Values>> {
  if (!user) return {};
  const email = await c.env.DB.prepare("SELECT email FROM user_emails WHERE user_id = ? AND verified = 1 ORDER BY is_primary DESC, id LIMIT 1").bind(user.id).first<string>("email");
  return { name: user.display_name, email: email ?? "" };
}

function ContactPage(props: { user: User | null; v: Partial<Values>; errors: Record<string, string>; siteKey?: string; status?: number; logOnly?: boolean }) {
  const { v, errors } = props;
  const Err = (p: { name: string }) => (errors[p.name] ? <p class="error" id={`e-${p.name}`}>{errors[p.name]}</p> : null);
  const cls = (n: string) => `field${errors[n] ? " has-error" : ""}`;
  return (
    <Layout
      title="Contact"
      path="/contact/"
      card="page/contact"
      user={props.user}
      head={props.siteKey && <script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer></script>}
    >
      <div class="prose contact">
        <h1>Contact</h1>
        <p class="lede">This form sends an email to the people who run the EELS Data Base. A person reads every message.</p>
        <p class="notice info">
          <strong>Found a bug or want a new feature?</strong> You can <a href="https://github.com/EELSdb/website/issues">open an issue on GitHub</a>, so others can
          follow it in public. If you prefer not to use GitHub, send us an email with the form below.
        </p>
        {props.logOnly && (
          <p class="notice warning">This copy of the site does not send email. Your message is saved for the administrators to read on the site, but nobody receives it by email.</p>
        )}
        {Object.keys(errors).length > 0 && <p class="notice error-summary" role="alert">{errors.form ?? "Please fix the fields marked below."}</p>}
        <form method="post" action="/contact/" novalidate>
          <input type="hidden" name="page" value={v.page ?? ""} />
          <div class={cls("name")}>
            <label for="f-name">Your name</label>
            <input type="text" id="f-name" name="name" value={v.name ?? ""} maxlength={MAX_NAME} required autocomplete="name" aria-invalid={errors.name ? "true" : undefined} />
            <Err name="name" />
          </div>
          <div class={cls("email")}>
            <label for="f-email">Your email address</label>
            <input type="text" inputmode="email" id="f-email" name="email" value={v.email ?? ""} maxlength={254} required autocomplete="email" aria-invalid={errors.email ? "true" : undefined} />
            <p class="hint">We reply to this address. We do not send you a copy of your message.</p>
            <Err name="email" />
          </div>
          <div class={cls("topic")}>
            <label for="f-topic">What is it about?</label>
            <select id="f-topic" name="topic" required>
              {Object.entries(TOPICS).map(([k, label]) => <option value={k} selected={v.topic === k}>{label}</option>)}
            </select>
            <Err name="topic" />
          </div>
          <div class={cls("message")}>
            <label for="f-message">Message</label>
            <textarea id="f-message" name="message" rows={8} maxlength={MAX_MESSAGE} required aria-invalid={errors.message ? "true" : undefined}>{v.message ?? ""}</textarea>
            <p class="hint">Plain text, up to {MAX_MESSAGE} characters.</p>
            <Err name="message" />
          </div>
          <div class="hp" aria-hidden="true">
            <label for="f-website">Leave this empty</label>
            <input type="text" id="f-website" name="website" tabindex={-1} autocomplete="off" />
          </div>
          {props.siteKey && <div class="cf-turnstile" data-sitekey={props.siteKey} data-appearance="interaction-only"></div>}
          <Err name="turnstile" />
          <p><button class="button" type="submit">Send email</button></p>
        </form>
      </div>
    </Layout>
  );
}

contact.get("/contact/", async (c) => {
  const user = c.get("user");
  let page = safePath(c.req.query("from"));
  if (!page) {
    const ref = c.req.header("Referer");
    try {
      const u = ref ? new URL(ref) : null;
      if (u && u.origin === new URL(c.req.url).origin && !u.pathname.startsWith("/contact/")) page = safePath(u.pathname);
    } catch {}
  }
  return c.html(<ContactPage user={user} v={{ ...(await prefill(c, user)), page, topic: c.req.query("topic") }} errors={{}} siteKey={c.env.TURNSTILE_SITE_KEY} logOnly={emailIsLogOnly(c.env)} />);
});

contact.get("/contact/sent/", (c) =>
  c.html(
    <Layout title="Message sent" path="/contact/" user={c.get("user")}>
      <div class="prose">
        <h1>Message sent</h1>
        <p class="lede">Thank you. The administrators have your message.</p>
        <p>A person will reply from their own address, so look for the answer in your inbox (and in spam). We did not send you a copy.</p>
        <p><a href="/">Back to the home page</a></p>
      </div>
    </Layout>,
  ),
);

contact.post("/contact/", async (c) => {
  const user = c.get("user");
  const body = await c.req.parseBody();
  const v: Values = {
    name: oneLine(body.name, MAX_NAME),
    email: oneLine(body.email, 254).toLowerCase(),
    topic: typeof body.topic === "string" ? body.topic : "",
    message: typeof body.message === "string" ? body.message.replace(/\r\n/g, "\n").trim() : "",
    page: safePath(body.page),
  };
  const show = (errors: Record<string, string>, status: 422 | 429) => c.html(<ContactPage user={user} v={v} errors={errors} siteKey={c.env.TURNSTILE_SITE_KEY} logOnly={emailIsLogOnly(c.env)} />, status);

  // A bot that fills the hidden field is told it worked; nothing is stored or sent.
  if (typeof body.website === "string" && body.website !== "") return c.redirect("/contact/sent/", 303);

  const errors: Record<string, string> = {};
  if (!v.name) errors.name = "Please enter your name.";
  if (!validEmail(v.email)) errors.email = "Please enter a valid email address, so we can reply.";
  if (!(v.topic in TOPICS)) errors.topic = "Please choose a topic.";
  if (v.message.length < MIN_MESSAGE) errors.message = "Please write a message.";
  else if (v.message.length > MAX_MESSAGE) errors.message = `Please keep the message under ${MAX_MESSAGE} characters.`;
  const ip = c.req.header("CF-Connecting-IP") ?? "unknown";
  if (!(await turnstileOk(c.env, ip, typeof body["cf-turnstile-response"] === "string" ? body["cf-turnstile-response"] : null))) {
    errors.turnstile = "The anti-spam check failed. Please try again.";
  }
  if (Object.keys(errors).length) return show(errors, 422);

  const count = (kind: string, key: string) =>
    c.env.DB.prepare("SELECT COUNT(*) AS n FROM rate_events WHERE kind = ? AND key = ? AND at > datetime('now', '-1 hour')").bind(kind, key).first<number>("n");
  if (((await count("contact_ip", ip)) ?? 0) >= MAX_PER_HOUR || ((await count("contact_email", v.email)) ?? 0) >= MAX_PER_HOUR) {
    return show({ form: "You have sent several messages in the last hour. Please try again later." }, 429);
  }
  const { meta } = await c.env.DB.prepare(
    "INSERT INTO contact_messages (name, email, topic, message, user_id, page, status) VALUES (?, ?, ?, ?, ?, ?, 'unsent')",
  ).bind(v.name, v.email, v.topic, v.message, user?.id ?? null, v.page || null).run();
  const id = meta.last_row_id;
  await c.env.DB.batch([
    c.env.DB.prepare("INSERT INTO rate_events (kind, key) VALUES ('contact_ip', ?)").bind(ip),
    c.env.DB.prepare("INSERT INTO rate_events (kind, key) VALUES ('contact_email', ?)").bind(v.email),
  ]);

  const origin = new URL(c.req.url).origin;
  const to = await recipients(c.env);
  const text = [
    `From: ${v.name} <${v.email}>`,
    `Signed in: ${user ? `yes, ${user.display_name}, ${origin}/admin/users/${user.id}/` : "no"}`,
    `Topic: ${TOPICS[v.topic]}`,
    `Page: ${v.page ? origin + v.page : "unknown"}`,
    `All messages: ${origin}/admin/messages/`,
    "",
    v.message,
  ].join("\n");
  let delivered = 0;
  for (const address of to) {
    try {
      if (await sendEmail(c.env, { to: address, subject: `[EELSdb contact] ${TOPICS[v.topic]}`, text, replyTo: v.email, footer: "You received this email because you are an administrator of the EELS Data Base. Reply to answer the sender." })) delivered++;
    } catch (e) {
      console.error("contact email failed", e instanceof Error ? e.message : e);
    }
  }
  const status = !to.length ? "no_recipient" : delivered === to.length ? "sent" : delivered ? "partial" : "failed";
  await c.env.DB.prepare("UPDATE contact_messages SET status = ?, recipients = ?, delivered = ? WHERE id = ?").bind(status, to.length, delivered, id).run();
  return c.redirect("/contact/sent/", 303);
});

type Recipient = { id: number; display_name: string; slug: string; address: string };

/** Someone with an author page who lets signed-in people contact them, and has a confirmed address to receive it. */
const recipient = (db: D1Database, slug: string) =>
  db.prepare(`SELECT u.id, u.display_name, u.slug, ${GRAVATAR_EMAIL_SQL} AS address FROM users u WHERE u.slug = ? AND u.allow_contact = 1 AND ${HAS_PAGE_SQL}`)
    .bind(slug).first<Recipient>().then((r) => (r?.address ? r : null));

function UserContactPage(props: { user: User; to: Recipient; from: string | null; message?: string; errors: Record<string, string>; siteKey?: string; logOnly: boolean }) {
  const { to, errors } = props;
  const back = `/author/${to.slug}/`;
  return (
    <Layout
      title={`Contact ${to.display_name}`}
      path="/author/"
      user={props.user}
      head={props.siteKey && <script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer></script>}
    >
      <div class="prose contact">
        <p><a href={back}>← {to.display_name}</a></p>
        <h1>Contact {to.display_name}</h1>
        {props.from ? (
          <>
            <p class="lede">
              EELSdb emails your message to {to.display_name}, with your name and your email address ({props.from}) so they can reply.
            </p>
            {props.logOnly && <p class="notice warning">This copy of the site does not send email. Your message goes to the Worker log, and nobody receives it.</p>}
            {Object.keys(errors).length > 0 && <p class="notice error-summary" role="alert">{errors.form ?? "Please fix the fields marked below."}</p>}
            <form method="post" action={`/author/${to.slug}/contact/`} novalidate>
              <div class={`field${errors.message ? " has-error" : ""}`}>
                <label for="f-message">Message</label>
                <textarea id="f-message" name="message" rows={8} maxlength={MAX_MESSAGE} required aria-invalid={errors.message ? "true" : undefined}>{props.message ?? ""}</textarea>
                <p class="hint">Plain text, up to {MAX_MESSAGE} characters.</p>
                {errors.message && <p class="error">{errors.message}</p>}
              </div>
              <div class="hp" aria-hidden="true">
                <label for="f-website">Leave this empty</label>
                <input type="text" id="f-website" name="website" tabindex={-1} autocomplete="off" />
              </div>
              {props.siteKey && <div class="cf-turnstile" data-sitekey={props.siteKey} data-appearance="interaction-only"></div>}
              {errors.turnstile && <p class="error">{errors.turnstile}</p>}
              <p><button class="button" type="submit">Send email</button></p>
            </form>
          </>
        ) : (
          <p class="notice warning">
            {to.display_name} needs an address to reply to. <a href="/account/settings/emails/">Add or confirm an email address</a>, then come back to this page.
          </p>
        )}
      </div>
    </Layout>
  );
}

const ownAddress = (db: D1Database, userId: number) =>
  db.prepare("SELECT email FROM user_emails WHERE user_id = ? AND verified = 1 ORDER BY is_primary DESC, id LIMIT 1").bind(userId).first<string>("email");

contact.get("/author/:slug/contact/", requireUser, async (c) => {
  const user = c.get("user")!;
  const to = await recipient(c.env.DB, c.req.param("slug"));
  if (!to || to.id === user.id) return c.notFound();
  return c.html(<UserContactPage user={user} to={to} from={await ownAddress(c.env.DB, user.id)} errors={{}} siteKey={c.env.TURNSTILE_SITE_KEY} logOnly={emailIsLogOnly(c.env)} />);
});

contact.post("/author/:slug/contact/", requireUser, async (c) => {
  const user = c.get("user")!;
  const db = c.env.DB;
  const to = await recipient(db, c.req.param("slug"));
  if (!to || to.id === user.id) return c.notFound();
  const from = await ownAddress(db, user.id);
  const body = await c.req.parseBody();
  const message = typeof body.message === "string" ? body.message.replace(/\r\n/g, "\n").trim() : "";
  const show = (errors: Record<string, string>, status: 422 | 429 | 503) =>
    c.html(<UserContactPage user={user} to={to} from={from} message={message} errors={errors} siteKey={c.env.TURNSTILE_SITE_KEY} logOnly={emailIsLogOnly(c.env)} />, status);
  const sentPage = `/author/${to.slug}/?notice=sent`;
  if (typeof body.website === "string" && body.website !== "") return c.redirect(sentPage, 303);
  if (!from) return show({}, 422);

  const errors: Record<string, string> = {};
  if (message.length < MIN_MESSAGE) errors.message = "Please write a message.";
  else if (message.length > MAX_MESSAGE) errors.message = `Please keep the message under ${MAX_MESSAGE} characters.`;
  const ip = c.req.header("CF-Connecting-IP") ?? "unknown";
  if (!(await turnstileOk(c.env, ip, typeof body["cf-turnstile-response"] === "string" ? body["cf-turnstile-response"] : null))) {
    errors.turnstile = "The anti-spam check failed. Please try again.";
  }
  if (Object.keys(errors).length) return show(errors, 422);
  const recent = await db.prepare("SELECT COUNT(*) AS n FROM rate_events WHERE kind = 'user_contact' AND key = ? AND at > datetime('now', '-1 hour')")
    .bind(String(user.id)).first<number>("n");
  if ((recent ?? 0) >= MAX_PER_HOUR) return show({ form: "You have sent several messages in the last hour. Please try again later." }, 429);
  await db.prepare("INSERT INTO rate_events (kind, key) VALUES ('user_contact', ?)").bind(String(user.id)).run();

  const origin = new URL(c.req.url).origin;
  const sender = user.display_name.replace(/[\r\n]+/g, " ");
  const text = [
    `${sender}${user.slug ? ` (${origin}/author/${user.slug}/)` : ""} sent you this message through the EELS Data Base. Reply to this email to answer them at ${from}.`,
    "",
    message,
  ].join("\n");
  const footer = `You received this email because your EELSdb profile lets signed-in people contact you. To stop it, untick the box under Settings, Profile: ${origin}/account/settings/profile/#contact. To report abuse: ${origin}/contact/`;
  // Not stored: the site keeps no copy of messages between people.
  const ok = await sendEmail(c.env, { to: to.address, subject: `[EELSdb] Message from ${sender}`, text, replyTo: from, footer }).catch((e) => {
    console.error("user contact email failed", e instanceof Error ? e.message : e);
    return false;
  });
  if (!ok) return show({ form: "The email could not be sent. Please try again later." }, 503);
  return c.redirect(sentPage, 303);
});

export const deleteOldMessages = (env: Env) =>
  env.DB.prepare(`DELETE FROM contact_messages WHERE created_at < datetime('now', '-${KEEP_DAYS} days')`).run();

const MESSAGES_PER_PAGE = 50;
const plural = (n: number) => `${n} recipient${n === 1 ? "" : "s"}`;

function delivery(m: { status: string; recipients: number; delivered: number }, logOnly: boolean) {
  if (logOnly) return "Logged only: this copy of the site does not send email";
  if (m.status === "sent") return `Emailed to ${plural(m.delivered)}`;
  if (m.status === "partial") return `Emailed to ${m.delivered} of ${plural(m.recipients)}`;
  if (m.status === "failed") return `Email to ${plural(m.recipients)} failed`;
  if (m.status === "no_recipient") return "No one to email";
  return "Not sent";
}

/** "5 Nov, 09:12" (UTC), with the year when it is not this year. */
function when(t: string) {
  const d = new Date(`${String(t).replace(" ", "T")}Z`);
  const year = d.getUTCFullYear() === new Date().getUTCFullYear() ? {} : { year: "numeric" as const };
  return d.toLocaleString("en-GB", { day: "numeric", month: "short", ...year, hour: "2-digit", minute: "2-digit", timeZone: "UTC" });
}

const TRASH = (
  <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3" />
  </svg>
);

export async function MessagesPage(props: { c: { env: Env }; user: User; q: string; page: number }) {
  const { q, page } = props;
  const like = `%${q.replace(/[\\%_]/g, "\\$&")}%`;
  const where = q ? "WHERE name LIKE ?1 ESCAPE '\\' OR email LIKE ?1 ESCAPE '\\' OR message LIKE ?1 ESCAPE '\\'" : "";
  const args = q ? [like] : [];
  const db = props.c.env.DB;
  const [total, { results }] = await Promise.all([
    db.prepare(`SELECT COUNT(*) AS n FROM contact_messages ${where}`).bind(...args).first<number>("n"),
    db.prepare(
      `SELECT id, name, email, topic, message, user_id, page, status, recipients, delivered, created_at FROM contact_messages ${where}
       ORDER BY id DESC LIMIT ${MESSAGES_PER_PAGE} OFFSET ${(page - 1) * MESSAGES_PER_PAGE}`,
    ).bind(...args).all<any>(),
  ]);
  const pages = Math.max(1, Math.ceil((total ?? 0) / MESSAGES_PER_PAGE));
  const href = (n: number) => `/admin/messages/?${new URLSearchParams({ ...(q ? { q } : {}), ...(n > 1 ? { page: String(n) } : {}) })}`;
  const logOnly = emailIsLogOnly(props.c.env);
  return (
    <AccountLayout title="Contact messages" current="/admin/messages/" user={props.user}>
      <h1>Contact messages</h1>
      <p class="hint prose">
        From the <a href="/contact/">contact form</a>, newest first. Each message is also emailed to every administrator with two-step sign-in. Messages are
        deleted after a year.
      </p>
      <div class="inbox-toolbar">
        <form method="get" action="/admin/messages/" class="inline-form" role="search">
          <input type="search" name="q" value={q} aria-label="Name, email address or text" placeholder="Name, email address or text" size={32} />
          <button class="button secondary" type="submit">Search</button>
        </form>
        <span class="muted small">{(total ?? 0).toLocaleString("en")} {total === 1 ? "message" : "messages"}{q && " found"}</span>
      </div>
      {results.length ? (
        <ul class="inbox">
          {results.map((m) => {
            const topic = TOPICS[m.topic] ?? m.topic;
            return (
              <li>
                <details name="message">
                  <summary>
                    <Avatar name={m.name} seed={m.email} />
                    <span class="inbox-from"><strong>{m.name}</strong><span>{m.email}</span></span>
                    <span class="inbox-subject"><span class="chip">{topic}</span> {m.message}</span>
                    <time datetime={`${String(m.created_at).replace(" ", "T")}Z`} title={`${m.created_at} UTC`}>{when(m.created_at)}</time>
                  </summary>
                  <div class="inbox-body">
                    <p class="message-text">{m.message}</p>
                    <p class="muted small">
                      <a href={`mailto:${m.email}`}>{m.email}</a>
                      {m.user_id && <> · <a href={`/admin/users/${m.user_id}/`}>Their account</a></>}
                      {m.page && <> · Previous page was <a href={m.page}>{m.page}</a></>}
                      {" · "}{delivery(m, logOnly)}
                    </p>
                    <a class="button" href={`mailto:${m.email}?subject=${encodeURIComponent(`Re: ${topic}`)}`}>Reply</a>
                  </div>
                </details>
                <form class="inbox-delete" method="post" action={`/admin/messages/${m.id}/delete/`} onsubmit="return confirm('Delete this message for good?')">
                  <input type="hidden" name="back" value={href(page)} />
                  <button class="icon-button" type="submit" title="Delete" aria-label={`Delete the message from ${m.name}`}>{TRASH}</button>
                </form>
              </li>
            );
          })}
        </ul>
      ) : (
        <p class="muted">{q ? "No messages match." : "No messages yet."}</p>
      )}
      {pages > 1 && (
        <nav class="pager" aria-label="Pages">
          {page > 1 && <a href={href(page - 1)} rel="prev">Previous</a>}
          <span aria-current="page">Page {page} of {pages}</span>
          {page < pages && <a href={href(page + 1)} rel="next">Next</a>}
        </nav>
      )}
    </AccountLayout>
  );
}

export const deleteMessage = (env: Env, id: number) => env.DB.prepare("DELETE FROM contact_messages WHERE id = ?").bind(id).run();
