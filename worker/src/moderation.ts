// Moderation decisions and reprocessing at review, for the admin pages.
import type { User } from "./auth";
import { sendEmail } from "./email";
import type { ParsedForm } from "./submit/form";
import { mediaType } from "./files";
import { coreStatements, sha256Hex } from "./submit/store";

export type Decision = "approve" | "request_changes" | "reject";
export const DECISIONS: Decision[] = ["approve", "request_changes", "reject"];

export const QUEUE_SQL = `
  SELECT b.id, b.kind, b.status, b.created_at, b.spectrum_id, s.slug, s.title, s.type, s.formula, s.licence,
         u.display_name AS submitter, u.id AS submitter_id
  FROM submissions b JOIN spectra s ON s.id = b.spectrum_id LEFT JOIN users u ON u.id = b.submitted_by`;

const parseJson = (s: string | null) => {
  try {
    return s ? JSON.parse(s) : null;
  } catch {
    return null;
  }
};

export type StagedFile = { key: string; filename: string; bytes: number; sha256: string };
export type ProcessingRecord = { tools: { tool: string; version: string }[]; warnings?: unknown; values?: Record<string, number | boolean | null> };
/** What an edit submission proposes, and what review has prepared for it; applied on approval. */
export type EditChange = {
  form: ParsedForm;
  file: { key: string; name: string; bytes: number; sha256?: string } | null;
  processed?: Record<string, StagedFile>;
  processing?: ProcessingRecord;
};

export function processingStatements(db: D1Database, spectrumId: number, record: ProcessingRecord) {
  const statements = [
    db.prepare("DELETE FROM processing WHERE spectrum_id = ?").bind(spectrumId),
    ...record.tools.map((t, i) =>
      db.prepare("INSERT INTO processing (spectrum_id, tool, version, warnings_json) VALUES (?, ?, ?, ?)")
        .bind(spectrumId, String(t.tool), String(t.version), i === 0 ? JSON.stringify(record.warnings ?? []) : null),
    ),
  ];
  // The energy range and step measured from the file at review are authoritative.
  const v = record.values ?? {};
  const n = (x: unknown) => (typeof x === "number" && Number.isFinite(x) ? x : null);
  if (n(v.min_energy_ev) !== null || n(v.max_energy_ev) !== null || n(v.step_ev) !== null) {
    statements.push(
      db.prepare("UPDATE spectra SET min_energy_ev = COALESCE(?1, min_energy_ev), max_energy_ev = COALESCE(?2, max_energy_ev), step_ev = IIF(?4 = 0, NULL, COALESCE(?3, step_ev)), step_uniform = COALESCE(?4, step_uniform), legacy_v1 = NULL WHERE id = ?5")
        .bind(n(v.min_energy_ev), n(v.max_energy_ev), n(v.step_ev), typeof v.step_uniform === "boolean" ? Number(v.step_uniform) : null, spectrumId),
    );
  }
  return statements;
}

export async function submissionDetail(db: D1Database, id: number) {
  const sub = await db.prepare(`${QUEUE_SQL} WHERE b.id = ?`).bind(id).first<any>();
  if (!sub) return null;
  const extra = await db.prepare("SELECT browser_checks_json, change_json, moderator_notes FROM submissions WHERE id = ?").bind(id).first<any>();
  const { results: files } = await db.prepare("SELECT role, variant, note, r2_key, filename, bytes, sha256 FROM files WHERE spectrum_id = ? ORDER BY id").bind(sub.spectrum_id).all<any>();
  const change = parseJson(extra.change_json) as EditChange | null;
  // A new file in an edit is not attached to the spectrum until approval; reviewers get it as role "edit".
  if (change?.file) files.push({ role: "edit", r2_key: change.file.key, filename: change.file.name, bytes: change.file.bytes, sha256: change.file.sha256 ?? null });
  return {
    ...sub,
    browser_checks: parseJson(extra.browser_checks_json),
    change,
    moderator_notes: extra.moderator_notes,
    files,
  };
}

/** Published or pending spectra whose original or legacy file is byte-for-byte the submission's file. */
export async function duplicateSpectra(db: D1Database, d: Detail) {
  const sha = ["edit", "original"].map((role) => d.files.find((f: any) => f.role === role)).find(Boolean)?.sha256;
  if (!sha) return [];
  const { results } = await db.prepare(
    `SELECT DISTINCT s.slug, s.title FROM files f JOIN spectra s ON s.id = f.spectrum_id
     WHERE f.sha256 = ? AND f.role IN ('original', 'legacy') AND s.status IN ('published', 'pending') AND s.id != ? ORDER BY s.id`,
  ).bind(sha, d.spectrum_id).all<{ slug: string; title: string }>();
  return results;
}

export const PROCESSED_ROLES = ["msa", "hspy", "metadata"];

type Detail = NonNullable<Awaited<ReturnType<typeof submissionDetail>>>;

/** What the moderator's browser reprocesses: the file, and the values the spectrum has (or would have after an edit). */
export async function reviewInput(db: D1Database, d: Detail) {
  const one = (sql: string) => db.prepare(sql).bind(d.spectrum_id);
  const [spectrum, acquisition, reference, { results: elements }, { results: edges }] = await Promise.all([
    one("SELECT slug, title, type, formula FROM spectra WHERE id = ?").first<any>(),
    one("SELECT * FROM eels_acquisition WHERE spectrum_id = ?").first(),
    one("SELECT doi FROM reference WHERE spectrum_id = ?").first(),
    one("SELECT element FROM spectrum_elements WHERE spectrum_id = ? ORDER BY position").all<any>(),
    one("SELECT element, edge FROM spectrum_edges WHERE spectrum_id = ? ORDER BY position").all<any>(),
  ]);
  // An edit with a new file is reviewed on that file; otherwise on the spectrum's original.
  const file = ["edit", "original"].map((role) => d.files.find((f: any) => f.role === role)).find(Boolean);
  return {
    spectrum,
    acquisition,
    reference,
    elements: elements.map((e) => e.element),
    edges: edges.map((e) => `${e.element}_${e.edge}`),
    proposed: d.change?.form ?? null,
    file: file ? { role: file.role, filename: file.filename } : null,
  };
}

/**
 * Files made by reprocessing at review. For a new spectrum they attach directly (it is not public yet);
 * for an edit they wait in the submission until approval.
 */
export async function storeProcessed(env: Env, d: Detail, files: [string, File][], record: ProcessingRecord) {
  const db = env.DB;
  const statements: D1PreparedStatement[] = [];
  const staged: Record<string, StagedFile> = {};
  for (const [role, file] of files) {
    const filename = file.name.replace(/[^\w.\-]+/g, "_") || `${d.slug}.${role}`;
    const bytes = await file.arrayBuffer();
    const sha = await sha256Hex(bytes);
    // Per submission, so an edit's reprocessed file never replaces the published one before approval.
    const key = `files/${d.spectrum_id}/s${d.id}/${filename}`;
    await env.FILES.put(key, bytes, { httpMetadata: { contentType: mediaType(filename) }, sha256: sha });
    staged[role] = { key, filename, bytes: bytes.byteLength, sha256: sha };
    statements.push(
      db.prepare("DELETE FROM files WHERE spectrum_id = ? AND role = ?").bind(d.spectrum_id, role),
      db.prepare("INSERT INTO files (spectrum_id, role, r2_key, filename, media_type, bytes, sha256) VALUES (?, ?, ?, ?, ?, ?, ?)")
        .bind(d.spectrum_id, role, key, filename, mediaType(filename), bytes.byteLength, sha),
    );
  }
  if (d.kind === "edit" && d.change) {
    const change: EditChange = { ...d.change, processed: { ...d.change.processed, ...staged }, processing: record };
    await db.prepare("UPDATE submissions SET change_json = ? WHERE id = ?").bind(JSON.stringify(change), d.id).run();
  } else {
    await db.batch([...statements, ...processingStatements(db, d.spectrum_id, record)]);
  }
}

const MESSAGES: Record<Decision, (title: string, notes: string | null) => { subject: string; text: string }> = {
  approve: (title) => ({ subject: `Published: ${title}`, text: `Your spectrum "${title}" is now published in the EELS Data Base. Thank you!` }),
  request_changes: (title, notes) => ({
    subject: `Changes requested: ${title}`,
    text: `A moderator asks for changes to "${title}" before it can be published:\n\n${notes ?? ""}\n\nYou can edit it from your submissions page.`,
  }),
  reject: (title, notes) => ({ subject: `Not accepted: ${title}`, text: `Your submission "${title}" was not accepted.\n\n${notes ?? ""}` }),
};

/** Applies a decision and returns the error message if it cannot be made. */
export async function decide(env: Env, id: number, decision: Decision, notes: string | null, moderator: User): Promise<string | null> {
  const db = env.DB;
  const sub = await db.prepare("SELECT * FROM submissions WHERE id = ?").bind(id).first<any>();
  if (!sub) return "No such submission.";
  if (!["pending", "changes_requested"].includes(sub.status)) return `This submission was already ${sub.status}.`;
  const spectrum = await db.prepare("SELECT id, title, status FROM spectra WHERE id = ?").bind(sub.spectrum_id).first<any>();
  const status = { approve: "approved", request_changes: "changes_requested", reject: "rejected" }[decision];

  const statements = [
    db.prepare("UPDATE submissions SET status = ?, moderator_notes = ?, decided_at = datetime('now'), decided_by = ? WHERE id = ?")
      .bind(status, notes, moderator.id, id),
    db.prepare("INSERT INTO history (spectrum_id, user_id, change_json) VALUES (?, ?, ?)")
      .bind(sub.spectrum_id, moderator.id, JSON.stringify({ action: `${sub.kind} ${status.replace("_", " ")}`, notes })),
  ];
  if (sub.kind === "new" && decision === "approve") {
    statements.push(db.prepare("UPDATE spectra SET status = 'published', published_at = datetime('now'), accession = COALESCE(accession, (SELECT COALESCE(MAX(accession), 0) + 1 FROM spectra)) WHERE id = ?").bind(sub.spectrum_id));
  }
  if (sub.kind === "new" && decision === "reject") {
    statements.push(db.prepare("UPDATE spectra SET status = 'rejected' WHERE id = ?").bind(sub.spectrum_id));
  }
  if (sub.kind === "edit" && decision === "approve") {
    // Only the specimen and measurement: text changes were published when they were made.
    const change = JSON.parse(sub.change_json) as EditChange;
    statements.push(...coreStatements(db, sub.spectrum_id, change.form));
    if (change.file) {
      // The legacy file stays at its old URL; the new upload becomes the original and the download.
      statements.push(
        db.prepare("DELETE FROM files WHERE spectrum_id = ? AND role IN ('original', 'legacy', 'msa', 'hspy', 'metadata')").bind(sub.spectrum_id),
        db.prepare("INSERT INTO files (spectrum_id, role, r2_key, filename, media_type, bytes, sha256) VALUES (?, 'original', ?, ?, ?, ?, ?)")
          .bind(sub.spectrum_id, change.file.key, change.file.name, mediaType(change.file.name), change.file.bytes, change.file.sha256 ?? null),
      );
    }
    for (const [role, f] of Object.entries(change.processed ?? {})) {
      statements.push(
        db.prepare("DELETE FROM files WHERE spectrum_id = ? AND role = ?").bind(sub.spectrum_id, role),
        db.prepare("INSERT INTO files (spectrum_id, role, r2_key, filename, media_type, bytes, sha256) VALUES (?, ?, ?, ?, ?, ?, ?)")
          .bind(sub.spectrum_id, role, f.key, f.filename, mediaType(f.filename), f.bytes, f.sha256),
      );
    }
    if (change.processing) statements.push(...processingStatements(db, sub.spectrum_id, change.processing));
  }
  await db.batch(statements);

  const submitter = await db
    .prepare("SELECT email FROM user_emails WHERE user_id = ? AND verified = 1 ORDER BY is_primary DESC, id LIMIT 1")
    .bind(sub.submitted_by)
    .first<string>("email");
  if (submitter) await sendEmail(env, { to: submitter, ...MESSAGES[decision](spectrum.title, notes) });
  return null;
}
