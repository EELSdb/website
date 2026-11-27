---
title: "0041. Contacting people through the site"
description: "Signed-in people can email a contributor through a form on their author page, and see their address unless the person hides it."
adr:
  date: 2026-11-27
---

## Context

People who want to know more about how a spectrum was measured should be able to ask its contributor. EELSdb holds no images or free-text experimental conditions, so the contributor is the source of that detail. Email addresses are not public ([ADR 0031](/docs/adr/0031-public-profiles-and-privacy/)), so readers had no way to reach a contributor.

## Decision

- An author page has a **Contact {name}** button when the person allows contact and has a confirmed address. It leads to `/author/{username}/contact/`, a form with one message field, Turnstile and the same hidden honeypot field as the main contact form ([ADR 0022](/docs/adr/0022-email-and-contact/)).
- Only signed-in people can send. Signed-out visitors see "Sign in to contact {name} through EELSdb" instead of the button. Signing in ties every message to an account, so the admins can trace abuse.
- The sender needs a confirmed address, because the email's `Reply-To` is that address. The recipient replies from their own email, and the site is not involved in the reply. The form tells the sender which address the recipient gets.
- The email goes to the recipient's primary confirmed address. Its footer says how to switch contact off and where to report abuse.
- The site keeps no copy of these messages. It records only a rate-limit event per sender (5 messages an hour), which the daily cron deletes after a day.
- Two switches on **Settings › Profile**, under **How people can reach you**, saved with the rest of the profile:
  - `users.allow_contact`, on by default: the form and the button.
  - `users.show_email`, on by default for new accounts and off for accounts migrated from the old site, whose owners never chose it: shows the primary confirmed address on the author page to signed-in people. It never appears to signed-out visitors, in the Markdown twin, in APIs or in metadata.
- A person sees no Contact button on their own author page. They see **Edit** instead, which opens their profile settings. Admins see **Edit** on every author page, which opens the account in the admin pages.

## Alternatives considered

- **Open to signed-out visitors, like the main contact form.** Turnstile stops most bots, but an anonymous sender can give any reply address, and a contributor could be flooded by people the site cannot identify. The admins' form accepts that risk because the admins expect it; contributors did not sign up for it.
- **Messages through the admins**, using the main contact form with a spectrum named. Works without new code, but it puts every question through the admins and delays the answer.
- **Only a contact link that the person chooses to show**, such as a lab page. Helps only the people who fill it in. The profile links ([ADR 0031](/docs/adr/0031-public-profiles-and-privacy/)) already cover this.
- **Messages stored on the site with an inbox.** More code and more personal data to keep, for something email already does.

## Consequences

- Contributors get email from people they do not know. The switch is on by default so that questions about spectra reach someone; the footer of every message says how to turn it off.
- Anyone who makes an account can read the address of every account made on the new site that has not turned `show_email` off. Migrated accounts start hidden: `export_accounts.py` writes `show_email = 0`, and migration 0034 sets it for accounts already imported.
- The messages count towards the site's email caps ([ADR 0022](/docs/adr/0022-email-and-contact/)). The per-sender limit and Turnstile keep that small.
