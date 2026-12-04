import { Hono, type Context } from "hono";
import { turnstileOk } from "../turnstile";
import { raw } from "hono/html";
import type { Child } from "hono/jsx";
import { requireUser, type AppEnv, type User } from "../auth";
import { ELEMENTS } from "../elements";
import NAMES from "../element-names.json";
import { AccountLayout, Layout, RESEND_SCRIPT, TYPE_NAMES } from "../pages/layout";
import { BEAM_ENERGIES, COMPANION_EXTENSIONS, MAX_FILE_BYTES, MAX_NOTE, OTHER_CODES, SPECTRUM_EXTENSIONS, UNIT_LABELS, VARIANTS, VARIANT_UNITS, SHARED_FIELDS, cleanBrowserChecks, collectUploads, parseForm, sharedValues } from "./form";
import { createSpectrum, instrumentOk, storeFile } from "./store";
import { DEFAULT_LICENCE, licenceOf } from "../api/metadata";
import { loadBundle } from "../api/format";

export const submit = new Hono<AppEnv>();
type C = Context<AppEnv>;
type Values = Record<string, string>;

// Against floods, not against someone sending a backlog of spectra in one sitting.
export const MAX_PER_HOUR = 60;
const MAX_FILE_MB = MAX_FILE_BYTES / 1024 / 1024;
const XAS_LABELS: [string, string, string?][] = [
  ["facility", "Facility", "For example: SOLEIL, Canadian Light Source"],
  ["beamline", "Beamline"],
  ["source_type", "Source", "Bending magnet, undulator…"],
  ["monochromator", "Monochromator", "For example: Si(111), 1200 l/mm grating"],
  ["resolving_power", "Resolving power (E/ΔE)"],
  ["detection_mode", "Detection mode", "Transmission, total electron yield, fluorescence yield…"],
  ["polarisation", "Polarisation", "Linear, circular left, circular right…"],
  ["polarisation_angle_deg", "Polarisation angle (degrees)"],
  ["calibration_reference", "Energy calibration reference"],
  ["i0_normalisation", "I0 normalisation"],
];

type Instrument = { id: number; version: number; name: string; facility: string | null; voltages_kv_json: string | null; calibrations: string };

export async function approvedInstruments(db: D1Database) {
  const { results } = await db
    .prepare(
      `SELECT i.id, v.version, v.name, v.facility, v.voltages_kv_json,
              (SELECT json_group_array(json_object('kind', kind, 'settings', json(settings_json), 'value', value_mrad, 'uncertainty', uncertainty_mrad))
               FROM instrument_calibrations k WHERE k.instrument_id = i.id AND k.version = v.version) AS calibrations
       FROM instruments i JOIN instrument_versions v ON v.instrument_id = i.id AND v.version = i.current_version
       WHERE i.status = 'approved' ORDER BY v.facility, v.name`,
    )
    .all<Instrument>();
  return results;
}

/** One combination of values for a group of fields, and how many published spectra share it. */
export type NameRow = { names: (string | null)[]; n: number };

/** Merges values that differ only in case into their most-used spelling, so suggestions offer one name per instrument. */
export function canonicalNames(rows: NameRow[]): NameRow[] {
  const spelling = (rows[0]?.names ?? []).map((_, i) => {
    const counts = new Map<string, number>();
    for (const { names, n } of rows) if (names[i]) counts.set(names[i]!, (counts.get(names[i]!) ?? 0) + n);
    const best = new Map<string, string>();
    for (const [name] of [...counts].sort((a, b) => b[1] - a[1])) if (!best.has(name.toLowerCase())) best.set(name.toLowerCase(), name);
    return best;
  });
  const merged = new Map<string, NameRow>();
  for (const r of rows) {
    const names = r.names.map((v, i) => (v ? spelling[i].get(v.toLowerCase())! : null));
    const key = JSON.stringify(names);
    const row = merged.get(key);
    if (row) row.n += r.n;
    else merged.set(key, { names, n: r.n });
  }
  return [...merged.values()];
}

/**
 * Wraps a group of free-text fields with the values already published, for submit.js to suggest from.
 * The first `keys` columns narrow the rest, as a spectrometer belongs to a microscope and a beamline to a facility.
 */
async function Suggested(props: { db: D1Database; table: "eels_acquisition" | "xas_acquisition"; prefix: string; columns: string[]; keys: number; children: Child }) {
  const { prefix, columns, keys } = props;
  const values = columns.map((col) => `NULLIF(TRIM(a.${col}), '')`);
  const raw = await props.db
    .prepare(
      `SELECT ${values.join(", ")}, COUNT(*) FROM ${props.table} a JOIN spectra s ON s.id = a.spectrum_id
       WHERE s.status = 'published' GROUP BY ${values.map((_, i) => i + 1).join(", ")} HAVING ${values.map((v) => `${v} IS NOT NULL`).join(" OR ")}`,
    )
    .raw<(string | number | null)[]>();
  const rows = canonicalNames(raw.map((r) => ({ names: r.slice(0, -1) as (string | null)[], n: r.at(-1) as number })));
  return <div class="grid-2" data-suggest={JSON.stringify({ prefix, columns, keys, rows: rows.map((r) => [...r.names, r.n]) })}>{props.children}</div>;
}

const Req = () => <span class="req" aria-hidden="true">*</span>;

function Field(props: { name: string; label: string; errors: Record<string, string>; hint?: string; required?: boolean; children: Child }) {
  const error = props.errors[props.name];
  return (
    <div class={`field${error ? " has-error" : ""}`}>
      <label for={`f-${props.name}`}>{props.label}{props.required && <Req />}</label>
      {props.children}
      {props.hint && <p class="hint" id={`h-${props.name}`}>{props.hint}</p>}
      {error && <p class="error" id={`e-${props.name}`}>{error}</p>}
    </div>
  );
}

const input = (name: string, v: Values, attrs: Record<string, unknown> = {}) => (
  <input id={`f-${name}`} name={name} type="text" value={v[name] ?? ""} {...attrs} />
);

function Measured(props: { name: string; label: string; unit: string; v: Values; errors: Record<string, string>; hint: string }) {
  const { name, v } = props;
  return (
    <fieldset class={`field measured${props.errors[name] || props.errors[`${name}_uncertainty`] ? " has-error" : ""}`} data-measured={name}>
      <legend>{props.label}<Req /></legend>
      <div class="measured-row">
        <input id={`f-${name}`} name={name} type="number" step="any" min="0" value={v[name] ?? ""} aria-label={`${props.label} (${props.unit})`} aria-required="true" />
        <span class="unit">{props.unit}</span>
        <label class="check"><input type="checkbox" name={`${name}_approx`} value="1" checked={!!v[`${name}_approx`]} /> Approximate</label>
        <label class="check"><input type="checkbox" name={`${name}_unknown`} value="1" checked={!!v[`${name}_unknown`]} /> Unknown</label>
      </div>
      <div class="measured-uncertainty">
        <label for={`f-${name}_uncertainty`}>± uncertainty ({props.unit})</label>
        <input id={`f-${name}_uncertainty`} name={`${name}_uncertainty`} type="number" step="any" min="0" value={v[`${name}_uncertainty`] ?? ""} />
      </div>
      <input type="hidden" name={`${name}_source`} value={v[`${name}_source`] ?? "user"} />
      <p class="hint provenance" data-provenance={name}>{props.hint}</p>
      {props.errors[name] && <p class="error">{props.errors[name]}</p>}
      {props.errors[`${name}_uncertainty`] && <p class="error">{props.errors[`${name}_uncertainty`]}</p>}
    </fieldset>
  );
}

const STEPS: [id: string, title: string, hint: string][] = [
  ["technique", "EELS or X-ray absorption", "Technique, or copy settings"],
  ["files", "Files", "Upload and check"],
  ["specimen", "Specimen", "What you measured"],
  ["xas", "X-ray absorption", "Beamline and detection"],
  ["acquisition", "Acquisition", "Instrument and settings"],
  ["treatment", "Treatment", "Corrections and processing"],
  ["reference", "Reference", "Paper and links"],
  ["review", "Review", "Check and submit"],
];

const Copied = () => <p class="hint step-intro">Copied from the spectrum you chose. Please check them.</p>;

/** Fields that do not apply to X-ray absorption: disabled for it, so the browser neither shows nor sends them. */
const EelsOnly = (props: { v: Values; children: Child }) => <fieldset class="eels-only" disabled={props.v.type === "xrayabs"}>{props.children}</fieldset>;

/** `blocked`: the id of a hint that says why Continue is disabled. */
function StepNav(props: { back?: boolean; next?: string; blocked?: string }) {
  return (
    <div class="step-nav">
      {props.back && <button type="button" class="button secondary" data-back>Back</button>}
      {props.blocked && <p class="hint step-blocked" id={props.blocked} hidden></p>}
      {props.next && <button type="button" class="button" data-next aria-describedby={props.blocked}>{props.next}</button>}
    </div>
  );
}

function Step(props: { id: string; hidden?: boolean; children: Child }) {
  const [, title] = STEPS.find(([id]) => id === props.id)!;
  return (
    <section class="form-section step" id={`step-${props.id}`} data-step={props.id} data-show-for={props.id === "xas" ? "xrayabs" : undefined} hidden={props.hidden}>
      <h2>{title}</h2>
      {props.children}
    </section>
  );
}

/** The licence checkbox, for the licence an admin agreed with the person or else the ODbL, and what it means for them. */
export function LicenceAgreement(props: { licence: string | null; lead: string; required?: boolean; checked?: boolean }) {
  const agreed = props.licence && props.licence !== DEFAULT_LICENCE ? licenceOf(props.licence) : null;
  return (
    <>
      <label class="check agreement">
        <input type="checkbox" name="agreement" value="1" required={props.required} checked={props.checked} /> {props.lead}{" "}
        {agreed
          ? <a href={agreed.url}>{agreed.name} ({agreed.short})</a>
          : <a href="https://opendatacommons.org/licenses/odbl/">Open Data Commons Open Database Licence (ODbL)</a>}
        .{props.required && <Req />}
      </label>
      {agreed ? (
        <p class="hint">
          An administrator agreed this licence with you. EELSdb publishes its other data under the ODbL. You cannot withdraw the licence later.
        </p>
      ) : (
        <p class="hint">
          EELSdb publishes all its data under this licence. Anyone may then reuse your data, also commercially, if they credit you
          and the EELS Data Base. You cannot withdraw the licence later. If you cannot publish under this licence,{" "}
          <a href="/contact/">contact the administrators</a> before you submit; they can agree another open licence with you.
        </p>
      )}
      <p class="hint">
        EELSdb also copies published spectra to a public <a href="https://github.com/EELSdb/eelsdb-spectra">GitHub repository</a>. Its history keeps a
        spectrum even if it is later removed from EELSdb.
      </p>
    </>
  );
}

export const ORCID_REQUIRED_MESSAGE = "Submitting spectra needs an ORCID iD linked to your account, so your spectra are credited to you. Link your ORCID iD and then submit.";
export const EMAIL_REQUIRED_MESSAGE = "Confirm your email address first. Moderators email you about your submissions, so submitting needs a confirmed address.";

/** Why this person cannot send spectra for review yet, keyed like form errors; null when they can. */
export function submitBlock(user: User) {
  const block: Record<string, string> = {};
  if (user.orcid_prompt === "required") block.orcid = ORCID_REQUIRED_MESSAGE;
  if (user.email_prompt) block.email = EMAIL_REQUIRED_MESSAGE;
  return Object.keys(block).length ? block : null;
}

/** Stands in for the form or submit button while `submitBlock` is set. `next` is where to come back to. */
export function SubmitBlocked({ user, next }: { user: User; next: string }) {
  const email = user.email_prompt;
  return (
    <>
      {user.orcid_prompt === "required" && (
        <div class="notice warning submit-blocked" role="status">
          <p>{ORCID_REQUIRED_MESSAGE}</p>
          <p><a class="button" href={`/auth/orcid/link?next=${encodeURIComponent(next)}`}>Link ORCID</a></p>
        </div>
      )}
      {email && (
        <div class="notice warning submit-blocked" role="status">
          <p aria-live="polite">{EMAIL_REQUIRED_MESSAGE}{email.address && ` We sent a link to ${email.address}: open it in this browser.`}</p>
          {email.address ? (
            <form class="resend" method="post" action={`/account/settings/emails/${email.id}/send/`}>
              <input type="hidden" name="next" value={next} />
              <button class="button" type="submit">Send the confirmation email</button>
            </form>
          ) : (
            <form class="inline-form" method="post" action="/account/welcome/email/">
              <input type="hidden" name="next" value={next} />
              <input type="email" name="email" autocomplete="email" required aria-label="Email address" placeholder="name@example.org" />
              <button class="button" type="submit">Send the confirmation email</button>
            </form>
          )}
        </div>
      )}
      {email?.address && <script>{raw(RESEND_SCRIPT)}</script>}
    </>
  );
}

/** `copied`: the shared fields came from another spectrum. `earlier`: the user's own spectra, offered first to copy them from. */
export function SubmitPage(props: {
  c: C; v: Values; errors: Record<string, string>; instruments: Instrument[];
  edit?: { slug: string; title: string; draft?: boolean; file?: { url: string; name: string } | null };
  copied?: { title: string; type: string }; earlier?: { slug: string; title: string; formula: string | null; status: string }[];
}) {
  const { c, v, errors } = props;
  const type = v.type ?? props.copied?.type;
  const siteKey = c.env.TURNSTILE_SITE_KEY;
  const choice = v.beam_energy_choice ?? "";
  const count = Object.keys(errors).length;
  const accept = SPECTRUM_EXTENSIONS.map((e) => `.${e}`).join(",");
  const user = c.get("user")!;
  const blocked = (!props.edit || props.edit.draft) && submitBlock(user) !== null;
  return (
    <Layout
      title={props.edit ? `${props.edit.draft ? "Check" : "Edit"} ${props.edit.title}` : "Submit a spectrum"}
      path={props.edit ? "/spectra/" : "/submit-data/"}
      user={c.get("user")}
      head={
        <>
          {/* Before first paint, so the steps do not flash as one long page. */}
          <script>{raw('document.documentElement.classList.add("js")')}</script>
          <link rel="stylesheet" href="/vendor/uPlot.min.css" />
          {siteKey && <script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer></script>}
        </>
      }
    >
      {props.edit && (
        <p class="small back-link">
          {props.edit.draft ? <a href="/account/drafts/">← Your drafts</a> : <a href={`/spectra/${encodeURIComponent(props.edit.slug)}/`}>← {props.edit.title}</a>}
        </p>
      )}
      {props.edit ? (
        <h1>{props.edit.draft ? "Check" : "Edit"} {props.edit.title}</h1>
      ) : (
        <div class="page-head">
          <h1>Submit a spectrum</h1>
          <a class="button secondary" href="/instruments/">Instrument profiles</a>
        </div>
      )}
      <p class="lede">
        {props.edit?.draft
          ? "An assistant or a script prepared this draft. Check every value against your notes and the file, correct what is wrong, and mark values you do not know as unknown. Then submit it for review."
          : props.edit
          ? "Changes to the title, description, keywords, reference and links are published straight away. Changes to the data file, the specimen or how it was measured go to a moderator first."
          : "A moderator checks every submission before it is published."}
      </p>
      {blocked && <SubmitBlocked user={user} next={props.edit ? `/spectra/${props.edit.slug}/edit/` : "/submit-data/"} />}
      {!blocked && count > 0 && (
        <div class="notice error-summary" role="alert" tabindex={-1} id="errors">
          <strong>{count === 1 ? "One field needs attention" : `${count} fields need attention`}.</strong> Files are not kept after an
          error, so please attach them again.
          {errors.rate && <p>{errors.rate}</p>}
        </div>
      )}
      {!blocked && <>
      <div class="wizard">
        <nav class="steps" aria-label="Steps">
          <ol>
            {STEPS.map(([id, title, hint]) => (
              <li data-step={id} data-show-for={id === "xas" ? "xrayabs" : undefined} hidden={id === "xas" && v.type !== "xrayabs"}>
                <a href={`#step-${id}`}>
                  <span class="step-title">{title}</span>
                  <span class="step-hint">{hint}</span>
                </a>
              </li>
            ))}
          </ol>
        </nav>
        <form method="post" enctype="multipart/form-data" class="submit-form" id="submit-form" novalidate data-edit={props.edit ? "1" : undefined}
          data-current-file={props.edit?.file?.url} data-current-name={props.edit?.file?.name} data-slug={props.edit?.slug}
          data-copied={props.copied ? JSON.stringify(SHARED_FIELDS.filter((k) => v[k])) : undefined}>
          <p class="hint required-legend"><Req /> Required</p>
          <Step id="technique">
            <div class="technique-choice" role="radiogroup" aria-label="EELS or X-ray absorption">
              <label>
                <input type="radio" name="technique" value="eels" required checked={!!type && type !== "xrayabs"} />
                <span><strong>EELS</strong> Electron energy-loss spectroscopy: core loss, low loss or zero loss.</span>
              </label>
              <label>
                <input type="radio" name="technique" value="xas" required checked={type === "xrayabs"} />
                <span><strong>X-ray absorption</strong> NEXAFS: near-edge fine structure at core edges, up to about 3 keV.</span>
              </label>
            </div>
            {props.earlier && (
              <div class="field copy-from" data-earlier={JSON.stringify(props.earlier)}>
                <label for={props.copied ? undefined : "f-copy"}>Copy settings from another spectrum (optional)</label>
                {props.copied ? (
                  <p class="notice info" role="status">
                    Copying settings from <strong>{props.copied.title}</strong>. <a href="/submit-data/">Clear</a>
                  </p>
                ) : (
                  <>
                    <input type="search" id="f-copy" autocomplete="off" placeholder="Search by name or formula" aria-describedby="h-copy" />
                    <p class="hint" id="h-copy">Fills in the reference, instrument and acquisition from one of your spectra, drafts included, or from any published spectrum.</p>
                  </>
                )}
              </div>
            )}
            <StepNav next="Continue" />
          </Step>

          <Step id="files">
            <div class="dropzone" id="dropzone" hidden>
              <svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M12 15V4M7.5 8.5 12 4l4.5 4.5M5 15v3.5A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5V15" />
              </svg>
              <p>
                <strong>{props.edit ? "Drop a new spectrum file here" : "Drop your spectrum file here"}</strong> or{" "}
                <button type="button" class="link-button" id="browse">choose files</button>
              </p>
              <p class="hint">
                {props.edit
                  ? "Only to replace the spectrum file. To keep the current file, continue."
                  : "One spectrum per submission. You can add other versions of it, a low-loss spectrum and a companion file."}{" "}
                Up to {MAX_FILE_MB} MB each.
              </p>
              <input type="file" id="f-drop" multiple hidden accept={[...new Set([...SPECTRUM_EXTENSIONS, ...COMPANION_EXTENSIONS])].map((e) => `.${e}`).join(",")} />
            </div>
            <ul class="file-list" id="file-list" aria-live="polite"></ul>
            <div class="fallback-files">
              <Field
                name="file"
                label={props.edit ? "Replace the spectrum file (optional)" : "Spectrum file"}
                errors={errors}
                required={!props.edit}
                hint="DM3/DM4, MSA, Velox EMD, HyperSpy HSPY, Corex (.os), or two columns of numbers (.txt, .csv). For X-ray absorption: XDI, SPEC, Athena project (.prj), NeXus or HDF5 (.nxs, .h5), aXis2000 (.xas), or beamline column files (.dat, .xmu, .nor)."
              >
                <input id="f-file" name="file" type="file" required={!props.edit} accept={accept} />
              </Field>
              <Field name="lowloss_file" label="Matching low-loss spectrum (optional)" errors={errors} hint="Used to estimate the thickness.">
                <input id="f-lowloss_file" name="lowloss_file" type="file" accept={accept} />
              </Field>
              <Field name="companion_file" label="Companion file from the same session (optional)" errors={errors} hint="For example a Velox .emd or TIA .ser survey: it often records the beam energy and convergence angle.">
                <input id="f-companion_file" name="companion_file" type="file" accept={COMPANION_EXTENSIONS.map((e) => `.${e}`).join(",")} />
              </Field>
              {!props.edit && (
                <details class="variant-files" open={[...Object.keys(VARIANTS), ...OTHER_CODES].some((code) => errors[`variant_${code}_file`] || errors[`variant_${code}_note`])}>
                  <summary>Other versions of the same spectrum (optional)</summary>
                  <p class="hint">Each as its own file. If the spectrum file is background subtracted, add its raw data here.</p>
                  {Object.entries(VARIANTS).map(([code, label]) => (
                    <Field name={`variant_${code}_file`} label={label} errors={errors}>
                      <input id={`f-variant_${code}_file`} name={`variant_${code}_file`} type="file" accept={accept} data-units={VARIANT_UNITS[code]} />
                    </Field>
                  ))}
                  <p class="hint">
                    Related spectra that are not versions of this one, for example the same area after beam damage. Each needs a comment that says what
                    it shows.
                  </p>
                  {OTHER_CODES.map((code, i) => (
                    <div class="grid-2 other-file">
                      <Field name={`variant_${code}_file`} label={`Other spectrum ${i + 1}`} errors={errors}>
                        <input id={`f-variant_${code}_file`} name={`variant_${code}_file`} type="file" accept={accept} data-other />
                      </Field>
                      <Field name={`variant_${code}_note`} label="Comment" errors={errors}>
                        <input id={`f-variant_${code}_note`} name={`variant_${code}_note`} type="text" maxlength={MAX_NOTE} value={String(v[`variant_${code}_note`] ?? "")} />
                      </Field>
                    </div>
                  ))}
                </details>
              )}
            </div>
            <input type="hidden" name="browser_checks" id="browser-checks" value="" />
            <StepNav back next="Continue" blocked="files-blocked" />
          </Step>

          <Step id="specimen">
            <p class="hint step-intro" data-prefilled hidden>Some fields are filled in from your file. Please check them.</p>
            <div class="grid-2">
              <Field name="title" label="Specimen name" errors={errors} required>{input("title", v, { required: true, maxlength: 200 })}</Field>
              <Field name="type" label="Spectrum type" errors={errors} required>
                <select id="f-type" name="type" required>
                  <option value="">Choose…</option>
                  {Object.entries(TYPE_NAMES).map(([code, name]) => (
                    <option value={code} selected={v.type === code}>{name}</option>
                  ))}
                </select>
              </Field>
              <Field name="formula" label="Chemical formula" errors={errors} required hint="For example Fe2O3 or (La0.7,Sr0.3)MnO3.">
                {input("formula", v, { required: true, "data-symbols": [...ELEMENTS].join(" "), "aria-describedby": "formula-warning" })}
                <p class="formula-warning" id="formula-warning" aria-live="polite" hidden></p>
              </Field>
              <Field name="elements" label="Elements" errors={errors} hint="Every element in the specimen, filled in from the formula. The edges you measured go in Edges.">{input("elements", v, { placeholder: "Fe, O", "data-names": JSON.stringify(NAMES) })}</Field>
              <Field name="edges" label="Edges" errors={errors} hint='Separate with semicolons, for example "Fe_L2,3; O_K" or "C 1s; N 1s".'>{input("edges", v)}</Field>
              <Field name="keywords" label="Keywords" errors={errors} hint="Comma-separated.">{input("keywords", v)}</Field>
            </div>
            <div class="grid-2">
              <Field name="phase" label="Phase" errors={errors}>
                <select id="f-phase" name="phase">
                  {["solid", "liquid", "gas"].map((p) => <option value={p} selected={(v.phase ?? "solid") === p}>{p[0].toUpperCase() + p.slice(1)}</option>)}
                </select>
              </Field>
              <Field name="intensity_units" label="Intensity units" errors={errors}>
                <select id="f-intensity_units" name="intensity_units">
                  {Object.entries(UNIT_LABELS).map(([u, label]) => <option value={u} selected={(v.intensity_units ?? "counts") === u}>{label}</option>)}
                </select>
              </Field>
            </div>
            <Field name="source_purity" label="Source and purity" errors={errors}>{input("source_purity", v)}</Field>
            <Field name="description" label="Comments" errors={errors}>
              <textarea id="f-description" name="description" rows={4}>{v.description ?? ""}</textarea>
            </Field>
            <StepNav back next="Continue" />
          </Step>

          <Step id="xas" hidden={v.type !== "xrayabs"}>
            {props.copied ? <Copied /> : <p class="hint">XDI files fill these in.</p>}
            <Suggested
              db={c.env.DB}
              table="xas_acquisition"
              prefix="xas_"
              columns={["facility", "beamline", "source_type", "monochromator", "detection_mode", "polarisation", "calibration_reference", "i0_normalisation"]}
              keys={2}
            >
              {XAS_LABELS.map(([key, label, hint]) => (
                <Field name={`xas_${key}`} label={label} errors={errors} hint={hint}>{input(`xas_${key}`, v)}</Field>
              ))}
            </Suggested>
            <StepNav back next="Continue" />
          </Step>

          <Step id="acquisition">
            {props.copied && <Copied />}
            {props.instruments.length > 0 && (
              <Field name="instrument" label="Instrument profile" errors={errors} hint="Facility calibrations for this microscope. Choosing one fills the angles below.">
                <select id="f-instrument" name="instrument">
                  <option value="">None</option>
                  {props.instruments.map((i) => (
                    <option value={`${i.id}:${i.version}`} selected={v.instrument === `${i.id}:${i.version}`} data-name={i.name} data-calibrations={i.calibrations}>
                      {i.facility ? `${i.facility}: ` : ""}{i.name}
                    </option>
                  ))}
                </select>
              </Field>
            )}
            <Suggested db={c.env.DB} table="eels_acquisition" prefix="" columns={["microscope", "detector", "gun_type", "acquisition_mode"]} keys={1}>
              <Field name="microscope" label="Microscope (or beamline)" errors={errors}>{input("microscope", v)}</Field>
              <Field name="detector" label="Spectrometer / detector" errors={errors}>{input("detector", v)}</Field>
              <Field name="gun_type" label="Gun type" errors={errors}>{input("gun_type", v, { placeholder: "e.g. Schottky FEG" })}</Field>
              <Field name="acquisition_mode" label="Acquisition mode" errors={errors}>{input("acquisition_mode", v, { placeholder: "STEM, TEM image, diffraction…" })}</Field>
            </Suggested>

            <EelsOnly v={v}>
            <fieldset class={`field${errors.beam_energy || errors.beam_energy_uncertainty || errors.beam_energy_choice ? " has-error" : ""}`} data-measured="beam_energy">
              <legend>Beam energy<Req /></legend>
              <div class="choice-buttons" role="radiogroup" aria-label="Beam energy" aria-required="true">
                {BEAM_ENERGIES.map((kv) => (
                  <label><input type="radio" name="beam_energy_choice" value={String(kv)} checked={choice === String(kv)} /><span>{kv} kV</span></label>
                ))}
                <label><input type="radio" name="beam_energy_choice" value="other" checked={choice === "other"} /><span>Other</span></label>
                <label><input type="radio" name="beam_energy_choice" value="unknown" checked={choice === "unknown"} /><span>Unknown</span></label>
              </div>
              <div class="measured-row beam-other">
                <input id="f-beam_energy" name="beam_energy" type="number" step="any" min="0" value={v.beam_energy ?? ""} aria-label="Other beam energy (kV)" />
                <span class="unit">kV</span>
                <label class="check"><input type="checkbox" name="beam_energy_approx" value="1" checked={!!v.beam_energy_approx} /> Approximate</label>
                <label for="f-beam_energy_uncertainty" class="inline-label">±</label>
                <input id="f-beam_energy_uncertainty" name="beam_energy_uncertainty" type="number" step="any" min="0" value={v.beam_energy_uncertainty ?? ""} aria-label="Beam energy uncertainty (kV)" />
              </div>
              <input type="hidden" name="beam_energy_source" value={v.beam_energy_source ?? "user"} />
              <p class="hint provenance" data-provenance="beam_energy">Where it came from: you.</p>
              {errors.beam_energy && <p class="error">{errors.beam_energy}</p>}
              {errors.beam_energy_choice && <p class="error">{errors.beam_energy_choice}</p>}
              {errors.beam_energy_uncertainty && <p class="error">{errors.beam_energy_uncertainty}</p>}
            </fieldset>

            <div class="grid-2">
              <Measured name="convergence" label="Convergence semi-angle" unit="mrad" v={v} errors={errors} hint="Where it came from: you." />
              <Measured name="collection" label="Collection semi-angle" unit="mrad" v={v} errors={errors} hint="Where it came from: you." />
            </div>

            <div class="grid-3">
              <Field name="dispersion_ev" label="Dispersion (eV/channel)" errors={errors}>{input("dispersion_ev", v, { type: "number", step: "any", min: 0 })}</Field>
              <Field name="monochromated" label="Monochromated" errors={errors}>
                <select id="f-monochromated" name="monochromated">
                  <option value="">Not stated</option>
                  <option value="1" selected={v.monochromated === "1"}>Yes</option>
                  <option value="0" selected={v.monochromated === "0"}>No</option>
                </select>
              </Field>
              <Field name="probe_size_nm2" label="Probe size (nm²)" errors={errors}>{input("probe_size_nm2", v, { type: "number", step: "any", min: 0 })}</Field>
            </div>
            </EelsOnly>

            <div class="grid-2">
              <Field name="resolution_ev" label="Energy resolution (eV)" errors={errors}>{input("resolution_ev", v, { type: "number", step: "any", min: 0 })}</Field>
              <Field name="integration_time_s" label="Integration time (s)" errors={errors}>{input("integration_time_s", v, { type: "number", step: "any", min: 0 })}</Field>
              <Field name="readouts" label="Number of readouts" errors={errors}>{input("readouts", v, { type: "number", step: "1", min: 0 })}</Field>
              <Field name="beam_current" label="Beam current" errors={errors}>{input("beam_current", v)}</Field>
            </div>
            <StepNav back next="Continue" />
          </Step>

          <Step id="treatment">
            <div class="grid-3">
              <Field name="background_subtracted" label="Background subtracted" errors={errors}>
                <select id="f-background_subtracted" name="background_subtracted">
                  <option value="">Not stated</option>
                  <option value="1" selected={v.background_subtracted === "1"}>Yes</option>
                  <option value="0" selected={v.background_subtracted === "0"}>No</option>
                </select>
              </Field>
              <Field name="dark_current" label="Dark current corrected" errors={errors}>
                <select id="f-dark_current" name="dark_current">
                  <option value="">Not stated</option>
                  <option value="1" selected={v.dark_current === "1"}>Yes</option>
                  <option value="0" selected={v.dark_current === "0"}>No</option>
                </select>
              </Field>
              <Field name="gain_variation" label="Gain variation corrected" errors={errors}>
                <select id="f-gain_variation" name="gain_variation">
                  <option value="">Not stated</option>
                  <option value="1" selected={v.gain_variation === "1"}>Yes</option>
                  <option value="0" selected={v.gain_variation === "0"}>No</option>
                </select>
              </Field>
            </div>
            <Field name="calibration" label="Energy calibration" errors={errors}>{input("calibration", v, { placeholder: "e.g. zero-loss peak at 0 eV" })}</Field>
            <EelsOnly v={v}>
            <div class="grid-3">
              <Field name="thickness_t_lambda" label="Relative thickness (t/λ)" errors={errors}>{input("thickness_t_lambda", v, { type: "number", step: "any", min: 0 })}</Field>
            </div>
            <fieldset class="field">
              <legend>Deconvolution</legend>
              <div class="checks-row">
                {[
                  ["deconv_fourier_log", "Fourier-log"],
                  ["deconv_fourier_ratio", "Fourier-ratio"],
                  ["deconv_stephens", "Stephens"],
                  ["deconv_richardson_lucy", "Richardson-Lucy"],
                  ["deconv_maximum_entropy", "Maximum entropy"],
                ].map(([name, label]) => (
                  <label class="check"><input type="checkbox" name={name} value="1" checked={!!v[name]} /> {label}</label>
                ))}
              </div>
              {input("deconv_other", v, { placeholder: "Other method", "aria-label": "Other deconvolution method" })}
            </fieldset>
            </EelsOnly>
            <StepNav back next="Continue" />
          </Step>

          <Step id="reference">
            {props.copied && <Copied />}
            <Field name="ref_doi" label="DOI of the paper" errors={errors} hint="Paste a DOI and press Look up to fill in the rest from CrossRef.">
              <div class="inline-form">
                {input("ref_doi", v, { placeholder: "10.1017/S1431927616000179" })}
                <button class="button secondary" type="button" id="doi-lookup">Look up</button>
              </div>
              <p class="hint" id="doi-status" aria-live="polite"></p>
            </Field>
            <div class="grid-2">
              <Field name="ref_title" label="Title" errors={errors}>{input("ref_title", v)}</Field>
              <Field name="ref_authors" label="Authors" errors={errors}>{input("ref_authors", v)}</Field>
              <Field name="ref_journal" label="Journal" errors={errors}>{input("ref_journal", v)}</Field>
              <div class="grid-4">
                <Field name="ref_year" label="Year" errors={errors}>{input("ref_year", v, { inputmode: "numeric" })}</Field>
                <Field name="ref_volume" label="Volume" errors={errors}>{input("ref_volume", v)}</Field>
                <Field name="ref_issue" label="Issue" errors={errors}>{input("ref_issue", v)}</Field>
                <Field name="ref_page" label="Pages" errors={errors}>{input("ref_page", v)}</Field>
              </div>
            </div>
            <Field name="ref_url" label="Web link (if no DOI)" errors={errors}>{input("ref_url", v, { type: "url" })}</Field>
            <Field name="ref_freetext" label="Other reference" errors={errors} hint="For example a thesis, a conference talk or “unpublished”.">{input("ref_freetext", v)}</Field>
            <Field name="associated" label="Associated EELSdb spectra" errors={errors} hint="Related spectra on this site, for example the low-loss of the same specimen. Search by name or formula, or paste their addresses.">
              {input("associated", v)}
              {Object.entries(v).filter(([k]) => k.startsWith("associated_note_")).map(([k, note]) => <input type="hidden" name={k} value={note} />)}
            </Field>
            <Field name="other_urls" label="Other links" errors={errors} hint="One per line: the address, then an optional title.">
              <textarea id="f-other_urls" name="other_urls" rows={2}>{v.other_urls ?? ""}</textarea>
            </Field>
            <StepNav back next="Review" />
          </Step>

          <Step id="review">
            <div id="summary" class="summary"></div>
            <div id="related" class="related">
              <h3>Related spectra</h3>
              <p class="hint related-tick">Tick any you want to link to this spectrum, and say how they differ.</p>
              <ul class="plain-list"></ul>
              <p class="hint">
                To link any other spectrum on EELSdb, search for it under{" "}
                <button type="button" class="link-button" data-goto="reference" data-field="associated">Associated EELSdb spectra</button>.
              </p>
            </div>
            <div id="final-checks" class="final-checks" hidden>
              <h3>File checks</h3>
              <p class="checks-status muted"></p>
              <ul class="findings"></ul>
            </div>
            {(!props.edit || props.edit.draft) && (
              <div class={`field${errors.agreement ? " has-error" : ""}`}>
                <LicenceAgreement licence={c.get("user")?.licence ?? null} lead="I agree to publish this data under the" required checked={!!v.agreement} />
                {errors.agreement && <p class="error">{errors.agreement}</p>}
              </div>
            )}
            {siteKey && !props.edit && <div class="cf-turnstile" data-sitekey={siteKey} data-appearance="interaction-only"></div>}
            {errors.turnstile && <p class="error">{errors.turnstile}</p>}
            <p class="error" id="submit-error" role="alert" hidden></p>
            <div class="step-nav">
              <button type="button" class="button secondary" data-back>Back</button>
              <p class="hint" id="submit-blocked" hidden></p>
              <button class="button" type="submit" id="submit-button" aria-describedby="submit-blocked">{props.edit && !props.edit.draft ? "Save changes" : "Submit for review"}</button>
              {props.edit && <a class="button secondary" href={props.edit.draft ? "/account/drafts/" : `/spectra/${encodeURIComponent(props.edit.slug)}/`}>Cancel</a>}
            </div>
          </Step>
        </form>
        <aside class="spectrum-panel" id="spectrum-panel" aria-label="Your spectrum" hidden>
          <p class="panel-name"></p>
          <div class="edge-box">
            <div class="panel-plot"></div>
            <section class="card-section">
              <h3 class="card-label" tabindex={-1}>Edges</h3>
              <ul class="picker-chips edge-list"></ul>
              <p class="hint edge-help"></p>
            </section>
            <p id="edge-status" aria-live="polite"></p>
            <div class="edge-menu" id="edge-menu" popover="auto"></div>
          </div>
        </aside>
      </div>
      <script src="/vendor/uPlot.iife.min.js" defer></script>
      <script src="/submit.js" type="module"></script>
      </>}
    </Layout>
  );
}

export const formValues = (body: Record<string, unknown>): Values =>
  Object.fromEntries(Object.entries(body).filter(([, v]) => typeof v === "string")) as Values;

// The stepped form posts in the background so the browser keeps the chosen files; it asks for JSON.
export const wantsJson = (c: C) => c.req.header("Accept")?.includes("application/json") ?? false;

export async function rejectForm(c: C, errors: Record<string, string>, status: 409 | 422, page: () => Promise<ReturnType<typeof SubmitPage>>) {
  return wantsJson(c) ? c.json({ errors }, status) : c.html(await page(), status);
}

export const finishForm = (c: C, url: string) => (wantsJson(c) ? c.json({ redirect: url }) : c.redirect(url));

submit.get("/submit-data/", requireUser, async (c) => {
  const db = c.env.DB;
  const user = c.get("user")!;
  const copy = c.req.query("copy");
  const from = copy
    ? await db.prepare("SELECT id, title, type FROM spectra WHERE slug = ? AND (status = 'published' OR (owner_id = ? AND status != 'rejected'))").bind(copy, user.id).first<{ id: number; title: string; type: string }>()
    : null;
  const bundle = from ? await loadBundle(db, from.id) : null;
  const { results: earlier } = await db.prepare(
    "SELECT slug, title, formula, status FROM spectra WHERE owner_id = ? AND status != 'rejected' ORDER BY created_at DESC, id DESC LIMIT 20",
  ).bind(user.id).all<{ slug: string; title: string; formula: string | null; status: string }>();
  return c.html(
    <SubmitPage c={c} v={bundle ? sharedValues(bundle) : {}} errors={{}} instruments={await approvedInstruments(db)} copied={bundle ? from! : undefined} earlier={earlier} />,
  );
});

submit.post("/submit-data/", requireUser, async (c) => {
  const user = c.get("user")!;
  const block = submitBlock(user);
  if (block) return wantsJson(c) ? c.json({ errors: block }, 403) : c.html(<SubmitPage c={c} v={{}} errors={{}} instruments={[]} />, 403);
  const body = await c.req.parseBody();
  const { form, errors } = parseForm(body as any);
  const uploads = await collectUploads(body, errors);
  if (!(await instrumentOk(c.env.DB, form))) errors.instrument = "Choose an approved instrument profile.";
  if (!body.agreement) errors.agreement = "Please agree to the licence to publish your data.";
  if (!(await turnstileOk(c.env, c.req.header("CF-Connecting-IP"), typeof body["cf-turnstile-response"] === "string" ? body["cf-turnstile-response"] : null))) {
    errors.turnstile = "The anti-spam check failed. Please try again.";
  }
  const recent = await c.env.DB.prepare("SELECT COUNT(*) AS n FROM submissions WHERE submitted_by = ? AND created_at > datetime('now', '-1 hour')")
    .bind(user.id)
    .first<number>("n");
  if ((recent ?? 0) >= MAX_PER_HOUR) errors.rate = `You can submit up to ${MAX_PER_HOUR} spectra an hour. Please wait a little and try again.`;

  if (Object.keys(errors).length) {
    return rejectForm(c, errors, 422, async () => <SubmitPage c={c} v={formValues(body)} errors={errors} instruments={await approvedInstruments(c.env.DB)} />);
  }

  const { id, slug } = await createSpectrum(c.env.DB, form, user);
  const fileRows = [];
  for (const [role, f, variant, note] of uploads) fileRows.push(await storeFile(c.env, id, role, f, variant, note));
  const checks = cleanBrowserChecks(body.browser_checks);
  await c.env.DB.batch([
    ...fileRows,
    c.env.DB.prepare("INSERT INTO submissions (spectrum_id, submitted_by, status, kind, browser_checks_json) VALUES (?, ?, 'pending', 'new', ?)")
      .bind(id, user.id, checks),
    c.env.DB.prepare("INSERT INTO history (spectrum_id, user_id, change_json) VALUES (?, ?, ?)")
      .bind(id, user.id, JSON.stringify({ action: "submitted", slug })),
  ]);
  return finishForm(c, `/account/submissions/?submitted=${id}`);
});

submit.get("/account/submissions/", requireUser, async (c) => {
  const user = c.get("user")!;
  const { results } = await c.env.DB.prepare(
    `SELECT s.id, s.slug, s.title, s.status AS spectrum_status, b.status, b.kind, b.created_at, b.moderator_notes
     FROM submissions b JOIN spectra s ON s.id = b.spectrum_id WHERE b.submitted_by = ? ORDER BY b.created_at DESC, b.id DESC`,
  ).bind(user.id).all<any>();
  const just = c.req.query("submitted");
  const justSlug = just
    ? await c.env.DB.prepare("SELECT slug FROM spectra WHERE id = ? AND owner_id = ?").bind(Number(just) || 0, user.id).first<string>("slug")
    : null;
  const STATUS: Record<string, string> = {
    pending: "Waiting for review",
    changes_requested: "Changes requested",
    approved: "Published",
    rejected: "Not accepted",
  };
  return c.html(
    <AccountLayout title="Your submissions" current="/account/submissions/" user={user}>
      <h1>Your submissions</h1>
      {just && (
        <p class="notice success" role="status">
          Thank you. Your spectrum is in the review queue; you will see its status here.{" "}
          <a href={justSlug ? `/submit-data/?copy=${encodeURIComponent(justSlug)}` : "/submit-data/"}>Submit another spectrum</a>
        </p>
      )}
      {results.length ? (
        <div class="table-scroll">
          <table>
            <thead><tr><th>Spectrum</th><th>Kind</th><th>Status</th><th>Moderator notes</th><th class="num">Sent</th></tr></thead>
            <tbody>
              {results.map((r) => (
                <tr>
                  <td>{r.spectrum_status === "published" ? <a href={`/spectra/${encodeURIComponent(r.slug)}/`}>{r.title}</a> : r.title}</td>
                  <td>{r.kind === "edit" ? "Edit" : "New"}</td>
                  <td>{STATUS[r.status] ?? r.status}</td>
                  <td>{r.moderator_notes ?? ""}</td>
                  <td class="num">{String(r.created_at).slice(0, 10)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <>
          <p class="muted">You have not submitted any spectra yet.</p>
          <p><a class="button" href="/submit-data/">Submit a spectrum</a></p>
        </>
      )}
    </AccountLayout>,
  );
});
