---
title: "0043. Christmas card email"
description: "Each year on 10 December, everyone who shared spectra or helps run the site gets a Christmas card email with their year and the site's year in numbers."
adr:
  date: 2026-12-11
---

## Context

EELSdb depends on people who give their spectra and their time for nothing. The site has no way to thank them, and contributors rarely hear what happened to their spectra after publication. The usage numbers ([ADR 0037](/docs/adr/0037-usage-analytics/)) can tell them: how often their spectra were viewed and downloaded.

Summary emails ([ADR 0039](/docs/adr/0039-summary-emails/)) go only to people who ask for them. Most contributors never will, so a thank-you that waits for an opt-in reaches almost nobody.

## Decision

### Who gets it

- Every account that owns at least one published spectrum, and every moderator and admin.
- It goes to the account's mail address (`MAIL_ADDRESS` in `worker/src/email.ts`). An account with no confirmed address that receives mail gets nothing.
- Everyone gets it unless they turn it off (`users.christmas_card`, 1 by default). People turn it off with the unsubscribe link in the email, or turn it on and off in a "Christmas card" section on Settings › Email addresses.
- The unsubscribe link works like the summary emails' link: a random per-account token (`users.christmas_card_token`, made when the card is built), a page with a button on `GET`, one-click unsubscribe on `POST`, and the `List-Unsubscribe` and `List-Unsubscribe-Post` headers. It works without signing in, which mail clients' one-click unsubscribe needs. It turns off the Christmas card only, and links to Settings › Email addresses for the other emails.

### When

- The daily cron builds the year's card on 10 December (UTC), then sends it to the waiting recipients in batches over the next day or two. 10 December gives the email time to arrive before people leave for the holidays.
- The card is built on 10 December only. A deploy, or switching it on, later in December does not send a late card that year; nothing is sent after December.
- The site setting `christmas_card_enabled` (on by default) stops building and sending at once. Admins change it on the Summary emails admin page.

### What goes in it

The design follows the mockup that was agreed. It uses the summary emails' shell (`emailHtml`): the logo, colours with dark mode, a 600px column and the footer. It has a plain-text part with the same content.

- **Card.** A pine-green panel in a thin gold frame, with "Merry Christmas" and a tree of element tiles: the 21 elements with the most published spectra, with a star on top. It is an HTML table, so it shows with images off. The tree always has 21 tiles, whatever happened in the year.
- **Your year.** One sentence for each thing the person did, then their numbers:
  - Shared spectra this year and before: "You shared 42 spectra on EELSdb this year, bringing you to a total of 233."
  - All of them this year: "You shared 666 spectra on EELSdb this year." The first and only spectrum: "You shared your first spectrum on EELSdb this year.", followed by a card with its plot.
  - None this year: "You have shared 12 spectra on EELSdb."
  - Moderators who decided submissions this year: "You also reviewed 23 submissions and approved 19." ("This year you reviewed…" when they shared nothing.)
  - Then the views and downloads in the year of all the person's spectra. A moderator who shared nothing sees the numbers of the spectra they approved this year.
- **EELSdb in the year.** Plain-labelled numbers: new spectra, elements, first-ever edges, views, downloads, countries, new accounts, API requests, and views on the busiest day. A number that is 0 is left out. Then a bar chart of views per month with the busiest month in red, the edges seen on EELSdb for the first time, and the most viewed new spectrum (or, in a year with no new spectra, the most viewed spectrum).
- **Ending.** "From everyone who looks after EELSdb: thank you, and a merry Christmas and a happy new year.", a link to the statistics page, and the footer with the address, the reason the person got it, and the unsubscribe link.
- The subject is "Merry Christmas from EELSdb". The preview text says the person's own sentence.

### Numbers

- "The year" is 1 January to the day before the card is built: usage is counted by complete days (`usage_daily`). The chart shows complete months only.
- Views are page views by browsers, as on the statistics page. API requests are API v1, API v2, OAI-PMH and DCAT requests. Countries are the countries that the statistics page names, without "other".
- Usage is not counted per spectrum and country, so the person's own numbers are views and downloads only.
- In a year with no usage data (before the site recorded it), the usage numbers, the chart and the person's own numbers are left out.
- A submission counts as reviewed by the moderator who made its last decision, in the year of that decision.

### Sending

- Building stores the site's numbers in `christmas_cards (year, data_json)` and each recipient's own numbers in `christmas_card_sends (year, user_id, data_json, sent_at)`. Edits after that day do not change a card that is going out.
- Sending works like summary emails: at most 300 a run, with the same reserve, so sign-in links and moderation emails always get through. Recipients who turned the card off or lost their address in the meantime are skipped.
- The Summary emails admin page has a "Christmas card" section: the switch, the sent and waiting counts, and a picker that finds any account by name or address (your own by default). It previews that account's card in the browser or emails it to you; for an account that gets no card, it says so and the buttons are off.
- The card is personal, so it has no page on the public site.

## Consequences

- At about 100 contributors and staff, the card uses about 100 of the month's 3,000 included emails.
- It goes to people who did not ask for it. Cloudflare may count it as marketing; the risk is the one in ADR 0039, and the switch stops it at once. The unsubscribe link is in every card.
- The first card after the cut-over has usage data for part of the year only.
- The email was checked in Chromium only. Send a test to Outlook, Gmail (dark mode) and Apple Mail before the first one goes out.

## Alternatives considered

- **Opt-in, like summary emails.** Few contributors would ever opt in, so the thanks would reach almost nobody.
- **Only people who shared spectra this year.** Most spectra on EELSdb are years old and still used. Their contributors are the people the usage numbers say most to.
- **Every registered account.** Most accounts have never shared anything, and many are bots ([ADR 0011](/docs/adr/0011-migrating-accounts/)).
- **A tree of the year's new elements.** Most years bring a handful of new spectra, so the tree would often be one or two tiles.
- **A fixed first year, or building on the first run on or after 10 December.** A fixed year has to be changed in the code; building late means a deploy or a switch turned on in late December sends a card nobody expected.
- **Sending on 24 December, or on 1 December.** On the 24th many people are away; the 1st does not feel like Christmas yet.
- **"Season's greetings" instead of "Merry Christmas".** Kept as Christmas on purpose; the email is a Christmas card.
- **Countries per contributor.** It would need a new usage dimension (spectrum and country), which can point to one person for a rare spectrum.
- **Counting the numbers when each email is sent.** A card that goes out over two days would show different numbers to different people.
