// A spectrum's data in other formats, converted on request from its stored MSA, XDI or two-column text file, and its
// stored HSPY file, so every format has an address made from the slug.
import type { Context } from "hono";
import type { AppEnv } from "../auth";
import { SITE, loadBundle, type SpectrumBundle } from "../api/format";
import { licenceOf } from "../api/metadata";
import { formatV2 } from "../api/v2";
import { attachment } from "../files";
import { parseSpectrum } from "../preview";
import { recordDownload } from "../usage";
import { PLOTTABLE, visibleSpectrumId } from "./spectrum";
import { variantUnits } from "../submit/form";
import { accessionId } from "../accession";

export const FORMATS = ["msa", "csv", "json", "hspy", "xdi"] as const;
const TYPES = { msa: "text/plain; charset=utf-8", csv: "text/csv; charset=utf-8", json: "application/json", hspy: "application/x-hdf5", xdi: "text/plain; charset=utf-8" };

const UNITS: Record<string, string> = { counts: "counts", oscillator_strength: "oscillator strength", mu: "mu", optical_density: "optical density", optical_density_per_nm: "optical density per nm", normalised: "normalised" };

/** EMSA/MAS 1.0 as XY, so non-uniform energy axes stay exact, with the EELS header fields that are known. */
export function toMsa(b: SpectrumBundle, x: number[], y: number[]) {
  const s = b.spectrum;
  const a = b.acquisition ?? {};
  const step = x.length > 1 ? (x.at(-1)! - x[0]) / (x.length - 1) : 1;
  const lines = [
    "#FORMAT      : EMSA/MAS Spectral Data File",
    "#VERSION     : 1.0",
    `#TITLE       : ${String(s.title).slice(0, 64)}`,
    "#OWNER       : EELS Data Base",
    `#NPOINTS     : ${x.length}`,
    "#NCOLUMNS    : 1",
    "#XUNITS      : eV",
    `#YUNITS      : ${UNITS[s.intensity_units] ?? s.intensity_units}`,
    "#DATATYPE    : XY",
    `#XPERCHAN    : ${+step.toPrecision(8)}`,
    `#OFFSET      : ${x[0]}`,
    ...(s.technique === "eels" ? ["#SIGNALTYPE  : ELS"] : []),
    ...([
      ["BEAMKV   -kV", a.beam_energy_kv],
      ["CONVANGLE-mR", a.convergence_mrad],
      ["COLLANGLE-mR", a.collection_mrad],
    ] as const).filter(([, v]) => v !== null && v !== undefined).map(([k, v]) => `#${k}: ${v}`),
    `#COMMENT     : ${SITE}/spectra/${s.slug}/ (${licenceOf(s.licence).short})`,
    "#SPECTRUM    : Spectral Data Starts Here",
    ...x.map((e, i) => `${e}, ${y[i]}`),
    "#ENDOFDATA   :",
  ];
  return lines.join("\r\n") + "\r\n";
}

/** XDI's edge names are single subshells: an EELS-style group such as L2,3 or M4,5 becomes its lowest-energy member. */
export const xdiEdge = (edge: string) => edge.replace(/^([A-Z])(\d),(\d)$/, (_, shell, a, b) => `${shell}${Math.max(+a, +b)}`);

/** XDI 1.0 for X-ray absorption spectra, readable by Larch, Athena and other XAS software; EELSdb's own fields are in an EELSdb namespace. */
export function toXdi(b: SpectrumBundle, x: number[], y: number[]) {
  const s = b.spectrum;
  const xas = b.xas ?? {};
  const mode = String(xas.detection_mode ?? "").toLowerCase();
  const kind = /fluor/.test(mode) ? "fluor" : /yield|tey|electron/.test(mode) ? "tey" : /trans/.test(mode) ? "trans" : "";
  // XDI defines mutrans, mufluor, normtrans and normfluor. It has none for electron yield or an unknown mode, so those
  // use Larch's mutey and plain mu (Larch makes every label an array of the same name).
  const label = s.intensity_units === "normalised" ? (kind === "fluor" || kind === "trans" ? `norm${kind}` : "norm") : `mu${kind}`;
  const edge = b.edges[0];
  const doi = b.reference?.doi;
  const field = (k: string, v: unknown) => (v === null || v === undefined || v === "" ? [] : [`# ${k}: ${String(v).replace(/[\r\n]+/g, " ")}`]);
  const lines = [
    "# XDI/1.0 EELSdb/2",
    "# Column.1: energy eV",
    `# Column.2: ${label}`,
    ...(edge ? [...field("Element.symbol", edge.element), ...field("Element.edge", xdiEdge(edge.edge))] : []),
    ...field("Facility.name", xas.facility),
    ...field("Facility.xray_source", xas.source_type),
    ...field("Beamline.name", xas.beamline),
    ...field("Mono.name", xas.monochromator),
    ...field("Sample.name", s.title),
    ...field("Sample.formula", s.formula),
    ...field("EELSdb.accession", s.accession ? accessionId(s.accession) : null),
    ...field("EELSdb.url", `${SITE}/spectra/${s.slug}/`),
    ...field("EELSdb.licence", licenceOf(s.licence).short),
    ...field("EELSdb.doi", doi),
    ...field("EELSdb.edges", b.edges.map((e) => `${e.element}_${e.edge}`).join(" ")),
    ...field("EELSdb.intensity_units", s.intensity_units),
    ...field("EELSdb.detection_mode", xas.detection_mode),
    ...field("EELSdb.resolving_power", xas.resolving_power),
    ...field("EELSdb.polarisation", xas.polarisation),
    ...field("EELSdb.calibration_reference", xas.calibration_reference),
    ...field("EELSdb.i0_normalisation", xas.i0_normalisation),
    "# ///",
    ...String(s.description ?? "").split(/\r?\n/).filter((l) => l.trim()).map((l) => `# ${l.trim()}`),
    `# Cite the contributor${doi ? ` (doi:${doi})` : ""} and the EELS Data Base. Licence: ${licenceOf(s.licence).short}.`,
    "#----",
    `# energy ${label}`,
    ...x.map((e, i) => `${e} ${y[i]}`),
  ];
  return lines.join("\n") + "\n";
}

export const toCsv = (b: SpectrumBundle, x: number[], y: number[]) =>
  [`energy_ev,${b.spectrum.intensity_units}`, ...x.map((e, i) => `${e},${y[i]}`)].join("\n") + "\n";

export const toJson = (b: SpectrumBundle, x: number[], y: number[]) => JSON.stringify({ ...formatV2(b), data: { energy_ev: x, intensity: y } });

export async function downloadSpectrum(c: Context<AppEnv>) {
  const format = c.req.param("format") as (typeof FORMATS)[number];
  const id = await visibleSpectrumId(c, c.req.param("slug")!);
  const b = id === null ? null : await loadBundle(c.env.DB, id);
  const version = c.req.query("version");
  const hspy = b?.files.find((f) => f.role === "hspy");
  const key =
    format === "hspy"
      ? !version && hspy?.r2_key
      : version
        ? b?.files.find((f) => f.role === "variant" && f.variant === version && PLOTTABLE.test(f.filename))?.r2_key
        : b?.legacyFile;
  const object = key && !(format === "xdi" && b?.spectrum.technique !== "xas") ? await c.env.FILES.get(key) : null;
  if (!b || !object) return c.notFound();
  let body: BodyInit = object.body;
  if (format !== "hspy") {
    const [x, y] = parseSpectrum(await object.text());
    if (x.length < 2) return c.notFound();
    const units = variantUnits(version ?? "") ?? b.spectrum.intensity_units;
    body = { msa: toMsa, csv: toCsv, json: toJson, xdi: toXdi }[format]({ ...b, spectrum: { ...b.spectrum, intensity_units: units } }, x, y);
  }
  const name = version ? `${b.spectrum.slug}-${version}.${format}` : `${b.spectrum.slug}.${format}`;
  recordDownload(c, b.spectrum.id, format);
  return new Response(body, {
    headers: {
      "Content-Type": TYPES[format],
      "Content-Disposition": attachment(name),
      "Content-Security-Policy": "sandbox; default-src 'none'",
      "Cache-Control": b.spectrum.status === "published" ? "public, max-age=3600" : "private, no-store",
      "Access-Control-Allow-Origin": "*",
    },
  });
}
