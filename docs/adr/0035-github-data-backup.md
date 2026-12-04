---
title: "0035. GitHub data backup"
description: "A GitHub repository holds a daily copy of every published spectrum as plain files. Its zip is the bulk download."
adr:
  date: 2026-10-22
---

## Context

- Data authors want to know that their spectra are safe for the long term, independent of one hosting account. The Corex author asked for this after his university host became reachable only on campus ([ADR 0024](/docs/adr/0024-scope-gas-phase-and-xas/)).
- People want all spectra in one archive, and the site should not pay the bandwidth for it ([ADR 0027](/docs/adr/0027-bulk-download/)).
- The site and the API must work without GitHub or any other outside service ([ADR 0006](/docs/adr/0006-no-hard-external-dependencies/)). The mirror can only be an extra for them.
- The published data is small: about 8 MB of migrated spectra plus about 14 MB of Corex. EELSdb does not store large files ([ADR 0014](/docs/adr/0014-extracted-spectra-only/)).

## Decision

- The [EELSdb](https://github.com/EELSdb) GitHub organisation holds two repositories. [`website`](https://github.com/EELSdb/website) holds the website code. [`eelsdb-spectra`](https://github.com/EELSdb/eelsdb-spectra) holds full copies of all published spectra.
- A daily GitHub Actions job, `.github/workflows/spectra-mirror.yml` in the `website` repository, runs `python/export.py` on a checkout of the data repository. The script reads the public API v2 and makes the checkout hold exactly the published spectra. The job commits only when spectra were added, updated or removed. Uploads are infrequent, so most days produce no commit.
- The job pushes with a deploy key that has write access to the data repository only. The key is the `SPECTRA_DEPLOY_KEY` secret of the `website` repository.
- The script downloads a file only when its sha256 differs from the copy in the checkout. If the API returns no spectra, the script stops and changes nothing.
- The data repository holds only data files and metadata files. It has no zips or Releases. GitHub already offers any repository as a zip download. Individual files keep the repository small, because a daily commit holds only the spectra that changed. A new zip each day would store the whole dataset again.
- The data repository follows these rules:
  - The data repository is a read-only mirror, and the site stays the source of truth. Pull requests to the data repository would split the source of truth. Its README says so and sends people to the website to submit or edit spectra.
  - Each spectrum has one folder (`spectra/<id>-<slug>/`) with every file that API v2 lists for it (the original or old-site upload, the reviewed MSA, HSPY and processed versions) and its API v2 record as `metadata.json`. File names are the stored basenames, never the uploader's names.
  - A top-level `metadata.json` holds the API v2 records of all spectra.
  - Each spectrum records its licence ([ADR 0023](/docs/adr/0023-licences/)). The repository also has a README and a copy of the website repository's `CITATION.cff`. The README holds no date, so an unchanged dataset makes no commit.
  - The repository has no large files. GitHub blocks files over 100 MB and recommends repositories under 1–5 GB.
  - Git history keeps spectra that the site later removes. The submit form tells contributors this.

## Consequences

- Software Heritage archives public repositories automatically, so the data gets an independent long-term copy.
- GitHub's zip download of the data repository is the bulk download ([ADR 0027](/docs/adr/0027-bulk-download/)).
- GitHub runs scheduled workflows only from the default branch.
- GitHub turns off scheduled workflows in a public repository after 60 days without activity in the repository that holds the workflow (`website`). Commits to the data repository do not count, and both repositories can go longer than that without changes. The job enables its own workflow on every run (`gh workflow enable`), which resets the count. This relies on current GitHub behaviour. If it stops working, GitHub emails a warning before it turns the workflow off; re-enable it in the Actions tab.
- Formats that EELSdb converts on request (CSV, JSON, XDI, and MSA where no reviewed MSA is stored) are not in the mirror. They come from the stored files.
