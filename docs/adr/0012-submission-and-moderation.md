---
title: "0012. Submission and moderation"
description: "The contributor's browser checks each file, and the moderator's browser makes the published files."
adr:
  date: 2026-10-20
---

## Context

Contributors are experimentalists. They submit rarely, and often send a backlog of spectra in one sitting. Files come in many formats: DM3/DM4, MSA, EMD, HSPY, two-column text and XDI. The old site checked almost nothing. It also created accounts automatically for anonymous submissions. Moderation should need nothing installed ([ADR 0002](/docs/adr/0002-no-server-side-python/)).

## Decision

### Contributor flow

The contributor flow at `/submit-data/` has these steps:

1. The contributor signs in. The site does not accept anonymous submissions. Submitting needs a confirmed email address, so the moderation emails reach the contributor. A site setting can also require a linked ORCID iD ([ADR 0018](/docs/adr/0018-sign-in/)).
2. The contributor chooses EELS or X-ray absorption. The other steps appear only after this choice, because most of the form depends on it. EELS limits the spectrum type to core loss, low loss and zero loss. X-ray absorption sets the type. If a file looks like the other technique, its card says so, but the form does not switch on its own.
3. The contributor drops one or more files. Pyodide starts to load when the page opens. Each file gets a card with the check result and a plot. A submission holds one spectrum, with optional other versions of it, a low-loss spectrum and a companion file. See [One spectrum per submission](#one-spectrum-per-submission).
4. The form pre-fills fields from the file: the MSA or XDI header, DM tags and the energy range. Pre-filled fields stay tinted until the contributor edits them.
5. The form has steps, and it validates each step. The XAS step appears only for XAS. A review step runs the checks again.
6. The page sends the form as a background POST, so the files survive a validation error. Without JavaScript, the form is one long page.

### One spectrum per submission

- A submission, and an upload, holds one spectrum. It can also hold other versions of it, related spectra of the same specimen with a comment ("Other"), a low-loss spectrum and a companion file.
- The page gives a role only to the first spectrum file (raw data, background subtracted, or a processed version in its own units), a low-loss spectrum and a companion file. It never guesses that a second spectrum is a processed version of the first.
- Each other file shows "What is this file?" on its card, in the warning colour. The card says that a submission holds one spectrum: if the file is a different spectrum, the contributor removes it and submits it on its own afterwards.
- The page never leaves out a file silently. A file without a role, including a file the page cannot accept, blocks the files step until the contributor chooses a role or removes the file. A note beside Continue names the file.
- Each file is offered only the roles its extension allows.
- After a submit, the submissions page offers "Submit another spectrum". It opens a new form filled with the shared fields of the spectrum just submitted: the reference, the instrument profile, and the acquisition (microscope, detector, beam energy, angles and other settings, and the beamline fields for X-ray absorption). It never copies the specimen, the treatment or the energy dispersion, which often differs from file to file. A value read from the copied spectrum's file counts as given by the contributor in the new one.
- The form's first step also has "Copy settings from another spectrum", a search box. Focusing it lists the contributor's 20 most recent spectra and drafts that are not rejected; typing also searches every published spectrum. Choosing one opens the form filled the same way. Another contributor's spectrum can be copied only once it is published, because until then its details are private.
- The review step suggests related spectra to link: published spectra, and the contributor's own pending spectra and drafts, with the same DOI, specimen name or formula, or the same edge from the same contributor. Each link can have a short comment, for example "reduced / oxidised". The spectrum page and API v2 show it beside the link.

### Server on submit

When a contributor submits, the server does these things:

- The server stores the original files in R2, unchanged.
- The server stores the form values and the browser check results in D1.
- The server runs cheap sanity checks: size limits, value ranges and required fields. A file must be present and readable.

The form uses Turnstile. The server derives content types from file extensions and never takes them from the client. The server treats browser check results as untrusted and validates them.

### Rules for fields

- Formula checks only warn. They warn about wrong capitals (with a one-click fix), unknown symbols, unmatched brackets and a mismatch with the elements. The server accepts any non-empty formula. It derives elements only from real symbols. Real submissions include names such as "Zircaloy-4", `(La0.7,Sr0.3)MnO3`, `ZrO2-8.5mol%Y2O3` and `((Y_{0.2} La{0.8})S)1.16-TaS_2`.
- The site never infers elements from edges or the energy range. Onsets lie close together, so a guess is unreliable. Elements come from the formula (until the contributor edits them) or from an XAS file header.
- These fields are required:
  - The specimen name, type and formula.
  - The spectrum file, for new submissions.
  - The licence agreement.
  - The beam energy and both angles, except for XAS. "Unknown" is an allowed answer ([ADR 0013](/docs/adr/0013-beam-energy-and-angles/)).
- EELS-only fields are not shown or stored for X-ray absorption: the beam energy, the angles, the dispersion, monochromation, the probe size, the thickness and deconvolution. The form disables them, and the server drops them as well, because drafts and edits can still send them. When an edit changes a spectrum between EELS and X-ray absorption, its technique follows the type.
- A contributor can paste a DOI to fill the reference from CrossRef. A free-text reference is also allowed.

### Moderation

Moderators review each submission at `/admin/submissions/{id}/`.

- The review page loads `review.py` into the same Pyodide, with pinned RosettaSciIO 0.15.0 and h5py. It reads the file and runs the checks with the pinned edge table. It shows the plot and the findings. It also shows the submitted values beside the values in the file.
- The "Approve" button stays disabled until processing has run. On approval, the page uploads these files:
  - The MSA, with EELS header fields.
  - The HSPY file.
  - The file metadata JSON.
  - The processing record.

  The upload uses `POST /admin/submissions/{id}/processed/`, with session and CSRF. Then the page publishes the spectrum.
- The review page warns when the submitted spectrum file is byte-for-byte the same as the original or legacy file of another spectrum that is published or pending. It names and links each such spectrum. Rejected spectra and drafts do not count. The server stores the SHA-256 of every uploaded file, including a new file in an edit, and compares the hashes. Only moderators see the warning, and it does not block a decision.
- If the browser cannot read the file, the moderator can still decide. In that case the site publishes nothing processed.
- The submitter's own browser run never produces published files. That run can fail, and the form continues anyway. Its JSON is untrusted.
- Each decision is emailed to the submitter's primary confirmed address. "Request changes" and "Reject" include the moderator's notes. When the submitter edits a submission in "changes requested", it goes back into the queue.
- The site supports several moderators. It records every action in `history`.

### File metadata

At review, the page writes every tag that RosettaSciIO reads to a `metadata` JSON file. An example is the DM tag tree. The page replaces arrays longer than 64 items with a short description. The spectrum page shows the metadata on request, labelled "not checked by a person".

### Editing published spectra

Text changes publish at once. Changes to the file, specimen or measurement wait as an `edit` submission. Approval applies only those changes. Only one such edit can wait per spectrum. The site records all edits in `history`.

### Limits

The limits are per hour and protect only against floods. Each account can send 60 web submissions and create 200 drafts an hour. A daily cap gets in the way of contributors who send a backlog in one sitting.

## Consequences

- The submitter and the moderator see the same checks. Moderators install nothing.
- Published files always come from a reviewed run with recorded tool versions.
- Each spectrum records the rosettasciio, numpy, h5py and pyodide versions in its processing record.
- Drafts ([ADR 0017](/docs/adr/0017-no-package-drafts-api/)) keep work safe across a refresh.
- A microscopist gave this view. DM3/DM4 files matter most. The site should flag file metadata as unchecked. Per-microscope instrument files are not worth the effort.

## Alternatives considered

- A moderator CLI. We rejected it because moderators should install nothing ([ADR 0002](/docs/adr/0002-no-server-side-python/)).
- Showing the submitter the files that would be published. We rejected this because the moderator's run is the one that counts.
- Several spectra in one upload, each other spectrum saved as a draft to finish later. We rejected it because the extra role ("A different spectrum") and the drafts it made confused contributors. "Submit another spectrum" with the shared fields copied covers the same need. A bulk upload can come later as its own feature.
- Python Workers or Containers for review. [ADR 0002](/docs/adr/0002-no-server-side-python/) gives the reasons against them.
