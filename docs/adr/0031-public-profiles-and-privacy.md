---
title: "0031. Profiles and privacy"
description: "EELSdb publishes only what each person chooses to share, and never shows a full email address to the public."
adr:
  date: 2026-10-22
---

## Context

On the old site, the `/registered-users/` and `/author/` API routes showed email addresses and other personal data to the public. The rebuild credits contributors by name and ORCID iD. It must publish nothing that a person did not choose to share.

## Decision

- The site has no public list of users.
- A user has a public page (`/author/{username}/`) only in these cases (`HAS_PAGE_SQL`):
  - The user has published spectra.
  - The user filled in a job title, an affiliation or a link.
  - The user is a moderator or admin.
- A staff page with nothing else public shows only the name, the initials avatar and the role.
- The author page shows everything the person filled in: job title, affiliation, web pages and social accounts. Filling in a field is the choice to publish it, and emptying it takes it off the page. Accounts migrated from the old site keep its lab field as their affiliation, which the old site also showed publicly.
- A linked ORCID sign-in puts the ORCID iD on the author page and in the metadata formats ([ADR 0026](/docs/adr/0026-metadata-harvesting/)). An ORCID iD is a public identifier by design.
- The site always shows an uploaded picture wherever avatars appear.
- Without an uploaded picture, `use_gravatar` controls whether the site looks up the account's primary confirmed address on Gravatar. It is on for new accounts and for accounts migrated from the old site, which showed Gravatars too. The site never looks up an address that is not confirmed, because anyone can add one: someone else's address would show their picture. Without a confirmed address, or with the switch off, the site shows initials everywhere, also in the account's own header. Only the hash of the address reaches the page.
- The browser shrinks uploaded pictures to 256 px. The site refuses SVG, because SVG can carry scripts. The server checks the magic bytes.
- Email addresses are never public. They do not appear in pages, APIs or metadata. The masked uploader hint shows only the first letter and the domain ([ADR 0020](/docs/adr/0020-one-account-per-person/)). The one exception: unless a person turns `show_email` off, their author page shows their primary address to signed-in people only ([ADR 0041](/docs/adr/0041-contacting-people/)).
- The site shows an ORCID iD publicly only if it comes from a linked ORCID identity ([ADR 0020](/docs/adr/0020-one-account-per-person/)).
- The public history shows only events after publication. The draft, submission and approval steps are not public.
- The contact form stores no IP address. The site deletes messages after a year ([ADR 0022](/docs/adr/0022-email-and-contact/)).
- Admin logs hold field names, not values. They never hold secrets ([ADR 0021](/docs/adr/0021-admin-account-tools/)).

## Alternatives considered

- **Separate switches to publish the details and the links** (`show_details` and `show_links`), off by default. Dropped: someone who does not want a field public leaves it empty, and the switches mostly hid details that people had filled in to be seen.

## Consequences

- API v1 `/registered-users/` and `/author/` return only contributors, without personal fields. This is a deliberate difference from the old API ([ADR 0008](/docs/adr/0008-api-v1-frozen-contract/)).
- The site stores the theme on the account, and the server applies it. The site also stores the theme in `localStorage`, which the docs site shares.
