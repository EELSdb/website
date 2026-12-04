---
title: "0027. Bulk download"
description: "The bulk download is GitHub's zip of the data mirror. The site stores and serves no archive."
adr:
  date: 2026-10-20
---

## Context

- People want all spectra in one archive.
- Building a zip of every file is heavy work, and it should stay out of the Worker's request path ([ADR 0001](/docs/adr/0001-cloudflare-workers-d1-r2/)).
- Every download of a full archive from the site costs Worker requests and bandwidth, for data that changes a few times a month.
- A GitHub repository already holds a copy of every published spectrum as plain files, updated daily ([ADR 0035](/docs/adr/0035-github-data-backup/)).

## Decision

- The bulk download is GitHub's zip of the [`eelsdb-spectra`](https://github.com/EELSdb/eelsdb-spectra) repository: `https://github.com/EELSdb/eelsdb-spectra/archive/refs/heads/main.zip`.
- The `/downloads/` page links to that zip and to the repository. It also says that `git clone` and `git pull` keep a copy up to date and fetch only the spectra that changed.
- The site stores no archive in R2 and has no upload form for one. Nobody builds or uploads the bulk download by hand.

## Consequences

- GitHub serves the bandwidth of bulk downloads.
- The bulk download is at most a day behind the site. The API is always current.
- The bulk download depends on GitHub. This is acceptable under [ADR 0006](/docs/adr/0006-no-hard-external-dependencies/): the site and the API keep working without GitHub, and `python/export.py` builds the same files from API v2 on any machine.
- The zip has a folder for each spectrum, with its files and `metadata.json`, and a top-level `metadata.json` with all spectra.

## Alternatives considered

- An admin runs `python/export.py` to build a zip, and uploads it on the moderation page into R2. This was manual, so the archive went stale, and the site paid the bandwidth of every download.
- A daily Worker cron builds the zip into R2. On Workers Paid, a cron that runs once an hour or less often gets 15 minutes of CPU, so this is possible. It still puts the download bandwidth on the site, and it stores a second copy of the data next to the mirror.
- A zip attached to a GitHub Release each day. Each Release stores the whole dataset again, while a commit to the mirror stores only what changed.
