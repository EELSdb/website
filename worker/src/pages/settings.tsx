import { Hono, type Context } from "hono";
import { FRESH_SIGN_IN_HOURS, MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH, PROVIDERS, methodsOn, requireUser, safeNext, sessionId, sha256, signInAgainUrl, signOutOtherSessions, signedInRecently, syncEmails, unclaimedAccountForEmail, type AppEnv, type User } from "../auth";
import { mergeAccounts, outranks } from "../merge";
import { sendEmail } from "../email";
import { hashPassword } from "../password";
import { AuthPage } from "./account";
import { MAX_PASSKEYS, addPasskey, registrationOptions } from "../passkeys";
import { MAX_SECOND_STEP_FAILURES, makeRecoveryCodes, matchingStep, newSecret, otpauthUri, spendCode } from "../totp";
import { HAS_PAGE_SQL } from "./profile";
import { LicenceSection, ReviewRotaForm, longDate, pausedUntil } from "../admin-users";
import { AccountLayout, SETTINGS_PAGES, type AccountPage, type Notice } from "./layout";
import { ContactFields, DetailsFields, EmailList, LinkFields, PictureChoice, VERIFY_HOURS, MAX_EMAILS_PER_DAY, addEmail, allowEmail, emailOf, makePrimary, pictureState, removeEmail, resendVerification, saveProfile, storedProfile, text, type EmailRow, type Profile } from "../account-edit";

export const settings = new Hono<AppEnv>();
type C = Context<AppEnv>;

const THEMES = [
  ["system", "Same as your device"],
  ["light", "Light"],
  ["dark", "Dark"],
] as const;

const PASSWORD_LINK_MINUTES = 60;

const NOTICES: Record<string, Notice> = {
  profile: ["success", "Profile saved."],
  licence: ["success", "Licence saved."],
  "review-reminders": ["success", "Review reminders saved."],
  paused: ["success", "Review reminders paused."],
  resumed: ["success", "Review reminders back on."],
  "pause-bad": ["error-summary", "Pick a date between tomorrow and a year from now."],
  theme: ["success", "Appearance saved."],
  sent: ["info", `If that address can be added, we have emailed it a link. The link works for ${VERIFY_HOURS} hours.`],
  limit: ["error-summary", `You can add up to ${MAX_EMAILS_PER_DAY} addresses a day. Please try again tomorrow.`],
  "email-bad": ["error-summary", "That does not look like an email address."],
  verified: ["success", "Email address confirmed."],
  "verified-merged": ["success", "Email address confirmed. The spectra and favourites recorded with it are now on your account."],
  "verify-failed": ["error-summary", "This link has expired, was already used, belongs to another signed-in account, or the address is confirmed on another account."],
  primary: ["success", "Primary address changed."],
  removed: ["success", "Address removed."],
  "password-saved": ["success", "Password saved. You were signed out everywhere else."],
  "password-removed": ["success", "Password removed. You were signed out everywhere else. You can still sign in with an email link."],
  "password-short": ["error-summary", `A password needs ${MIN_PASSWORD_LENGTH} to ${MAX_PASSWORD_LENGTH} characters.`],
  "password-sent": ["info", `Check your email: your new password works once you open the link we sent you. The link works for ${PASSWORD_LINK_MINUTES} minutes.`],
  "password-limit": ["error-summary", "No email was sent: you have asked for several today. Please try again tomorrow."],
  "two-step-required": ["warning", "Moderators and admins need two-step sign-in. Until you set it up, your role does nothing."],
  "two-step-users": ["warning", "This site requires two-step sign-in. Set it up below before you use your account."],
  "two-step-started": ["info", "Add the secret to your authenticator app, then enter a code it shows to turn two-step sign-in on."],
  "two-step-bad-code": ["error-summary", "That code is not right. Nothing was changed."],
  "two-step-locked": ["error-summary", "Too many wrong codes. Please wait an hour."],
  "two-step-cancelled": ["info", "Set-up cancelled."],
  "two-step-off": ["success", "Two-step sign-in is off."],
  "two-step-all-on": ["success", "You will be asked for your second step after ORCID, Google and GitHub too."],
  "passkey-added": ["success", "Passkey added."],
  "passkey-removed": ["success", "Passkey removed."],
  "two-step-all-off": ["success", "You will be asked for your second step after an email link or a password only."],
  linked: ["success", "Linked."],
  "linked-orcid": ["success", "ORCID linked. You can now sign in with it."],
  "linked-google": ["success", "Google linked. You can now sign in with it."],
  "linked-github": ["success", "GitHub linked. You can now sign in with it."],
  "link-taken": ["error-summary", "That account is already linked to a different EELSdb account, so nothing was changed."],
  "link-has": ["error-summary", "Your account already has a different account of that kind linked. Nothing was changed."],
  "link-off": ["warning", "Sign-in with that service is switched off on this site, so it cannot be linked."],
  "password-off": ["warning", "Password sign-in is switched off on this site, so a password cannot be set."],
  "link-failed": ["error-summary", "The sign-in service did not confirm who you are, so nothing was linked. Please try again."],
  "token-revoked": ["success", "Token revoked."],
  "email-summary": ["success", "Saved."],
  "christmas-card": ["success", "Saved."],
  "keep-primary": ["warning", "Make another confirmed address primary before removing this one."],
};

type Page = "profile" | "emails" | "sign-in" | "two-step" | "tokens";
const pageUrl = (page: Page) => `/account/settings/${page}/` as AccountPage;
const PAGE_TITLES = Object.fromEntries(SETTINGS_PAGES.map(([href, label]) => [href, label])) as Record<AccountPage, string>;

async function renderSettings(c: C, page: Page, form?: { values: Profile; errors: Profile }, recoveryCodes?: string[], token?: { created?: string }) {
  const user = c.get("user")!;
  const db = c.env.DB;
  const [{ results: emails }, { results: identities }, { results: pw }, { results: totpRows }, { results: passkeys }, { results: tokens }] = await db.batch<any>([
    db.prepare("SELECT id, email, verified, is_primary, undeliverable_at FROM user_emails WHERE user_id = ? ORDER BY is_primary DESC, verified DESC, email").bind(user.id),
    db.prepare("SELECT provider, subject, email FROM identities WHERE user_id = ? ORDER BY provider").bind(user.id),
    db.prepare("SELECT password_hash IS NOT NULL AS has, mfa_all_methods FROM users WHERE id = ?").bind(user.id),
    db.prepare(
      `SELECT t.secret, t.enabled_at, (SELECT COUNT(*) FROM recovery_codes r WHERE r.user_id = t.user_id AND r.used_at IS NULL) AS codes_left
       FROM user_totp t WHERE t.user_id = ?`,
    ).bind(user.id),
    db.prepare("SELECT credential_id, name, created_at, last_used_at FROM passkeys WHERE user_id = ? ORDER BY created_at, name").bind(user.id),
    db.prepare("SELECT id, label, created_at, last_used_at FROM draft_tokens WHERE user_id = ? ORDER BY id DESC").bind(user.id),
  ]);
  const totp = totpRows[0] as { secret: string; enabled_at: string | null; codes_left: number } | undefined;
  const hasPassword = !!pw[0].has;
  const recent = await signedInRecently(c);
  const confirmed = emails.some((e: any) => e.verified);
  const emailSummaryAddress: string | null = user.email_summary_address ?? null;
  const v = form?.values ?? (await storedProfile(db, user.id));
  const errors = form?.errors ?? {};
  const orcidId: string | null = identities.find((i: any) => i.provider === "orcid")?.subject ?? null;
  const on: string[] = await methodsOn(c.env);
  const passwordOn = on.includes("password");
  const unlinked = Object.entries(PROVIDERS)
    .filter(([key]) => on.includes(key) && !identities.some((i: any) => i.provider === key))
    .map(([key, p]) => [key, p.label] as const);
  const origin = new URL(c.req.url).origin;
  const picture = page === "profile" ? await pictureState(db, user.id) : null;
  const christmas =
    page === "emails"
      ? await db.prepare(
          "SELECT u.christmas_card AS on_, (u.role IN ('moderator', 'admin') OR EXISTS (SELECT 1 FROM spectra s WHERE s.owner_id = u.id AND s.status = 'published')) AS eligible FROM users u WHERE u.id = ?",
        ).bind(user.id).first<{ on_: number; eligible: number }>()
      : null;
  const hasPage = page === "profile" && !!(await db.prepare(`SELECT 1 FROM users u WHERE u.id = ? AND ${HAS_PAGE_SQL}`).bind(user.id).first());
  const notice = form ? null : NOTICES[c.req.query("notice") ?? ""];
  return (
    <AccountLayout title={`${PAGE_TITLES[pageUrl(page)]} - Settings`} current={pageUrl(page)} user={user}>
      <div class="settings">
        <h1>{PAGE_TITLES[pageUrl(page)]}</h1>
        {notice && <p class={`notice ${notice[0]}`} role="status">{notice[1]}</p>}
        {page === "two-step" && (user.needs_2fa || user.setup_required) && !notice && (
          <p class="notice warning" role="status">{NOTICES[user.setup_required ? "two-step-users" : "two-step-required"][1]}</p>
        )}

        {page === "profile" && (
<>
        <p class="lede">How you appear on EELSdb: on your author page and beside the spectra you share.</p>
        {hasPage ? (
          <p><a class="button secondary" href={`/author/${user.slug}/`}>View public profile</a></p>
        ) : (
          <p class="hint">Your public page appears once you have a username and your first spectrum is published, or you fill in a job title, affiliation or link. Everything you fill in below shows on it.</p>
        )}
        <form method="post" action="/account/settings/profile/" enctype="multipart/form-data" class="profile-form">
          {Object.keys(errors).length > 0 && <p class="notice error-summary" role="alert">Some fields need attention. Nothing was saved.</p>}
          <section class="settings-section" aria-labelledby="h-avatar">
            <PictureChoice v={v} errors={errors} name={user.display_name} seed={user.slug ?? user.display_name} state={picture!} who="your" uploads heading="h2" />
          </section>

          <section class="settings-section settings-form" aria-labelledby="h-profile">
            <h2 id="h-profile">Details</h2>
            <DetailsFields v={v} errors={errors} origin={origin} who="your" />
          </section>

          <section class="settings-section settings-form" aria-labelledby="h-contact" id="contact">
            <h2 id="h-contact">How people can reach you</h2>
            <ContactFields v={v} who="your" />
          </section>

          <section class="settings-section settings-form" aria-labelledby="h-links">
            <h2 id="h-links">Links</h2>
            <LinkFields v={v} errors={errors} orcid={orcidId} linkNext={on.includes("orcid") ? pageUrl("profile") : null} orcidOff={!on.includes("orcid")} who="your" />
            <div><button class="button" type="submit">Save profile</button></div>
          </section>
        </form>
        {user.role === "admin" && <LicenceSection id={user.id} licence={user.licence} whose="your" />}
        {user.role !== "user" && <ReviewReminders user={user} />}
</>
        )}

        {page === "emails" && (
<>
        <section class="settings-section" aria-labelledby="h-addr">
          <h2 id="h-addr">Addresses</h2>
          <p class="hint">The primary address is used for your avatar, for messages about your submissions and for messages people send you through the site. Addresses are not shown on the site unless you choose to under <a href={pageUrl("profile") + "#contact"}>Profile, Contact</a>.</p>
          {emails.length > 0 && <EmailList emails={emails as EmailRow[]} base="/account/settings/emails" />}
          {recent ? (
            <form method="post" action="/account/settings/emails/" class="inline-form">
              <input type="email" name="email" required aria-label="Email address to add" autocomplete="email" placeholder="name@example.org" />
              <button class="button secondary" type="submit">Add address</button>
            </form>
          ) : (
            <p class="hint"><a href={signInAgainUrl(pageUrl("emails"))}>Sign in again</a> to add an address or change the primary one.</p>
          )}
        </section>
        <section class="settings-section" aria-labelledby="h-email-summaries" id="email-summaries">
          <h2 id="h-email-summaries">Summary emails</h2>
          {emailSummaryAddress ? (
            <form method="post" action="/account/email-summary/" class="settings-form">
              <input type="hidden" name="next" value={`${pageUrl("emails")}?notice=email-summary#email-summaries`} />
              <input type="hidden" name="on" value="0" />
              <label class="check"><input type="checkbox" name="on" value="1" checked={!!user.email_summary} /> Email me a summary of new spectra and news</label>
              <p class="hint">At most one email a month, sent to {emailSummaryAddress} and only when something new was published. Every summary email has a one-click unsubscribe link. <a href="/email-summaries/">See past summary emails</a>.</p>
              <div><button class="button secondary" type="submit">Save</button></div>
            </form>
          ) : (
            <p class="hint">Summary emails need a confirmed email address that receives mail. Add or confirm one above to turn them on. <a href="/email-summaries/">See past summary emails</a>.</p>
          )}
        </section>
        {christmas?.eligible ? (
          <section class="settings-section" aria-labelledby="h-christmas-card" id="christmas-card">
            <h2 id="h-christmas-card">Christmas card</h2>
            <form method="post" action="/account/christmas-card/" class="settings-form">
              <input type="hidden" name="next" value={`${pageUrl("emails")}?notice=christmas-card#christmas-card`} />
              <input type="hidden" name="on" value="0" />
              <label class="check"><input type="checkbox" name="on" value="1" checked={!!christmas.on_} /> Send me the EELSdb Christmas card</label>
              <p class="hint">Once a year in December, to {emailSummaryAddress ?? "your confirmed address"}: a thank-you with your year and EELSdb's year in numbers. It goes to everyone who has shared spectra or helps run the site.</p>
              <div><button class="button secondary" type="submit">Save</button></div>
            </form>
          </section>
        ) : null}
</>
        )}

        {page === "sign-in" && (
<>
        <section class="settings-section" aria-labelledby="h-signin">
          <h2 id="h-signin">Linked services</h2>
          {identities.length ? (
            <dl class="meta">
              {identities.map((i: any) => (
                <>
                  <dt>{PROVIDERS[i.provider]?.label ?? i.provider}</dt>
                  <dd>{i.email ?? (i.provider === "orcid" && user.orcid ? user.orcid : "Connected")}</dd>
                </>
              ))}
            </dl>
          ) : (
            <p class="muted">No sign-in service is linked to your account yet.</p>
          )}
          {unlinked.length > 0 && (
            <p class="link-services">
              {unlinked.map(([key, label]) => (
                <a class="button secondary" href={`/auth/${key}/link?next=${encodeURIComponent("/account/settings/sign-in/?notice=linked#h-signin")}`}>Link {label}</a>
              ))}
            </p>
          )}
        </section>

        <section class="settings-section" aria-labelledby="h-password">
          <h2 id="h-password">Password</h2>
          {!passwordOn ? (
            <p class="hint">Password sign-in is switched off on this site.{hasPassword && " You can remove the password your account still has."}</p>
          ) : !confirmed ? (
            <p class="hint">
              Confirm your email address first: you sign in with it, and the link that turns on your password goes to it.{" "}
              <a href={pageUrl("emails")}>Email addresses</a>
            </p>
          ) : (
            <>
              <p class="hint">
                {hasPassword
                  ? "You can sign in with your email address and password. To change it, save a new one here, then open the link we email you."
                  : "A password is optional. Save one here, then open the link we email you to start using it."}
              </p>
              <form method="post" action="/account/settings/password/" class="settings-form">
                <div class="field">
                  <label for="f-new-password">{hasPassword ? "New password" : "Password"}</label>
                  <input id="f-new-password" name="new_password" type="password" autocomplete="new-password" required minlength={MIN_PASSWORD_LENGTH} maxlength={MAX_PASSWORD_LENGTH} />
                  <p class="hint">{MIN_PASSWORD_LENGTH} to {MAX_PASSWORD_LENGTH} characters.</p>
                </div>
                <div><button class="button" type="submit">Save password</button></div>
              </form>
            </>
          )}
          {hasPassword && (
            <form method="post" action="/account/settings/password/remove/" class="settings-form">
              <h3>Remove your password</h3>
              <p class="hint">
                {passwordOn ? "Then you sign in with an email link or another method instead, and nobody can sign in to your account with a password." : "Then nobody can sign in to your account with a password if password sign-in is switched back on."}{" "}
                Removing it signs you out everywhere else.
              </p>
              <div><button class="button secondary" type="submit">Remove password</button></div>
            </form>
          )}
        </section>
</>
        )}

        {page === "two-step" && (
<>
        <section class="settings-section" aria-labelledby="h-two-step" id="two-step">
          <h2 id="h-two-step">Two-step sign-in</h2>
          {recoveryCodes ? (
            <>
              <p class="notice warning" role="status">Two-step sign-in is on. Save these recovery codes now: they are not shown again. Each works once, if you lose your phone.</p>
              <ul class="recovery-codes">{recoveryCodes.map((code) => <li><code>{code}</code></li>)}</ul>
            </>
          ) : totp?.enabled_at ? (
            <>
              <p class="hint">
                On. After you sign in with an email link or a password you also enter a code from your authenticator app. You have {totp.codes_left} unused recovery{" "}
                {totp.codes_left === 1 ? "code" : "codes"}. Each form below needs a current code or a recovery code.
              </p>
              {["admin", "moderator"].includes(user.role) && <p class="hint">Your moderator role needs this: turning it off ends your role until you set it up again.</p>}
              <form method="post" action="/account/settings/two-step/all-methods/" class="settings-form">
                <h3>Other sign-in services</h3>
                <label class="check">
                  <input type="checkbox" name="all_methods" value="1" checked={!!pw[0].mfa_all_methods} /> Also ask after ORCID, Google and GitHub
                </label>
                <div class="field">
                  <label for="f-code-all">Current code or recovery code</label>
                  <input id="f-code-all" name="code" type="text" autocomplete="one-time-code" autocapitalize="off" spellcheck={false} required />
                </div>
                <div><button class="button secondary" type="submit">Save</button></div>
              </form>
              <form method="post" action="/account/settings/two-step/recovery/" class="settings-form">
                <h3>New recovery codes</h3>
                <div class="field">
                  <label for="f-code-new">Current code or recovery code</label>
                  <input id="f-code-new" name="code" type="text" autocomplete="one-time-code" autocapitalize="off" spellcheck={false} required />
                </div>
                <div><button class="button secondary" type="submit">Make new recovery codes</button></div>
              </form>
              <form method="post" action="/account/settings/two-step/off/" class="settings-form">
                <h3>Turn off</h3>
                <div class="field">
                  <label for="f-code-off">Current code or recovery code</label>
                  <input id="f-code-off" name="code" type="text" autocomplete="one-time-code" autocapitalize="off" spellcheck={false} required />
                </div>
                <div><button class="button secondary" type="submit">Turn off two-step sign-in</button></div>
              </form>
            </>
          ) : totp ? (
            <>
              <p class="hint">
                In your authenticator app, scan this code, or add the secret by hand. Then enter the code the app shows.
              </p>
              <div id="totp-qr" class="totp-qr" data-uri={otpauthUri(totp.secret, user.display_name)}></div>
              <p>Secret: <code class="totp-secret">{totp.secret.match(/.{1,4}/g)!.join(" ")}</code></p>
              <p class="small"><a href={otpauthUri(totp.secret, user.display_name)}>Open in an authenticator app on this device</a></p>
              <form method="post" action="/account/settings/two-step/confirm/" class="settings-form">
                <div class="field">
                  <label for="f-code-confirm">Code</label>
                  <input id="f-code-confirm" name="code" type="text" inputmode="numeric" pattern="[0-9 ]*" autocomplete="one-time-code" required />
                </div>
                <div><button class="button" type="submit">Turn on two-step sign-in</button></div>
              </form>
              <form method="post" action="/account/settings/two-step/cancel/"><button class="link-button" type="submit">Cancel</button></form>
            </>
          ) : (
            <>
              <p class="hint">
                Protect your account with a code from an authenticator app (such as your phone's, or a password manager) as well as an email link or password.
                Moderators and admins need it.
              </p>
              {recent ? (
                <form method="post" action="/account/settings/two-step/start/"><button class="button" type="submit">Set up two-step sign-in</button></form>
              ) : (
                <p class="hint"><a href={signInAgainUrl(`${pageUrl("two-step")}#h-two-step`)}>Sign in again</a> to set up two-step sign-in.</p>
              )}
            </>
          )}
        </section>

        <section class="settings-section" aria-labelledby="h-passkeys" id="passkeys">
          <h2 id="h-passkeys">Passkeys</h2>
          <p class="hint">
            {on.includes("passkey")
              ? "A passkey signs you in with your device's fingerprint, face or screen lock instead of an email link or a password, and needs no second step."
              : "Passkey sign-in is switched off on this site, but a passkey still works as your second step after another way in."}{" "}
            It also counts as two-step sign-in for moderators and admins.
          </p>
          {passkeys.length > 0 && (
            <ul class="passkey-list">
              {passkeys.map((p: any) => (
                <li>
                  <span><strong>{p.name}</strong> <span class="muted small">added {p.created_at.slice(0, 10)}, {p.last_used_at ? `last used ${p.last_used_at.slice(0, 10)}` : "never used"}</span></span>
                  {recent && (
                    <form method="post" action="/account/settings/passkeys/remove/">
                      <input type="hidden" name="id" value={p.credential_id} />
                      <button class="link-button" type="submit" aria-label={`Remove passkey ${p.name}`}>Remove</button>
                    </form>
                  )}
                </li>
              ))}
            </ul>
          )}
          {recent ? (
            <form id="passkey-add" class="settings-form" hidden>
              <div class="field">
                <label for="f-passkey-name">Name</label>
                <input id="f-passkey-name" name="name" type="text" maxLength={60} placeholder="Laptop" required />
              </div>
              <div><button class="button" type="submit">Add a passkey</button></div>
              <p class="notice error-summary" id="passkey-error" role="alert" hidden></p>
            </form>
          ) : (
            <p class="hint"><a href={signInAgainUrl(`${pageUrl("two-step")}#h-passkeys`)}>Sign in again</a> to add or remove a passkey.</p>
          )}
          {passkeys.length > 0 && !totp?.enabled_at && recent && (
            <form method="post" action="/account/settings/two-step/all-methods/" class="settings-form">
              <h3>Other sign-in services</h3>
              <label class="check">
                <input type="checkbox" name="all_methods" value="1" checked={!!pw[0].mfa_all_methods} /> Also ask for a passkey after ORCID, Google and GitHub
              </label>
              <div><button class="button secondary" type="submit">Save</button></div>
            </form>
          )}
        </section>
</>
        )}

        {page === "tokens" && (
        <section class="settings-section lone">
          <p class="hint">
            An API token lets a script or an AI assistant use the EELSdb API as you. For now a token can only make drafts: it cannot submit,
            publish or change anything else. Treat it like a password. See <a href="/docs/share/drafts/">Prepare drafts with an assistant</a>. Your drafts are on the{" "}
            <a href="/account/drafts/">drafts page</a>.
          </p>
          {token?.created && (
            <div class="notice warning" role="status">
              <p><strong>Your new token.</strong> Copy it now: it is not shown again.</p>
              <pre id="new-token">{token.created}</pre>
            </div>
          )}
          <form method="post" action="/account/settings/tokens/" class="inline-form">
            <input type="text" name="label" placeholder="What is it for? e.g. laptop" aria-label="Token label" maxlength={80} />
            <button class="button secondary" type="submit">Make a token</button>
          </form>
          {tokens.length > 0 && (
            <div class="table-scroll">
              <table>
                <thead><tr><th>Label</th><th>Made</th><th>Last used</th><th></th></tr></thead>
                <tbody>
                  {tokens.map((t: any) => (
                    <tr>
                      <td>{t.label || <span class="muted">No label</span>}</td>
                      <td>{String(t.created_at).slice(0, 10)}</td>
                      <td>{t.last_used_at ? String(t.last_used_at).slice(0, 10) : "Never"}</td>
                      <td>
                        <form method="post" action={`/account/settings/tokens/${t.id}/revoke/`}>
                          <button class="button secondary" type="submit">Revoke</button>
                        </form>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
        )}
      </div>
      <script src="/settings.js" type="module"></script>
      <script src="/passkeys.js" type="module"></script>
    </AccountLayout>
  );
}

settings.get("/account/settings/", (c) => c.redirect(pageUrl("profile")));
for (const page of ["profile", "emails", "sign-in", "two-step", "tokens"] as const) {
  settings.get(pageUrl(page), requireUser, async (c) => c.html(await renderSettings(c, page)));
}

const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);

function ReviewReminders(props: { user: User }) {
  const u = props.user;
  const until = pausedUntil(u.review_paused_until);
  return (
    <section class="settings-section" aria-labelledby="h-review-reminders" id="review-reminders">
      <h2 id="h-review-reminders">Review reminders</h2>
      <p class="hint">When submissions are waiting for review, EELSdb emails one moderator each weekday, taking turns.</p>
      {!u.review_reminders ? (
        <div class="settings-form">
          <p>You are not in the rotation.{u.role !== "admin" && " An admin can put you back."}</p>
        </div>
      ) : until ? (
        <form method="post" action="/account/settings/review-reminders/" class="settings-form">
          <p>Paused until {longDate(until)}.</p>
          <div><button class="button secondary" type="submit" name="until" value="">Resume now</button></div>
        </form>
      ) : (
        <form method="post" action="/account/settings/review-reminders/" class="settings-form">
          <label for="pause-until">Pause reminders until</label>
          <div class="inline-form">
            <input type="date" id="pause-until" name="until" min={day(1)} max={day(365)} required />
            <button class="button secondary" type="submit">Pause</button>
          </div>
        </form>
      )}
      {u.role === "admin" && <ReviewRotaForm id={u.id} on={u.review_reminders ?? 1} whose="your" />}
    </section>
  );
}

settings.post("/account/settings/review-reminders/", requireUser, async (c) => {
  const user = c.get("user")!;
  if (user.role === "user") return c.text("Only moderators get review reminders.", 403);
  const until = String((await c.req.parseBody()).until ?? "");
  if (until && !(/^\d{4}-\d{2}-\d{2}$/.test(until) && until > day(0) && until <= day(365))) return back(c, "profile", "pause-bad", "#review-reminders");
  await c.env.DB.prepare("UPDATE users SET review_paused_until = ? WHERE id = ?").bind(until || null, user.id).run();
  return back(c, "profile", until ? "paused" : "resumed", "#review-reminders");
});

const back = (c: C, page: Page, notice: string, hash = "") => c.redirect(`${pageUrl(page)}?notice=${notice}${hash}`);

settings.post("/account/settings/profile/", requireUser, async (c) => {
  const failed = await saveProfile(c.env, c.get("user")!.id, await c.req.parseBody(), true);
  if (failed) return c.html(await renderSettings(c, "profile", failed), 422);
  return back(c, "profile", "profile");
});

settings.post("/account/settings/theme/", requireUser, async (c) => {
  const theme = String((await c.req.parseBody()).theme ?? "");
  if (THEMES.some(([t]) => t === theme)) await c.env.DB.prepare("UPDATE users SET theme = ? WHERE id = ?").bind(theme, c.get("user")!.id).run();
  return back(c, "profile", "theme");
});

settings.get("/avatars/:user/:file", async (c) => {
  const key = `${c.req.param("user")}/${c.req.param("file")}`;
  if (!/^\d+\/[\w-]+\.(png|jpg|webp)$/.test(key)) return c.notFound();
  const object = await c.env.FILES.get(`avatars/${key}`);
  if (!object) return c.notFound();
  return new Response(object.body, {
    headers: {
      "Content-Type": object.httpMetadata?.contentType ?? "application/octet-stream",
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "sandbox; default-src 'none'",
    },
  });
});

// Adding an address or making one primary needs a recent sign-in: a confirmed address signs in by email link and receives
// password links, so someone at an unattended browser could otherwise give themselves a way in.
settings.post("/account/settings/emails/", requireUser, async (c) => {
  if (!(await signedInRecently(c))) return c.redirect(signInAgainUrl(pageUrl("emails")));
  const user = c.get("user")!;
  const intro = `Someone signed in to the EELS Data Base as "${user.display_name}" and added this address.`;
  return back(c, "emails", await addEmail(c.env, new URL(c.req.url).origin, user.id, (await c.req.parseBody()).email, intro));
});

const ownEmail = (c: C) => emailOf(c.env.DB, c.get("user")!.id, Number(c.req.param("id")));

settings.post("/account/settings/emails/:id/send/", requireUser, async (c) => {
  const row = await ownEmail(c);
  if (!row) return c.notFound();
  const user = c.get("user")!;
  const sent = await resendVerification(c.env, new URL(c.req.url).origin, user.id, row, `Someone signed in to the EELS Data Base as "${user.display_name}" and added this address.`);
  // The banner sends the page it was on, and asks for JSON so it can say what happened without a reload.
  if (c.req.header("Accept")?.includes("application/json")) return c.json({ sent });
  const next = (await c.req.parseBody()).next;
  return typeof next === "string" && next ? c.redirect(safeNext(next)) : back(c, "emails", "sent");
});

settings.post("/account/settings/emails/:id/primary/", requireUser, async (c) => {
  if (!(await signedInRecently(c))) return c.redirect(signInAgainUrl(pageUrl("emails")));
  const row = await ownEmail(c);
  if (!row?.verified) return c.notFound();
  await makePrimary(c.env.DB, c.get("user")!.id, row);
  return back(c, "emails", "primary");
});

settings.post("/account/settings/emails/:id/remove/", requireUser, async (c) => {
  const row = await ownEmail(c);
  if (!row) return c.notFound();
  return back(c, "emails", await removeEmail(c.env.DB, row));
});

settings.get("/account/emails/verify/:token/", requireUser, async (c) => {
  const user = c.get("user")!;
  const db = c.env.DB;
  const found = await db.prepare(
    `SELECT e.id, e.email FROM email_verifications v JOIN user_emails e ON e.id = v.email_id
     WHERE v.token_hash = ? AND e.user_id = ? AND v.expires_at > ?`,
  ).bind(await sha256(c.req.param("token")), user.id, new Date().toISOString()).first<{ id: number; email: string }>();
  if (found === null) return back(c, "emails", "verify-failed");
  const row = found.id;
  try {
    await db.batch([
      db.prepare("UPDATE user_emails SET verified = 1 WHERE id = ?").bind(row),
      db.prepare("DELETE FROM email_verifications WHERE email_id = ?").bind(row),
    ]);
  } catch {
    // The unique index on confirmed addresses: another account confirmed it first.
    return back(c, "emails", "verify-failed");
  }
  // A confirmed address takes over from a primary that is unconfirmed or undeliverable.
  await db.prepare(
    `UPDATE user_emails SET is_primary = CASE WHEN id = ?1 THEN 1 ELSE 0 END
     WHERE user_id = ?2 AND NOT EXISTS (SELECT 1 FROM user_emails WHERE user_id = ?2 AND is_primary = 1 AND verified = 1 AND undeliverable_at IS NULL)`,
  ).bind(row, user.id).run();
  // Confirming an address proves it is theirs, so the migrated account that used it (and its spectra) joins this one.
  const migrated = await unclaimedAccountForEmail(db, found.email);
  const merge = migrated !== null && migrated !== user.id;
  if (merge) {
    const role = await db.prepare("SELECT role FROM users WHERE id = ?").bind(migrated).first<string>("role");
    const { droppedAvatar } = await mergeAccounts(db, migrated, user.id);
    if (droppedAvatar) await c.env.FILES.delete(`avatars/${droppedAvatar}`);
    if (role && outranks(role, user.role)) await db.prepare("UPDATE users SET role = ? WHERE id = ?").bind(role, user.id).run();
  }
  await syncEmails(db, user.id);
  return back(c, "emails", merge ? "verified-merged" : "verified");
});

// No recent sign-in or current password: the password only works once a link to a confirmed address is opened, and
// adding an address or making one primary needs a recent sign-in.
settings.post("/account/settings/password/", requireUser, async (c) => {
  const user = c.get("user")!;
  const db = c.env.DB;
  const password = (await c.req.parseBody()).new_password;
  if (!(await methodsOn(c.env)).includes("password")) return back(c, "sign-in", "password-off");
  const to = await db.prepare("SELECT email FROM user_emails WHERE user_id = ? AND verified = 1 ORDER BY is_primary DESC, id LIMIT 1").bind(user.id).first<string>("email");
  if (!to) return c.redirect(pageUrl("sign-in"));
  if (typeof password !== "string" || password.length < MIN_PASSWORD_LENGTH || password.length > MAX_PASSWORD_LENGTH) return back(c, "sign-in", "password-short", "#h-password");
  if (!(await allowEmail(db, user.id))) return back(c, "sign-in", "password-limit", "#h-password");
  const token = crypto.randomUUID();
  await db.prepare("INSERT OR REPLACE INTO password_changes (user_id, token_hash, password_hash, session_id, expires_at) VALUES (?, ?, ?, ?, ?)")
    .bind(user.id, await sha256(token), await hashPassword(password), await sessionId(c), new Date(Date.now() + PASSWORD_LINK_MINUTES * 60_000).toISOString())
    .run();
  await sendEmail(c.env, {
    to,
    subject: "Confirm your new EELS Data Base password",
    text: `Someone signed in to the EELS Data Base as "${user.display_name}" and saved a new password. If that was you, open this link to start using it (it works for ${PASSWORD_LINK_MINUTES} minutes, once):\n${new URL(c.req.url).origin}/account/password/${token}/\n\nIf not, ignore this email. Your password has not changed.`,
  });
  return back(c, "sign-in", "password-sent", "#h-password");
});

settings.post("/account/settings/password/remove/", requireUser, async (c) => {
  const user = c.get("user")!;
  const db = c.env.DB;
  await db.batch([
    db.prepare("UPDATE users SET password_hash = NULL WHERE id = ?").bind(user.id),
    db.prepare("DELETE FROM password_changes WHERE user_id = ?").bind(user.id),
  ]);
  await signOutOtherSessions(c, user.id);
  return back(c, "sign-in", "password-removed");
});

export const deleteExpiredPasswordChanges = (env: Env) =>
  env.DB.prepare("DELETE FROM password_changes WHERE expires_at <= ?").bind(new Date().toISOString()).run();

const DeadPasswordLink = () => (
  <AuthPage title="Link no longer works">
    <h1>This link no longer works</h1>
    <p class="auth-lede">
      It was used already, it is more than {PASSWORD_LINK_MINUTES} minutes old, or you saved a newer password since. Save your password again under
      Settings, Sign-in methods.
    </p>
    <a class="button auth-wide" href={`${pageUrl("sign-in")}#h-password`}>Sign-in methods</a>
  </AuthPage>
);

// Opening the link only shows a button, so an email scanner that follows it changes nothing.
settings.get("/account/password/:token/", async (c) => {
  const live = await c.env.DB.prepare("SELECT 1 FROM password_changes WHERE token_hash = ? AND expires_at > ?")
    .bind(await sha256(c.req.param("token")), new Date().toISOString()).first();
  if (!live || !(await methodsOn(c.env)).includes("password")) return c.html(<DeadPasswordLink />, 410);
  return c.html(
    <AuthPage title="Use your new password">
      <h1>Use your new password</h1>
      <form method="post" class="auth-form">
        <button class="button" type="submit">Use this password</button>
        <p class="hint">This extra click stops email scanners from using up your link.</p>
      </form>
    </AuthPage>,
  );
});

// No sign-in needed: the link proves the person can read the account's email, on whatever device they open it.
settings.post("/account/password/:token/", async (c) => {
  const db = c.env.DB;
  const change = await db.prepare("DELETE FROM password_changes WHERE token_hash = ? AND expires_at > ? RETURNING user_id, password_hash, session_id")
    .bind(await sha256(c.req.param("token")), new Date().toISOString())
    .first<{ user_id: number; password_hash: string; session_id: string | null }>();
  if (!change || !(await methodsOn(c.env)).includes("password")) return c.html(<DeadPasswordLink />, 410);
  await db.batch([
    db.prepare("UPDATE users SET password_hash = ? WHERE id = ?").bind(change.password_hash, change.user_id),
    db.prepare("DELETE FROM sessions WHERE user_id = ? AND id IS NOT ?").bind(change.user_id, change.session_id),
  ]);
  if ((await sessionId(c)) === change.session_id) return c.redirect(`${pageUrl("sign-in")}?notice=password-saved#h-password`);
  return c.html(
    <AuthPage title="Password saved">
      <h1>Your new password works now</h1>
      <p class="auth-lede">Sign in with your email address and the new password. Other browsers and devices were signed out, except the one where you saved it.</p>
      <a class="button auth-wide" href="/login/">Sign in</a>
    </AuthPage>,
  );
});


const stepBack = (c: C, notice: string) => back(c, "two-step", notice, "#h-two-step");

settings.post("/account/settings/two-step/start/", requireUser, async (c) => {
  const user = c.get("user")!;
  if (!(await signedInRecently(c))) return c.redirect(signInAgainUrl(`${pageUrl("two-step")}#h-two-step`));
  await c.env.DB.prepare("INSERT INTO user_totp (user_id, secret) VALUES (?, ?) ON CONFLICT (user_id) DO UPDATE SET secret = excluded.secret, last_step = 0 WHERE enabled_at IS NULL")
    .bind(user.id, newSecret()).run();
  return stepBack(c, "two-step-started");
});

settings.post("/account/settings/two-step/cancel/", requireUser, async (c) => {
  await c.env.DB.prepare("DELETE FROM user_totp WHERE user_id = ? AND enabled_at IS NULL").bind(c.get("user")!.id).run();
  return stepBack(c, "two-step-cancelled");
});

settings.post("/account/settings/two-step/confirm/", requireUser, async (c) => {
  const user = c.get("user")!;
  const db = c.env.DB;
  const pending = await db.prepare("SELECT secret FROM user_totp WHERE user_id = ? AND enabled_at IS NULL").bind(user.id).first<string>("secret");
  if (!pending) return stepBack(c, "two-step-cancelled");
  const failures = await db.prepare("SELECT COUNT(*) AS n FROM rate_events WHERE kind = 'second_step' AND key = ? AND at > datetime('now', '-1 hour')").bind(String(user.id)).first<number>("n");
  if ((failures ?? 0) >= MAX_SECOND_STEP_FAILURES) return stepBack(c, "two-step-locked");
  const code = String((await c.req.parseBody()).code ?? "").replace(/\s/g, "");
  const step = await matchingStep(pending, code, 0);
  if (step === null) {
    await db.prepare("INSERT INTO rate_events (kind, key) VALUES ('second_step', ?)").bind(String(user.id)).run();
    return stepBack(c, "two-step-bad-code");
  }
  await db.prepare("UPDATE user_totp SET enabled_at = datetime('now'), last_step = ? WHERE user_id = ? AND enabled_at IS NULL").bind(step, user.id).run();
  c.header("Cache-Control", "no-store");
  return c.html(await renderSettings(c, "two-step", undefined, await makeRecoveryCodes(db, user.id)));
});

/** The forms for an account with two-step sign-in on all need a current code or a recovery code. */
async function codeOk(c: C, body: Record<string, unknown>) {
  const result = await spendCode(c.env.DB, c.get("user")!.id, body.code);
  return result === "ok" ? null : stepBack(c, result === "locked" ? "two-step-locked" : "two-step-bad-code");
}

settings.post("/account/settings/two-step/off/", requireUser, async (c) => {
  const user = c.get("user")!;
  const refused = await codeOk(c, await c.req.parseBody());
  if (refused) return refused;
  await c.env.DB.batch([
    c.env.DB.prepare("DELETE FROM user_totp WHERE user_id = ?").bind(user.id),
    c.env.DB.prepare("DELETE FROM recovery_codes WHERE user_id = ?").bind(user.id),
    c.env.DB.prepare("UPDATE users SET mfa_all_methods = 0 WHERE id = ? AND NOT EXISTS (SELECT 1 FROM passkeys WHERE user_id = ?)").bind(user.id, user.id),
  ]);
  return stepBack(c, "two-step-off");
});

settings.post("/account/settings/two-step/recovery/", requireUser, async (c) => {
  const refused = await codeOk(c, await c.req.parseBody());
  if (refused) return refused;
  c.header("Cache-Control", "no-store");
  return c.html(await renderSettings(c, "two-step", undefined, await makeRecoveryCodes(c.env.DB, c.get("user")!.id)));
});

settings.post("/account/settings/two-step/all-methods/", requireUser, async (c) => {
  const body = await c.req.parseBody();
  const userId = c.get("user")!.id;
  // With an authenticator app the change needs a code; with passkeys only, a fresh sign-in (which used the passkey).
  if (await c.env.DB.prepare("SELECT 1 FROM user_totp WHERE user_id = ? AND enabled_at IS NOT NULL").bind(userId).first()) {
    const refused = await codeOk(c, body);
    if (refused) return refused;
  } else {
    if (!(await c.env.DB.prepare("SELECT 1 FROM passkeys WHERE user_id = ?").bind(userId).first())) return stepBack(c, "two-step-bad-code");
    if (!(await signedInRecently(c))) return c.redirect(signInAgainUrl(`${pageUrl("two-step")}#h-two-step`));
  }
  await c.env.DB.prepare("UPDATE users SET mfa_all_methods = ? WHERE id = ?").bind(body.all_methods ? 1 : 0, c.get("user")!.id).run();
  return stepBack(c, body.all_methods ? "two-step-all-on" : "two-step-all-off");
});

// Adding or removing a passkey needs a recent sign-in, like setting up two-step sign-in: someone at an
// unattended browser could otherwise add their own passkey, or remove the owner's.
settings.post("/account/settings/passkeys/options/", requireUser, async (c) => {
  if (!(await signedInRecently(c))) return c.redirect(signInAgainUrl(`${pageUrl("two-step")}#h-passkeys`));
  const count = await c.env.DB.prepare("SELECT COUNT(*) AS n FROM passkeys WHERE user_id = ?").bind(c.get("user")!.id).first<number>("n");
  if ((count ?? 0) >= MAX_PASSKEYS) return c.json({ error: `You can have up to ${MAX_PASSKEYS} passkeys.` }, 400);
  return c.json(await registrationOptions(c, c.get("user")!));
});

settings.post("/account/settings/passkeys/", requireUser, async (c) => {
  if (!(await signedInRecently(c))) return c.json({ error: `Your sign-in is more than ${FRESH_SIGN_IN_HOURS} hours old. Reload the page to sign in again.` }, 403);
  const body = await c.req.json().catch(() => ({}));
  if (!(await addPasskey(c, c.get("user")!.id, body.token, body.response, text(body.name, 60) || "Passkey"))) {
    return c.json({ error: "The passkey could not be added. Nothing was changed." }, 400);
  }
  return c.json({ ok: true });
});

settings.post("/account/settings/passkeys/remove/", requireUser, async (c) => {
  if (!(await signedInRecently(c))) return c.redirect(signInAgainUrl(`${pageUrl("two-step")}#h-passkeys`));
  await c.env.DB.prepare("DELETE FROM passkeys WHERE credential_id = ? AND user_id = ?").bind(String((await c.req.parseBody()).id ?? ""), c.get("user")!.id).run();
  return back(c, "two-step", "passkey-removed", "#h-passkeys");
});

const staleToken = (c: C) => c.redirect(signInAgainUrl(pageUrl("tokens")));

settings.post("/account/settings/tokens/", requireUser, async (c) => {
  const user = c.get("user")!;
  if (!(await signedInRecently(c))) return staleToken(c);
  const label = String((await c.req.parseBody()).label ?? "").trim().slice(0, 80) || null;
  const token = "eelsdb_draft_" + [...crypto.getRandomValues(new Uint8Array(24))].map((b) => b.toString(16).padStart(2, "0")).join("");
  await c.env.DB.prepare("INSERT INTO draft_tokens (user_id, hash, label) VALUES (?, ?, ?)").bind(user.id, await sha256(token), label).run();
  c.header("Cache-Control", "no-store");
  return c.html(await renderSettings(c, "tokens", undefined, undefined, { created: token }));
});

settings.post("/account/settings/tokens/:id/revoke/", requireUser, async (c) => {
  if (!(await signedInRecently(c))) return staleToken(c);
  await c.env.DB.prepare("DELETE FROM draft_tokens WHERE id = ? AND user_id = ?").bind(Number(c.req.param("id")), c.get("user")!.id).run();
  return back(c, "tokens", "token-revoked");
});
