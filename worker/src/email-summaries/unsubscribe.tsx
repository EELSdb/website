import { Hono } from "hono";
import { loadUser, type AppEnv } from "../auth";
import { AuthPage } from "../pages/account";
import { setEmailSummary, userForEmailSummaryToken } from "./subscription";

/**
 * Mounted before `csrf()` in pages/index.tsx: mail clients send RFC 8058 one-click unsubscribes as a POST with no Origin
 * header, which the CSRF check would reject. The token in the address is the only credential, and the action only turns mail off.
 */
export const unsubscribe = new Hono<AppEnv>();
unsubscribe.use(loadUser);

unsubscribe.get("/:token/", (c) =>
  c.html(
    <AuthPage title="Stop summary emails?" user={c.get("user") ?? undefined}>
      <h1>Stop summary emails?</h1>
      <p class="auth-lede">You will not get emails summarising new spectra and news from EELSdb any more.</p>
      <form method="post" action={`/email-summaries/unsubscribe/${encodeURIComponent(c.req.param("token"))}/`}>
        <button class="button auth-wide" type="submit">Stop summary emails</button>
      </form>
    </AuthPage>,
  ),
);

unsubscribe.post("/:token/", async (c) => {
  const found = await userForEmailSummaryToken(c.env.DB, c.req.param("token"));
  if (found) await setEmailSummary(c.env.DB, found.id, false);
  return c.html(
    <AuthPage title="Summary emails stopped" user={c.get("user") ?? undefined}>
      <h1>Summary emails have stopped</h1>
      <p class="auth-lede">You will not get it again. You can turn it back on at any time in your settings.</p>
      <a class="button secondary auth-wide" href="/account/settings/emails/#email-summaries">Email settings</a>
    </AuthPage>,
  );
});
