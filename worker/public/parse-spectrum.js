// Keep the column preferences in step with read_xdi and xas_columns in python/eelsdb/io.py (ADR 0040).
function xdiReader(header, width) {
  const columns = Array.from({ length: width }, (_, i) => header["column." + (i + 1)] ?? "");
  const names = columns.map((c) => c.split(/\s/, 1)[0].replace(/:$/, ""));
  const find = (...labels) => labels.map((label) => names.indexOf(label)).find((i) => i >= 0);
  const e = Math.max(0, names.findIndex((name) => name === "e" || name === "en" || name.startsWith("energ") || name.startsWith("e(")));
  const scale = columns[e].endsWith("kev") ? 1000 : 1;
  const spacing = Number(header["mono.d_spacing"]);
  const radians = columns[e].includes("rad") ? 1 : Math.PI / 180;
  // With an angle instead of energy, Bragg's law gives eV from the monochromator spacing in angstroms.
  const energy = names[e] === "angle" && spacing > 0
    ? (row) => 12398.419843320026 / (2 * spacing * Math.sin(row[e] * radians))
    : (row) => row[e] * scale;

  const mu = find("mutrans", "mufluor", "mu", "xmu", "mutey", "normtrans", "normfluor", "norm", "flat");
  const i0 = find("i0", "io", "mon", "monitor");
  const it = find("itrans", "it", "i1");
  const fluo = find("ifluor", "if", "fluo", "pfy", "tfy", "tey");
  let intensity;
  if (mu !== undefined && mu !== e) intensity = (row) => row[mu];
  else if (i0 !== undefined && it !== undefined) intensity = (row) => Math.log(row[i0] / row[it]);
  else if (i0 !== undefined && fluo !== undefined) intensity = (row) => row[fluo] / row[i0];
  else intensity = (row) => row[e === 0 ? 1 : 0];
  return (row) => [energy(row), intensity(row)];
}

/** Parse MSA (XY or Y), XDI or two-column text into [energies, intensities]. */
export function parseSpectrum(text) {
  const xdi = text.trimStart().startsWith("# XDI/");
  let readXdi;
  const header = {};
  const x = [];
  const y = [];
  let inData = false;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith("#")) {
      if (xdi) {
        const body = line.replace(/^#+\s*/, "");
        if (body.startsWith("///") || body.startsWith("---")) inData = true;
        const m = !inData && body.match(/^(column\.\d+|mono\.d_spacing)\s*:\s*(.+)$/i);
        if (m) header[m[1].toLowerCase()] = m[2].toLowerCase();
        continue;
      }
      const m = line.match(/^#([A-Z0-9 -]+?)\s*:\s*(.*)$/i);
      if (m) header[m[1].trim().toUpperCase()] = m[2].trim();
      if (/^#SPECTRUM/i.test(line)) inData = true;
      if (/^#ENDOFDATA/i.test(line)) break;
      continue;
    }
    if (!/^[-+.\d]/.test(line)) continue;
    const nums = line.split(/[\s,;]+/).filter(Boolean).map(Number);
    if (!xdi && nums.some(Number.isNaN)) continue;
    if (xdi && nums.length >= 2) {
      readXdi ??= xdiReader(header, nums.length);
      const [energy, mu] = readXdi(nums);
      if (!Number.isFinite(energy) || !Number.isFinite(mu)) continue;
      x.push(energy);
      y.push(mu);
    } else if (inData && (header.DATATYPE || "").toUpperCase() === "Y") {
      y.push(...nums);
    } else if (nums.length >= 2) {
      x.push(nums[0]);
      y.push(nums[1]);
    }
  }
  if (!x.length) {
    const offset = parseFloat(header.OFFSET) || 0;
    const step = parseFloat(header.XPERCHAN) || 1;
    for (let i = 0; i < y.length; i++) x.push(offset + step * i);
  }
  // uPlot needs increasing x.
  const order = x.map((_, i) => i).sort((a, b) => x[a] - x[b]);
  return [order.map((i) => x[i]), order.map((i) => y[i])];
}
