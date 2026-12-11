import { Hono, type Context } from "hono";
import type { SpectrumBundle } from "../api/format";
import { requireUser, type AppEnv } from "../auth";
import { isModerator } from "../instruments";
import { SPECTRUM_EXTENSIONS, checkUpload, cleanBrowserChecks, parseForm, valuesFromBundle, type ParsedForm } from "./form";
import { submitDraftStatements } from "./drafts";
import { SubmitPage, approvedInstruments, finishForm, formValues, rejectForm, wantsJson, submitBlock } from "./index";
import { mediaType } from "../files";
import { Layout } from "../pages/layout";
import { coreStatements, instrumentOk, ownerBundle, sha256Hex, textColumnsStatement, textStatements } from "./store";
import { HistoryTimeline, spectrumHistory } from "../pages/history";

export const edit = new Hono<AppEnv>();
type C = Context<AppEnv>;
/** Changes that need a moderator: the data, the specimen or how it was measured. */
const core = (f: ParsedForm) =>
  JSON.stringify({
    type: f.spectrum.type,
    phase: f.spectrum.phase,
    intensity_units: f.spectrum.intensity_units,
    xas: f.xas,
    formula: f.spectrum.formula,
    elements: f.elements,
    edges: f.edges,
    acquisition: f.acquisition,
    treatment: f.treatment,
  });

function textChanges(before: ParsedForm, after: ParsedForm) {
  const pairs: Record<string, [unknown, unknown]> = {
    title: [before.spectrum.title, after.spectrum.title],
    description: [before.spectrum.description, after.spectrum.description],
    source_purity: [before.spectrum.source_purity, after.spectrum.source_purity],
    keywords: [before.keywords, after.keywords],
    other_urls: [before.otherUrls, after.otherUrls],
    associated: [before.associated, after.associated],
    reference: [before.reference, after.reference],
  };
  return Object.fromEntries(Object.entries(pairs).filter(([, [x, y]]) => JSON.stringify(x) !== JSON.stringify(y)));
}

async function editable(c: C) {
  const user = c.get("user")!;
  const row = await c.env.DB.prepare("SELECT id, owner_id, status FROM spectra WHERE slug = ?").bind(c.req.param("slug")).first<any>();
  if (!row || !["published", "pending", "draft"].includes(row.status)) return null;
  if (row.owner_id !== user.id && (row.status === "draft" || !isModerator(user))) return null;
  const bundle = await ownerBundle(c.env.DB, row.id);
  return bundle && { bundle, status: row.status as string };
}

/** The spectrum being edited, with its current data file so the form can plot it. */
const editInfo = (b: SpectrumBundle) => ({
  slug: b.spectrum.slug,
  title: b.spectrum.title,
  draft: b.spectrum.status === "draft",
  file: b.legacyFile ? { url: `/${b.legacyFile.split("/").map(encodeURIComponent).join("/")}`, name: b.legacyFile.split("/").pop()! } : null,
});

edit.get("/spectra/:slug/edit/", requireUser, async (c) => {
  const found = await editable(c);
  if (!found) return c.notFound();
  const s = found.bundle.spectrum;
  return c.html(
    <SubmitPage c={c} v={valuesFromBundle(found.bundle)} errors={{}} instruments={await approvedInstruments(c.env.DB)} edit={editInfo(found.bundle)} />,
  );
});

edit.post("/spectra/:slug/edit/", requireUser, async (c) => {
  const found = await editable(c);
  if (!found) return c.notFound();
  const { bundle, status } = found;
  const s = bundle.spectrum;
  const user = c.get("user")!;
  const db = c.env.DB;
  const block = status === "draft" && submitBlock(user);
  if (block) {
    return wantsJson(c) ? c.json({ errors: block }, 403) : c.html(<SubmitPage c={c} v={valuesFromBundle(bundle)} errors={{}} instruments={await approvedInstruments(db)} edit={editInfo(bundle)} />, 403);
  }
  const body = await c.req.parseBody();
  const { form, errors } = parseForm(body as any);
  const file = body.file instanceof File && body.file.size ? body.file : null;
  if (file) {
    const e = await checkUpload(file, SPECTRUM_EXTENSIONS, "Spectrum file");
    if (e) errors.file = e;
  }
  if (Object.keys(errors).length) {
    return rejectForm(c, errors, 422, async () => <SubmitPage c={c} v={formValues(body)} errors={errors} instruments={await approvedInstruments(db)} edit={editInfo(found.bundle)} />);
  }

  if (!(await instrumentOk(db, form))) {
    errors.instrument = "Choose an approved instrument profile.";
    return rejectForm(c, errors, 422, async () => <SubmitPage c={c} v={formValues(body)} errors={errors} instruments={await approvedInstruments(db)} edit={editInfo(found.bundle)} />);
  }

  if (status === "draft" && !body.agreement) {
    errors.agreement = "Please agree to the licence to publish your data.";
    return rejectForm(c, errors, 422, async () => <SubmitPage c={c} v={formValues(body)} errors={errors} instruments={await approvedInstruments(db)} edit={editInfo(found.bundle)} />);
  }

  const before = parseForm(valuesFromBundle(bundle)).form;
  const coreChanged = core(before) !== core(form) || !!file;
  const changes = textChanges(before, form);
  const back = `/spectra/${encodeURIComponent(s.slug)}/`;
  const ownerId = s.owner_id ?? null;

  if (coreChanged && status === "published") {
    const waiting = await db.prepare("SELECT 1 FROM submissions WHERE spectrum_id = ? AND kind = 'edit' AND status IN ('pending', 'changes_requested')")
      .bind(s.id).first();
    if (waiting) {
      errors.file = "A change to the data or measurement of this spectrum is already waiting for review. Please wait for it before sending another.";
      return rejectForm(c, errors, 409, async () => <SubmitPage c={c} v={formValues(body)} errors={errors} instruments={await approvedInstruments(db)} edit={editInfo(found.bundle)} />);
    }
  }

  let fileKey: string | null = null;
  let sha256 = "";
  if (file) {
    fileKey = `submissions/${s.id}/edit-${Date.now()}/${file.name.replace(/[^\w.\-]+/g, "_")}`;
    const bytes = await file.arrayBuffer();
    sha256 = await sha256Hex(bytes);
    await c.env.FILES.put(fileKey, bytes, { httpMetadata: { contentType: mediaType(file.name) }, sha256 });
  }

  const statements: D1PreparedStatement[] = [];
  if (Object.keys(changes).length) {
    statements.push(
      textColumnsStatement(db, s.id, form),
      ...(await textStatements(db, s.id, form, ownerId)),
      db.prepare("INSERT INTO history (spectrum_id, user_id, change_json) VALUES (?, ?, ?)")
        .bind(s.id, user.id, JSON.stringify({ action: "edited", changes })),
    );
  }

  if (coreChanged && status === "published") {
    // The data and measurement wait for a moderator; text changes above are already published.
    statements.push(
      db.prepare("INSERT INTO submissions (spectrum_id, submitted_by, status, kind, change_json) VALUES (?, ?, 'pending', 'edit', ?)")
        .bind(s.id, user.id, JSON.stringify({ form, file: fileKey && { key: fileKey, name: file!.name, bytes: file!.size, sha256 } })),
      db.prepare("INSERT INTO history (spectrum_id, user_id, change_json) VALUES (?, ?, ?)")
        .bind(s.id, user.id, JSON.stringify({ action: "edit submitted for review" })),
    );
    await db.batch(statements);
    return finishForm(c, `/account/submissions/?edited=${s.id}`);
  }

  if (status === "draft") {
    statements.push(...coreStatements(db, s.id, form), ...submitDraftStatements(db, s.id, user, cleanBrowserChecks(body.browser_checks)));
    if (fileKey) statements.push(...replaceOriginal(db, s.id, fileKey, file!, sha256));
    await db.batch(statements);
    return finishForm(c, `/account/submissions/?submitted=${s.id}`);
  }

  if (coreChanged) {
    // Not published yet: the edit applies in full, and a submission sent back for changes returns to the queue.
    statements.push(
      ...coreStatements(db, s.id, form),
      db.prepare("UPDATE submissions SET status = 'pending', resubmitted_at = datetime('now') WHERE spectrum_id = ? AND kind = 'new' AND status = 'changes_requested'").bind(s.id),
      db.prepare("INSERT INTO history (spectrum_id, user_id, change_json) VALUES (?, ?, ?)")
        .bind(s.id, user.id, JSON.stringify({ action: "edited", changes: { core: [JSON.parse(core(before)), JSON.parse(core(form))] } })),
    );
    if (fileKey) statements.push(...replaceOriginal(db, s.id, fileKey, file!, sha256));
  } else if (status === "pending" && statements.length) {
    statements.push(db.prepare("UPDATE submissions SET status = 'pending', resubmitted_at = datetime('now') WHERE spectrum_id = ? AND kind = 'new' AND status = 'changes_requested'").bind(s.id));
  }
  if (statements.length) await db.batch(statements);
  return finishForm(c, status === "published" ? back : "/account/submissions/");
});

const replaceOriginal = (db: D1Database, id: number, key: string, file: File, sha256: string) => [
  db.prepare("DELETE FROM files WHERE spectrum_id = ? AND role = 'original'").bind(id),
  db.prepare("INSERT INTO files (spectrum_id, role, r2_key, filename, media_type, bytes, sha256) VALUES (?, 'original', ?, ?, ?, ?, ?)")
    .bind(id, key, file.name, mediaType(file.name), file.size, sha256),
];

edit.get("/spectra/:slug/history/", async (c) => {
  const row = await c.env.DB.prepare("SELECT id, title, slug, published_at, author_display, author_slug FROM spectra WHERE slug = ? AND status = 'published'").bind(c.req.param("slug")).first<any>();
  if (!row) return c.notFound();
  return c.html(
    <Layout title={`History of ${row.title}`} path="/spectra/" user={c.get("user")}>
      <p class="small back-link"><a href={`/spectra/${encodeURIComponent(row.slug)}/`}>← {row.title}</a></p>
      <h1>History</h1>
      <HistoryTimeline events={await spectrumHistory(c.env.DB, row)} />
    </Layout>,
  );
});
