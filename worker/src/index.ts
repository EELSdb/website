import { api } from "./api/index";
import { pages } from "./pages/index";
import { deleteOldMessages } from "./contact";
import { deleteOldDrafts } from "./submit/drafts";
import { deleteUnusedNewsImages } from "./news";
import { deleteExpiredPasswordChanges } from "./pages/settings";
import { rollupUsage } from "./usage";
import { runEmailSummary } from "./email-summaries/send";
import { runChristmasCard } from "./christmas-card/send";
import { IS_PRODUCTION, apiPath } from "./site";
import { handleEmailEvent, type EmailEvent } from "./email";
import { MODERATOR_ROTA_CRON, runModeratorRota } from "./moderator-rota";

const SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Content-Security-Policy": "frame-ancestors 'none'",
};

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    const path = apiPath(url);
    if (path) {
      url.pathname = path;
      req = new Request(url, req);
    }
    const app = path || url.hostname.startsWith("api.") || url.hostname.startsWith("www.api.") ? api : pages;
    const res = await app.fetch(req, env, ctx);
    let out = new Response(res.body, res);
    if (!out.headers.has("Content-Security-Policy") && out.headers.get("Content-Type")?.startsWith("text/html")) {
      // ponytail: every <script> in the response gets the nonce, so it only guards against injection through the DOM
      // and inline handlers. If unescaped user HTML could reach a page, pass the nonce into the JSX instead.
      const nonce = crypto.randomUUID().replaceAll("-", "");
      out.headers.set(
        "Content-Security-Policy",
        `script-src 'nonce-${nonce}' 'strict-dynamic' 'wasm-unsafe-eval'; worker-src 'self' blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'`,
      );
      out = new HTMLRewriter().on('script:not([type*="json"])', { element: (el) => void el.setAttribute("nonce", nonce) }).transform(out);
    }
    for (const [k, v] of Object.entries(SECURITY_HEADERS)) if (!out.headers.has(k)) out.headers.set(k, v);
    if (!IS_PRODUCTION) out.headers.set("X-Robots-Tag", "noindex");
    return out;
  },
  async scheduled(controller, env, ctx) {
    if (controller.cron === MODERATOR_ROTA_CRON) return ctx.waitUntil(runModeratorRota(env));
    ctx.waitUntil(deleteOldDrafts(env));
    ctx.waitUntil(deleteOldMessages(env));
    ctx.waitUntil(deleteExpiredPasswordChanges(env));
    ctx.waitUntil(deleteUnusedNewsImages(env, controller.scheduledTime));
    // Each kind must outlast the longest window counted over it.
    ctx.waitUntil(env.DB.prepare("DELETE FROM rate_events WHERE at < datetime('now', CASE kind WHEN 'email_sent' THEN '-30 days' ELSE '-1 day' END)").run());
    const usage = rollupUsage(env, controller.scheduledTime);
    ctx.waitUntil(usage);
    ctx.waitUntil(runEmailSummary(env, new Date(controller.scheduledTime)));
    // After the rollup, so the card counts yesterday's usage.
    ctx.waitUntil(usage.catch(() => {}).then(() => runChristmasCard(env, new Date(controller.scheduledTime))));
  },
  // Bounce and complaint events of Email Sending. A throw retries the whole batch.
  async queue(batch, env) {
    for (const m of batch.messages) await handleEmailEvent(env.DB, m.body);
  },
} satisfies ExportedHandler<Env, EmailEvent>;
