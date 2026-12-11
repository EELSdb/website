// Submit form, one step at a time: files are checked in the browser with Pyodide (RosettaSciIO +
// eelsdb.checks) and pre-fill the form; DOIs are looked up on CrossRef; instrument profiles fill angles.
// Without this script the page is one long form that posts normally, and moderators re-check every file.

import { esc, exactElement, picker as chipPicker, rankElement } from "./picker.js";
import { addPlotTools, boxZoom, copyEnergy, MIN_DRAG, tickLabels, tooltip } from "./plot-tools.js";
import { RSCIIO, loadReader } from "./pyreader.js";

const TIMEOUT_MS = 90_000;
const MAX_BYTES = 50 * 1024 * 1024;
const SPECTRUM_EXT = ["dm3", "dm4", "msa", "emsa", "emd", "hspy", "txt", "csv", "xdi", "spec", "spc", "prj", "nxs", "h5", "hdf5", "dat", "xmu", "nor", "xas", "os"];
const COMPANION_EXT = ["emd", "ser", "emi", "dm3", "dm4"];

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const form = $("#submit-form");
const editing = form.dataset.edit === "1";
// Not form.elements: the form has a field called "elements", which shadows it.
const field = (name) => form.querySelector(`[name="${name}"]`);
const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.filter((c) => c !== null && c !== undefined && c !== false));
  return node;
};

const SOURCE_TEXT = {
  file: "From the spectrum file. Please check it is right: DigitalMicrograph often keeps old values.",
  companion: "From the companion file. Please check it is right.",
  profile: "From the instrument profile.",
  user: "Where it came from: you.",
};

function setProvenance(name, source) {
  field(`${name}_source`).value = source;
  const note = form.querySelector(`[data-provenance="${name}"]`);
  note.textContent = SOURCE_TEXT[source] ?? SOURCE_TEXT.user;
  note.classList.toggle("from-file", source !== "user");
}

// Typing over a pre-filled value makes it the submitter's own.
for (const name of ["beam_energy", "convergence", "collection"]) {
  form.querySelector(`[data-measured="${name}"]`).addEventListener("input", (e) => {
    if (!e.target.name?.endsWith("_uncertainty")) setProvenance(name, "user");
  });
}
form.addEventListener("input", (e) => {
  e.target.classList?.remove("prefilled");
  e.target.setCustomValidity?.("");
});
form.addEventListener("change", (e) => e.target.setCustomValidity?.(""));

const markFilled = (name) => {
  field(name)?.classList.add("prefilled");
  $("[data-prefilled]").hidden = false;
};

/** Fill a measured value only if the submitter has not given one. */
function prefill(name, value, source) {
  if (value === null || value === undefined || !Number.isFinite(value) || value <= 0) return false;
  if (name === "beam_energy") {
    const chosen = form.querySelector('input[name="beam_energy_choice"]:checked');
    if (chosen && chosen.value !== "other") return false;
    if (chosen && field("beam_energy").value) return false;
    const preset = form.querySelector(`input[name="beam_energy_choice"][value="${Math.round(value)}"]`);
    if (preset && Math.abs(value - Math.round(value)) < 0.01) preset.checked = true;
    else {
      form.querySelector('input[name="beam_energy_choice"][value="other"]').checked = true;
      field("beam_energy").value = +value.toFixed(3);
    }
    syncBeam();
  } else {
    if (field(name).value || field(`${name}_unknown`).checked) return false;
    field(name).value = +value.toFixed(3);
  }
  setProvenance(name, source);
  return true;
}

const fillIfEmpty = (name, value) => {
  if (value === null || value === undefined || value === "" || !field(name) || field(name).value) return false;
  field(name).value = value;
  markFilled(name);
  return true;
};

// Elements from the formula, until the submitter edits them. Only real symbols, as the server does.
const SYMBOLS = new Set(field("formula").dataset.symbols.split(" "));
const elementList = () => field("elements").value.split(/[\s,;]+/).filter(Boolean);
let elementsTouched = !!field("elements").value;
const elementsFromFormula = () => {
  if (elementsTouched) return;
  field("elements").value = [...new Set(field("formula").value.match(/[A-Z][a-z]?/g) ?? [])].filter((e) => SYMBOLS.has(e)).join(", ");
  elementsChanged();
};

// Odd formulas get a warning, never a block: names like "Zircaloy-4" are real submissions.
const VARIABLES = new Set(["x", "y", "z", "n", "m"]);
const WORDS = new Set(["alpha", "beta", "gamma", "delta", "mol", "wt", "at", "doped", "film", "bulk", "amorphous"]);
const BRACKETS = { ")": "(", "]": "[", "}": "{" };

/** "CePrOx" -> ["Ce", "Pr", "O", "x"]; with ignoreCase, "fe" -> ["Fe"]. Null if the word is not symbols. */
function splitSymbols(word, ignoreCase) {
  if (!word) return [];
  for (const n of [2, 1]) {
    const head = word.slice(0, n);
    if (head.length < n) continue;
    const sym = ignoreCase ? head[0].toUpperCase() + head.slice(1).toLowerCase() : head;
    if (SYMBOLS.has(sym) || (n === 1 && !ignoreCase && VARIABLES.has(head))) {
      const rest = splitSymbols(word.slice(n), ignoreCase);
      if (rest) return [sym, ...rest];
    }
  }
  return null;
}

/** Warnings about a formula: [message, suggested formula?][]. */
function lintFormula(formula, listed) {
  const notes = [];
  const unknown = [];
  let fixable = false;
  const found = new Set();
  const fixed = formula.replace(/[A-Za-z]+/g, (word) => {
    if (WORDS.has(word.toLowerCase())) return word;
    const exact = splitSymbols(word, false);
    if (exact) {
      exact.filter((x) => SYMBOLS.has(x)).forEach((x) => found.add(x));
      return word;
    }
    const loose = splitSymbols(word, true);
    if (loose) {
      fixable = true;
      return loose.join("");
    }
    unknown.push(word);
    return word;
  });
  if (fixable) notes.push([`Element symbols start with a capital letter. Did you mean ${fixed}?`, fixed]);
  if (unknown.length) notes.push([`Not element symbols: ${[...new Set(unknown)].join(", ")}.`]);
  const stray = [...new Set(formula.match(/[^\p{L}\p{N}\s()[\]{}.,+\-–−·*/%_^:=~']/gu) ?? [])];
  if (stray.length) notes.push([`Unexpected characters: ${stray.join(" ")}`]);
  const stack = [];
  let balanced = true;
  for (const ch of formula) {
    if ("([{".includes(ch)) stack.push(ch);
    else if (BRACKETS[ch] && stack.pop() !== BRACKETS[ch]) balanced = false;
  }
  if (!balanced || stack.length) notes.push(["The brackets do not match."]);
  if (listed) {
    const missing = listed.filter((e) => SYMBOLS.has(e) && !found.has(e));
    const extra = [...found].filter((e) => !listed.includes(e));
    if (missing.length) notes.push([`Listed in Elements but not in the formula: ${missing.join(", ")}.`]);
    if (extra.length) notes.push([`In the formula but not in Elements: ${extra.join(", ")}.`]);
  }
  return notes;
}

const formulaWarning = $("#formula-warning");
function checkFormula() {
  const formula = field("formula").value.trim();
  const listed = elementsTouched ? field("elements").value.split(/[\s,;]+/).filter(Boolean) : null;
  const notes = formula ? lintFormula(formula, listed) : [];
  formulaWarning.replaceChildren(
    ...notes.map(([message, suggestion]) => {
      const line = el("span", {}, message);
      if (suggestion) {
        const use = el("button", { type: "button", className: "link-button", textContent: `Use ${suggestion}` });
        use.addEventListener("click", () => {
          field("formula").value = suggestion;
          field("formula").dispatchEvent(new Event("input", { bubbles: true }));
          field("formula").focus();
        });
        line.append(" ", use);
      }
      return line;
    }),
  );
  if (notes.length) formulaWarning.append(el("span", { className: "hint" }, "You can still submit it as it is."));
  formulaWarning.hidden = !notes.length;
}
field("formula").addEventListener("input", () => {
  elementsFromFormula();
  checkFormula();
});
checkFormula();

// Elements as chips, as on the browse page; the hidden text field stays the submitted value.
const NAMES = JSON.parse(field("elements").dataset.names);
const elementItems = [...SYMBOLS].map((value) => ({ value, name: NAMES[value] ?? value, html: `<b>${value}</b> ${esc(NAMES[value] ?? "")}` }));
const elementsPicker = chipPicker({
  id: "f-elements",
  after: field("elements"),
  label: $('label[for="f-elements"]'),
  placeholder: "Type symbols or names, for example Fe O",
  describedby: "h-elements",
  chipsLabel: "Elements",
  listLabel: "Elements",
  none: "No matching elements",
  items: elementItems,
  limit: 8,
  rank: rankElement,
  exact: exactElement(elementItems),
  onChange: (picked) => {
    field("elements").value = picked.map((x) => x.value).join(", ");
    elementsTouched = true;
    elementsChanged();
  },
});
field("elements").hidden = true;
elementsPicker.set(elementList());

function elementsChanged() {
  elementsPicker.set(elementList());
  checkFormula();
  syncAutoEdges();
}

// Beam energy "Other" box only matters when "Other" is chosen.
const beamOther = $(".beam-other", form);
function syncBeam() {
  const v = form.querySelector('input[name="beam_energy_choice"]:checked')?.value;
  beamOther.hidden = v !== "other" && !field("beam_energy").value;
}
form.addEventListener("change", (e) => e.target.name === "beam_energy_choice" && syncBeam());
syncBeam();

// DOI lookup on CrossRef (it allows browser requests).
$("#doi-lookup").addEventListener("click", async () => {
  const status = $("#doi-status");
  const doi = field("ref_doi").value.trim().replace(/^(https?:\/\/(dx\.)?doi\.org\/|doi:)/i, "");
  if (!doi) return (status.textContent = "Enter a DOI first.");
  status.textContent = "Looking up…";
  try {
    const res = await fetch(`https://api.crossref.org/works/${encodeURIComponent(doi)}`);
    if (!res.ok) throw new Error(res.status === 404 ? "CrossRef does not know this DOI." : `CrossRef answered ${res.status}.`);
    const w = (await res.json()).message;
    const set = (name, value) => value && (field(name).value = value);
    set("ref_title", (w.title?.[0] ?? "").replace(/<[^>]+>/g, ""));
    set("ref_authors", (w.author ?? []).map((a) => [a.given, a.family].filter(Boolean).join(" ") || a.name).join(", "));
    set("ref_journal", w["container-title"]?.[0]);
    set("ref_volume", w.volume);
    set("ref_issue", w.issue);
    set("ref_page", w.page);
    set("ref_year", String((w.issued ?? w.published)?.["date-parts"]?.[0]?.[0] ?? ""));
    field("ref_doi").value = doi;
    status.textContent = "Filled from CrossRef. Please check.";
  } catch (e) {
    status.textContent = `${e.message} You can type the reference in.`;
  }
});

// Instrument profiles: the name, and the calibrated angles as one-click choices.
const instrument = field("instrument");
if (instrument) {
  const helper = el("div", { className: "hint" });
  instrument.closest(".field").append(helper);
  instrument.addEventListener("change", () => {
    helper.replaceChildren();
    const opt = instrument.selectedOptions[0];
    if (!opt?.value) return;
    fillIfEmpty("microscope", opt.dataset.name);
    const calibrations = JSON.parse(opt.dataset.calibrations || "[]").filter((k) => k.value != null);
    if (!calibrations.length) return;
    helper.append("Calibrated angles: ");
    for (const k of calibrations) {
      const settings = Object.entries(k.settings ?? {}).map(([key, val]) => `${key} ${val}`).join(", ");
      const b = el("button", { type: "button", className: "chip", textContent: `${k.kind} ${k.value} mrad${settings ? ` (${settings})` : ""}` });
      b.addEventListener("click", () => {
        field(k.kind).value = k.value;
        field(`${k.kind}_unknown`).checked = false;
        if (k.uncertainty) field(`${k.kind}_uncertainty`).value = k.uncertainty;
        setProvenance(k.kind, "profile");
      });
      helper.append(b, " ");
    }
  });
}

// Microscope, beamline and the like: suggest values already published, so one instrument keeps one name. The first
// `keys` fields of a group narrow the rest: spectrometers seen with the microscope typed above come first, and so on.
// The fields stay free text.
for (const group of $$("[data-suggest]")) {
  const { prefix, columns, keys, rows } = JSON.parse(group.dataset.suggest);
  const inputs = columns.map((c) => field(prefix + c));
  inputs.forEach((input, col) => {
    const name = input.name;
    const list = el("ul", { className: "picker-list", id: `${name}-list`, hidden: true });
    const box = el("div", { className: "picker" });
    input.replaceWith(box);
    box.append(input, list);
    list.setAttribute("role", "listbox");
    list.setAttribute("aria-label", "Names already in use");
    for (const [k, v] of Object.entries({ role: "combobox", autocomplete: "off", "aria-autocomplete": "list", "aria-expanded": "false", "aria-controls": list.id })) {
      input.setAttribute(k, v);
    }
    let matches = [];
    let active = -1;

    // The typed key fields before this one; a blank one doesn't narrow.
    const scope = () => inputs.slice(0, Math.min(col, keys)).map((x) => x.value.trim().toLowerCase());
    const names = () => {
      const s = scope();
      const scoped = s.some(Boolean);
      const by = new Map();
      for (const row of rows) {
        const v = row[col];
        if (!v) continue;
        const n = row.at(-1);
        const x = by.get(v) ?? by.set(v, { v, n: 0, here: 0 }).get(v);
        x.n += n;
        if (scoped && s.every((k, j) => !k || row[j]?.toLowerCase() === k)) x.here += n;
      }
      return [...by.values()].sort((a, b) => b.here - a.here || b.n - a.n);
    };
    const close = () => {
      list.hidden = true;
      input.setAttribute("aria-expanded", "false");
      input.removeAttribute("aria-activedescendant");
      active = -1;
    };
    const setActive = (i) => {
      active = i;
      [...list.children].forEach((li, j) => li.setAttribute("aria-selected", String(j === i)));
      input.setAttribute("aria-activedescendant", `${name}-opt-${i}`);
      list.children[i].scrollIntoView({ block: "nearest" });
    };
    const pick = (x) => {
      input.value = x.v;
      input.dispatchEvent(new Event("input", { bubbles: true }));
      close();
    };
    const open = () => {
      const q = input.value.trim().toLowerCase();
      matches = names().filter((x) => x.v.toLowerCase().includes(q) && x.v.toLowerCase() !== q);
      if (!matches.length) return close();
      const key = columns[scope().findLastIndex(Boolean)];
      list.replaceChildren(
        ...matches.map((x, i) => {
          const li = el("li", { id: `${name}-opt-${i}` }, el("span", { textContent: x.v }), el("span", { className: "n", textContent: x.here ? `${x.here} with this ${key}` : x.n }));
          li.setAttribute("role", "option");
          li.addEventListener("mousedown", (e) => e.preventDefault());
          li.addEventListener("click", () => pick(x));
          return li;
        }),
      );
      list.hidden = false;
      input.setAttribute("aria-expanded", "true");
      input.removeAttribute("aria-activedescendant");
      active = -1;
    };

    input.addEventListener("focus", open);
    input.addEventListener("input", open);
    input.addEventListener("blur", close);
    // A known name typed in other capitals takes the shared spelling.
    input.addEventListener("change", () => {
      const x = names().find((x) => x.v.toLowerCase() === input.value.trim().toLowerCase());
      if (x) input.value = x.v;
    });
    input.addEventListener("keydown", (e) => {
      const shown = !list.hidden;
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        if (!shown) return open();
        const step = e.key === "ArrowDown" ? 1 : -1;
        setActive(active < 0 ? (step > 0 ? 0 : matches.length - 1) : (active + step + matches.length) % matches.length);
      } else if (e.key === "Enter" && shown && active >= 0) {
        // Enter only picks a highlighted name, so a new name typed in full is never swapped for a suggestion.
        e.preventDefault();
        pick(matches[active]);
      } else if (e.key === "Escape" && shown) {
        e.preventDefault();
        close();
      }
    });
  });
}

// ---- Steps ------------------------------------------------------------------------------------

const sections = $$("section.step", form);
const navItems = new Map($$(".steps li").map((li) => [li.dataset.step, li]));
const technique = () => form.querySelector('input[name="technique"]:checked')?.value;
const isXas = () => field("type").value === "xrayabs";
const visible = () => sections.filter((s) => s.dataset.step === "technique" || (technique() && (s.dataset.step !== "xas" || isXas())));
let current = null;
const touched = new Set();
form.addEventListener("input", (e) => {
  const step = e.target.closest?.("section.step")?.dataset.step;
  if (step) touched.add(step);
});

field("agreement")?.addEventListener("change", syncSubmit);

function syncXas() {
  $("#step-xas").hidden = !isXas();
  navItems.get("xas").hidden = !isXas();
  for (const set of $$(".eels-only", form)) set.disabled = isXas();
  const type = field("type");
  type.closest(".field").hidden = technique() === "xas";
  for (const option of type.options) if (option.value === "xrayabs") option.hidden = option.disabled = technique() === "eels";
  for (const f of files) paintCard(f);
}
field("type").addEventListener("change", syncXas);
for (const radio of $$('input[name="technique"]', form)) {
  radio.addEventListener("change", () => {
    const type = field("type");
    if (radio.value === "xas") type.value = "xrayabs";
    else if (type.value === "xrayabs") type.value = "";
    type.dispatchEvent(new Event("change"));
    paintNav();
    // The technique decides how plain text is read.
    for (const f of files) if (["done", "failed"].includes(f.state) && /\.(txt|csv)$/i.test(f.file.name)) read(f);
  });
}

function paintNav() {
  const order = visible().map((s) => s.dataset.step);
  const at = order.indexOf(current);
  for (const [id, li] of navItems) {
    const i = order.indexOf(id);
    li.dataset.state = id === current ? "current" : i >= 0 && i < at ? "done" : touched.has(id) ? "reached" : "upcoming";
    const link = $("a", li);
    if (id === current) link.setAttribute("aria-current", "step");
    else link.removeAttribute("aria-current");
    const section = $(`#step-${id}`);
    const passed = id !== current && ((i >= 0 && i < at) || touched.has(id));
    li.toggleAttribute("data-error", !!$(".has-error", section) || (passed && !validStep(section, { report: false })));
  }
  syncSubmit();
}

function syncSubmit() {
  const steps = visible().some((s) => s.dataset.step !== "review" && !validStep(s, { report: false }));
  const agreement = field("agreement")?.checked === false;
  const hint = $("#submit-blocked");
  $("#submit-button").disabled = steps || agreement;
  hint.hidden = !(steps || agreement);
  hint.textContent = steps && agreement ? "Complete the steps marked in red and tick the licence agreement."
    : steps ? "Complete the steps marked in red first." : "Tick the licence agreement to submit.";
}

function go(id, { focus = true } = {}) {
  current = id;
  for (const s of sections) s.classList.toggle("current", s.dataset.step === id);
  paintNav();
  placePanel();
  if (id === "review") review();
  if (focus) {
    const h = $(`#step-${id} h2`);
    h.tabIndex = -1;
    h.focus({ preventScroll: true });
    $(".wizard").scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }
}

/** The browser's own checks plus the rules it cannot express; the server checks everything again. */
function validStep(section, { report = true } = {}) {
  const step = section.dataset.step;
  if (step === "files") return filesReady();
  const controls = $$("input, select, textarea", section);
  for (const control of controls) control.setCustomValidity("");
  if (step === "acquisition" && !isXas()) {
    if (!form.querySelector('input[name="beam_energy_choice"]:checked')) {
      form.querySelector('input[name="beam_energy_choice"]').setCustomValidity("Choose the beam energy, or Unknown.");
    }
    for (const name of ["convergence", "collection"]) {
      if (!field(name).value && !field(`${name}_unknown`).checked) field(name).setCustomValidity("Enter the angle, or tick Unknown.");
    }
  }
  for (const control of controls) {
    if (!control.checkValidity()) {
      if (report) control.reportValidity();
      return false;
    }
  }
  return true;
}

function move(delta) {
  const order = visible();
  const i = order.findIndex((s) => s.dataset.step === current);
  if (delta > 0 && !validStep(order[i])) return;
  const next = order[i + delta];
  if (next) go(next.dataset.step);
}

form.addEventListener("click", (e) => {
  if (e.target.closest("[data-next]")) move(1);
  else if (e.target.closest("[data-back]")) move(-1);
  else if (e.target.closest("[data-goto]")) {
    const { goto, field: name } = e.target.closest("[data-goto]").dataset;
    go(goto, { focus: !name });
    if (name) {
      const box = field(name).closest(".field");
      box.scrollIntoView({ block: "center" });
      ($("input:not([hidden]):not([type=hidden])", box) ?? field(name)).focus({ preventScroll: true });
      box.classList.remove("flash");
      void box.offsetWidth;
      box.classList.add("flash");
    }
  }
});

$(".steps").addEventListener("click", (e) => {
  const li = e.target.closest("li");
  if (!li) return;
  e.preventDefault();
  go(li.dataset.step);
});

// ---- Files ------------------------------------------------------------------------------------

// The spectrum is raw data or background subtracted. Sent both, the background-subtracted file is the spectrum
// (people expect to see it plotted) and the raw data is kept with it as another version.
const ROLES = { raw: "Raw data", bgsub: "Background subtracted" };
const INPUTS = { lowloss: "lowloss_file", companion: "companion_file" };
// Versions in their own units (oscillator strength, optical density per nm), by role.
const UNITS = {};
// Processed versions (oscillator strength, smoothed…): the server renders one input each, only for new submissions.
for (const input of $$(".variant-files input[type=file]:not([data-other])", form)) {
  if (input.name === "variant_raw_file") continue;
  const role = input.name.replace(/_file$/, "");
  ROLES[role] = `Processed: ${$(`label[for="${input.id}"]`, form).textContent.toLowerCase()}`;
  INPUTS[role] = input.name;
  if (input.dataset.units) UNITS[role] = input.dataset.units;
}
// Related spectra that are not versions of this one (beam damage, another area…): several allowed, each with a comment.
const OTHER_SLOTS = $$(".variant-files input[data-other]", form).map((input) => input.name.replace(/_file$/, ""));
if (OTHER_SLOTS.length) ROLES.other = "Other (with a comment)";
Object.assign(ROLES, { lowloss: "Companion low-loss (for thickness and deconvolution)", companion: "Companion file (beam settings)" });
// X-ray absorption measured against I0 usually arrives as optical density, its least processed form.
const roleLabel = (role) => (role === "raw" && technique() === "xas" ? "Raw data or optical density" : ROLES[role]);
const others = () => files.filter((f) => f.role === "other");
const isVariant = (role) => role?.startsWith("variant_");
// An edit replaces the one spectrum file, so there raw and background subtracted take the same place.
const slot = (role) => (editing && (role === "raw" || role === "bgsub") ? "main" : role);
// With no raw or background-subtracted file, a version in its own units is the spectrum. A smoothed one alone is not:
// nothing would then say it was smoothed.
const mainFile = () => files.find((f) => f.role === "bgsub") ?? files.find((f) => f.role === "raw") ?? files.find((f) => UNITS[f.role]);
const files = [];
const list = $("#file-list");
const nextButton = $("#step-files [data-next]");
const ext = (f) => f.name.split(".").pop().toLowerCase();
const size = (n) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);

/** Why the files step cannot go on, naming the file in the way; null when nothing is wrong. */
function filesProblem() {
  const unplaced = files.find((f) => !f.role && f.state !== "reading");
  if (unplaced) {
    return unplaced.rejected
      ? `"${unplaced.file.name}" cannot be submitted. Remove it to continue.`
      : `"${unplaced.file.name}" is not part of the submission yet. Choose what it is, or remove it.`;
  }
  const uncommented = others().find((f) => !f.note?.trim());
  if (uncommented) return `Write a comment for "${uncommented.file.name}".`;
  if (!editing && !mainFile() && !files.some((f) => f.state === "reading")) {
    if (!files.length) return "Add your spectrum file.";
    const choose = `Choose which file is the spectrum: ${roleLabel("raw").toLowerCase()}, background subtracted${Object.keys(UNITS).length ? ", or processed in oscillator strength or optical density per nm" : ""}.`;
    return others().length ? `"Other" is for a related spectrum sent with this one, not for the spectrum itself. ${choose}` : choose;
  }
  return null;
}

const filesReady = () => !files.some((f) => f.state === "reading") && !filesProblem();

function syncInputs() {
  const main = mainFile();
  const raw = files.find((f) => f.role === "raw");
  const chosen = { file: main, variant_raw_file: raw === main ? null : raw };
  for (const [role, name] of Object.entries(INPUTS)) chosen[name] = files.find((f) => f.role === role && f !== main);
  OTHER_SLOTS.forEach((code, i) => {
    const f = others()[i];
    chosen[`${code}_file`] = f;
    field(`${code}_note`).value = f?.note?.trim() ?? "";
  });
  for (const [name, entry] of Object.entries(chosen)) {
    if (!field(name)) continue;
    const dt = new DataTransfer();
    if (entry) dt.items.add(entry.file);
    field(name).files = dt.files;
  }
  if (main) field("background_subtracted").value = { bgsub: "1", raw: "0" }[main.role] ?? "";
  syncUnits(main);
  nextButton.disabled = !filesReady();
  nextButton.textContent = files.some((f) => f.state === "reading") ? "Checking files…" : "Continue";
  const hint = $("#files-blocked");
  hint.textContent = filesProblem() ?? "";
  hint.hidden = !hint.textContent;
  syncSubmit();
}

// A processed spectrum's role sets its units. When it stops being the spectrum, units it set go back to the file's own.
let roleUnits = null;
function syncUnits(main) {
  const select = field("intensity_units");
  const units = UNITS[main?.role] ?? null;
  if (units && select.value !== units) {
    select.value = units;
    markFilled("intensity_units");
  } else if (!units && roleUnits && select.value === roleUnits) {
    select.value = main?.result?.intensity_units ?? "counts";
  }
  roleUnits = units;
}

const looksLowLoss = (r) => r?.points !== undefined && r.energy_min < 10 && r.energy_max <= 200;
// A file that states units of a processed version is that version. Otherwise: raw counts are never negative, and
// the noise on a background-subtracted pre-edge dips below zero.
const guessMain = (f) =>
  Object.keys(UNITS).find((role) => UNITS[role] === f.result?.intensity_units) ??
  (f.result?.findings?.some((x) => x.code === "negative_counts") ? "bgsub" : "raw");

/**
 * Roles the submitter has not chosen: the first spectrum (raw, background subtracted or a version in its own units), then a low-loss, then a companion.
 * Other spectra get no role, so the form asks what they are rather than guess that they are versions of the first.
 */
function assignRoles() {
  const taken = new Set(files.filter((f) => f.chosen).map((f) => slot(f.role)));
  const free = files.filter((f) => !f.chosen && !f.rejected);
  for (const f of free) f.role = null;
  const isSpectrum = (f) => f.result?.points !== undefined || (f.state === "failed" && SPECTRUM_EXT.includes(ext(f.file)));
  const take = (role, f) => {
    if (!f || f.role || taken.has(slot(role))) return;
    f.role = role;
    taken.add(slot(role));
  };
  const spectra = free.filter(isSpectrum);
  const main = spectra.find((f) => !looksLowLoss(f.result)) ?? spectra[0];
  if (main && !mainFile()) take(guessMain(main), main);
  take("lowloss", spectra.find((f) => !f.role && looksLowLoss(f.result)));
  take("companion", free.find((f) => !f.role && !isSpectrum(f) && f.state !== "reading" && COMPANION_EXT.includes(ext(f.file))));
}

function render() {
  assignRoles();
  for (const f of files) paintCard(f);
  syncInputs();
  updatePanel();
  placeDropzone();
}

function paintCard(f) {
  if (f.current) return;
  f.card ??= buildCard(f);
  f.card.dataset.state = f.rejected ? "failed" : f.state;
  f.card.dataset.role = f.role ?? "";
  f.card.toggleAttribute("data-main", f === mainFile());
  const select = $("select", f.card);
  select.value = f.role ?? "";
  const othersFull = others().length >= OTHER_SLOTS.length;
  for (const o of select.options) {
    if (!o.value) continue;
    const taken = o.value === "other" ? othersFull && f.role !== "other" : files.some((g) => g !== f && slot(g.role) === slot(o.value));
    o.disabled = !o.allowed || taken;
    o.textContent = taken ? `${roleLabel(o.value)} (already added)` : roleLabel(o.value);
  }
  select.disabled = !!f.rejected || f.state === "reading";
  $(".file-status", f.card).textContent = f.status;
  const unplaced = !f.role && f.state !== "reading";
  $(".unplaced-note", f.card).hidden = !unplaced;
  $(".unplaced-note strong", f.card).textContent = f.rejected ? "This file cannot be submitted. " : "What is this file? ";
  $(".unplaced-note span", f.card).textContent = f.rejected
    ? "Remove it to continue."
    : "A submission holds one spectrum. If this file is a version of it, choose which above. If it is a different spectrum, remove this file and submit it on its own afterwards.";
  const other = f.role === "other";
  $(".other-note", f.card).hidden = !other;
  const clash = f === mainFile() ? techniqueClash(f) : null;
  f.card.toggleAttribute("data-warn", unplaced || !!clash);
  const note = $(".technique-note", f.card);
  note.hidden = !clash;
  note.textContent = clash ?? "";
}

// Only XAS headers and electron-microscope files say which technique they are; plain columns could be either.
function techniqueClash(f) {
  const r = f.result;
  if (r?.points === undefined) return null;
  const xasFile = guessType(f) === "xrayabs";
  const eelsFile = !xasFile && (["dm3", "dm4", "emd"].includes(ext(f.file)) || r.meta?.beam_energy_kv > 0);
  if (technique() === "eels" && xasFile) return "This file looks like X-ray absorption, but you chose EELS.";
  if (technique() === "xas" && eelsFile) return "This file looks like EELS, but you chose X-ray absorption.";
  return null;
}

let cards = 0;
function buildCard(f) {
  const id = `file-role-${++cards}`;
  const select = el("select", { id }, el("option", { value: "", textContent: "Choose…" }));
  for (const [value, label] of Object.entries(ROLES)) {
    const allowed = value === "companion" ? COMPANION_EXT.includes(ext(f.file)) : SPECTRUM_EXT.includes(ext(f.file));
    select.append(el("option", { value, textContent: label, allowed }));
  }
  select.addEventListener("change", () => {
    // Roles on screen stay put; otherwise the automatic guess would reshuffle the other cards.
    for (const g of files) g.chosen ||= g.state !== "reading";
    f.role = select.value || null;
    render();
    applyResult(f);
  });
  const noteInput = el("input", { type: "text", id: `${id}-note`, maxLength: 500, value: f.note ?? "" });
  noteInput.addEventListener("input", () => {
    f.note = noteInput.value;
    syncInputs();
  });
  const remove = el("button", { type: "button", className: "icon-button file-remove" });
  remove.setAttribute("aria-label", `Remove ${f.file.name}`);
  remove.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>Remove';
  remove.addEventListener("click", () => {
    files.splice(files.indexOf(f), 1);
    f.card.remove();
    f.plot?.destroy();
    render();
  });
  const card = el(
    "li",
    { className: "file-card" },
    el("div", { className: "file-head" },
      el("span", { className: "file-name", textContent: f.file.name }),
      el("span", { className: "file-size", textContent: size(f.file.size) }),
      remove),
    el("div", { className: "file-role" }, el("label", { htmlFor: id, textContent: "This file is" }), select),
    el("p", { className: "hint unplaced-note", hidden: true }, el("strong"), el("span")),
    el(
      "div",
      { className: "field other-note", hidden: true },
      el("label", { htmlFor: `${id}-note`, textContent: "Comment (required)" }),
      noteInput,
      el("p", { className: "hint", textContent: "What this spectrum shows, for example \"same area after 60 s of beam exposure\"." }),
    ),
    el("p", { className: "hint technique-note", hidden: true }),
    el("div", { className: "file-plot" }),
    el(
      "section",
      { className: "card-section" },
      el("h3", { className: "card-label", textContent: "File checks" }),
      el("p", { className: "file-status" }),
      el("ul", { className: "findings" }),
    ),
  );
  list.append(card);
  return card;
}

async function addFiles(fileList) {
  for (const file of fileList) {
    const f = { file, state: "reading", status: "Waiting to be read…", role: null, chosen: false };
    const e = ext(file);
    if (![...SPECTRUM_EXT, ...COMPANION_EXT].includes(e)) {
      Object.assign(f, { rejected: true, state: "failed", status: `.${e} files are not accepted.` });
    } else if (file.size > MAX_BYTES) {
      Object.assign(f, { rejected: true, state: "failed", status: `This file is larger than ${MAX_BYTES / 1024 / 1024} MB.` });
    }
    files.push(f);
  }
  render();
  for (const f of files.filter((x) => x.state === "reading" && !x.busy)) {
    f.busy = true;
    await read(f);
    f.busy = false;
    render();
    applyResult(f);
  }
}

const dropzone = $("#dropzone");
const picker = $("#f-drop");
dropzone.hidden = false;
const dropText = [$("strong", dropzone).textContent, $(".hint", dropzone).textContent];

/** Once a file is in, the drop zone moves below the cards and asks only for files that belong with it. */
function placeDropzone() {
  const more = !editing && files.length > 0;
  if (more === (dropzone.previousElementSibling === list)) return;
  if (more) list.after(dropzone);
  else list.before(dropzone);
  $("strong", dropzone).textContent = more ? "Add a companion, processed or related file" : dropText[0];
  $(".hint", dropzone).textContent = more
    ? `A companion low-loss, a companion file from the same session, a processed version, or a related spectrum such as the same area after beam damage. A different spectrum needs its own submission. Up to ${MAX_BYTES / 1024 / 1024} MB each.`
    : dropText[1];
}
$("#browse").addEventListener("click", () => picker.click());
picker.addEventListener("change", () => {
  addFiles([...picker.files]);
  picker.value = "";
});
const stepFiles = $("#step-files");
stepFiles.addEventListener("dragover", (e) => {
  e.preventDefault();
  dropzone.classList.add("over");
});
stepFiles.addEventListener("dragleave", (e) => {
  if (!stepFiles.contains(e.relatedTarget)) dropzone.classList.remove("over");
});
stepFiles.addEventListener("drop", (e) => {
  e.preventDefault();
  dropzone.classList.remove("over");
  addFiles([...e.dataTransfer.files]);
});

// ---- Browser checks with Pyodide --------------------------------------------------------------

const READ_PY = `
import json, numpy as np
from eelsdb import checks
from eelsdb.io import read_any

def clean(v):
    try:
        v = float(v)
        return v if np.isfinite(v) else None
    except (TypeError, ValueError):
        return None

def run(path, kind, formula, elements, edges, thickness, table_json, as_xas):
    elements, edges = list(elements.to_py()), list(edges.to_py())
    sp = read_any(path, as_xas)
    keys = ("beam_energy_kv", "convergence_mrad", "collection_mrad", "exposure_s", "frames")
    xas = sp.header.get("xas") or {}
    title = str(sp.header.get("TITLE") or xas.get("sample") or "").strip()
    out = {"meta": {k: clean(sp.header.get(k)) for k in keys}, "xas": xas, "title": title,
           "phase": sp.header.get("phase"), "reference": sp.header.get("reference"),
           **{k: sp.header.get(k) for k in ("formula", "edges", "source_purity", "description", "acquisition_mode", "ref", "intensity_units")}}
    if sp.energy is None:
        return json.dumps(out)
    energy, intensity = sp.energy, sp.intensity
    DATA[path] = (energy, intensity)
    findings = checks.run_all(energy, intensity, spectrum_type=kind or None, formula=formula or None,
                              elements=elements, edges=edges, edge_table=json.loads(table_json), thickness=thickness,
                              header_axis=sp.header_axis, navigation_shape=sp.navigation_shape, header=sp.header)
    step = max(1, energy.size // 2000)
    out.update({
        "points": int(energy.size),
        "energy_min": float(energy.min()), "energy_max": float(energy.max()),
        "dispersion": float((energy[-1] - energy[0]) / (energy.size - 1)) if energy.size > 1 and checks.is_uniform(energy) else None,
        "findings": [f.as_dict() for f in findings],
        "x": energy[::step].tolist(), "y": np.nan_to_num(intensity[::step]).tolist(),
    })
    return json.dumps(out)

DATA = {}
TABLE = json.loads(TABLE_JSON)
XAS_TABLE = json.loads(XAS_TABLE_JSON)

def suggest(path, kind):
    if not hasattr(checks, "detect_edges") or path not in DATA:
        return "[]"
    energy, intensity = DATA[path]
    return json.dumps(checks.detect_edges(energy, intensity, TABLE, spectrum_type=kind or None), default=float)

def near(energy, xas=False):
    if not hasattr(checks, "edges_near"):
        return "[]"
    return json.dumps(checks.edges_near(float(energy), XAS_TABLE if xas else TABLE), default=float)
`;

let pyodidePromise;
function pyodideReady() {
  pyodidePromise ??= (async () => {
    const py = await loadReader();
    await edgeTableReady;
    py.globals.set("TABLE_JSON", JSON.stringify(tables.eels));
    py.globals.set("XAS_TABLE_JSON", JSON.stringify(tables.xas));
    await py.runPythonAsync(READ_PY);
    return py;
  })();
  return pyodidePromise;
}

const withTimeout = (p) => Promise.race([p, new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), TIMEOUT_MS))]);

// Start loading early, in idle time, so checks are ready by the time a file arrives.
(window.requestIdleCallback ?? setTimeout)(() => pyodideReady().catch(() => {}));

async function runChecks(f, kind) {
  const py = await withTimeout(pyodideReady());
  const path = `/tmp/${files.indexOf(f)}-${f.file.name.replace(/[^\w.\-]+/g, "_")}`;
  f.path = path;
  py.FS.writeFile(path, new Uint8Array(await f.file.arrayBuffer()));
  const edges = field("edges").value.split(EDGE_SEPARATOR).map((s) => normaliseEdge(s.trim())).filter(Boolean);
  const elements = elementList();
  const thickness = parseFloat(field("thickness_t_lambda").value) || null;
  const run = py.globals.get("run");
  try {
    return JSON.parse(run(path, kind, field("formula").value, elements, edges, thickness, py.globals.get(kind === "xrayabs" ? "XAS_TABLE_JSON" : "TABLE_JSON"), technique() === "xas" || kind === "xrayabs"));
  } finally {
    run.destroy();
  }
}

async function read(f) {
  f.status = pyodidePromise ? "Reading in your browser…" : "Getting the file reader ready…";
  paintCard(f);
  try {
    f.result = await runChecks(f, "");
    f.state = "done";
    f.status =
      f.result.points === undefined
        ? "Read. No energy-loss axis in it, so it can be a companion file."
        : `Read ${f.result.points} points from ${f.result.energy_min.toFixed(1)} to ${f.result.energy_max.toFixed(1)} eV.`;
    showFindings($(".findings", f.card), f.result.findings);
    if (f.result.x) f.plot = drawPlot($(".file-plot", f.card), f.result.x, f.result.y, f.plot);
  } catch (e) {
    f.state = "failed";
    f.status =
      e.message === "timeout"
        ? "Checking in the browser is taking too long. You can still continue: the moderators check every file."
        : `Your browser could not read this file (${String(e.message).split("\n").filter(Boolean).pop()}). You can still continue: the moderators check every file.`;
    f.error = String(e.message).slice(0, 500);
  }
}

function guessType(f) {
  const r = f.result;
  if (ext(f.file) === "xdi" || Object.keys(r.xas ?? {}).length) return "xrayabs";
  if (r.energy_max <= 20) return "zeroloss";
  return looksLowLoss(r) ? "lowloss" : "coreloss";
}

/** Pre-fill the form from what a file says, without overwriting anything typed. */
function applyResult(f) {
  const r = f.result;
  if (!r || !f.role || f.current || ((isVariant(f.role) || f.role === "raw") && f !== mainFile())) return;
  const source = f.role === "companion" ? "companion" : "file";
  prefill("beam_energy", r.meta.beam_energy_kv, source);
  prefill("convergence", r.meta.convergence_mrad, source);
  prefill("collection", r.meta.collection_mrad, source);
  if (f !== mainFile()) return;
  // The submitter chose the technique; a file that looks like the other one gets a note on its card instead.
  if (r.points !== undefined && !field("type").value && guessType(f) !== "xrayabs") {
    field("type").value = guessType(f);
    markFilled("type");
    syncXas();
  }
  fillIfEmpty("title", r.title);
  if (["liquid", "gas"].includes(r.phase) && field("phase").value === "solid") {
    field("phase").value = r.phase;
    markFilled("phase");
  }
  fillIfEmpty("ref_freetext", r.reference);
  for (const k of ["source_purity", "description", "acquisition_mode"]) fillIfEmpty(k, r[k]);
  for (const [k, v] of Object.entries(r.ref ?? {})) fillIfEmpty(`ref_${k}`, v);
  const x = r.xas ?? {};
  for (const k of ["facility", "beamline", "source_type", "monochromator"]) fillIfEmpty(`xas_${k}`, x[k]);
  if (fillIfEmpty("formula", r.formula ?? x.formula)) elementsFromFormula();
  const edges = r.edges ?? (x.element && x.edge ? [`${x.element}_${x.edge}`] : []);
  if (edges.length && fillIfEmpty("edges", edges.join("; "))) writeEdges(fieldEntries());
  const units = r.intensity_units ?? (x.intensity_column?.startsWith("mu") ? "mu" : null);
  if (units && field("intensity_units").value === "counts") {
    field("intensity_units").value = units;
    markFilled("intensity_units");
  }
  fillIfEmpty("integration_time_s", r.meta.exposure_s);
  fillIfEmpty("readouts", r.meta.frames);
  if (r.dispersion) fillIfEmpty("dispersion_ev", +r.dispersion.toFixed(5));
  storeChecks(f);
}

function storeChecks(f) {
  field("browser_checks").value = JSON.stringify(f.result ? { rsciio: RSCIIO, ...f.result, x: undefined, y: undefined } : { error: f.error });
}

function showFindings(ul, findings = []) {
  const order = { error: 0, warning: 1, info: 2 };
  ul.replaceChildren(...[...findings].sort((a, b) => order[a.severity] - order[b.severity]).map((x) => el("li", { className: x.severity, textContent: x.message })));
  if (!findings.length) ul.append(el("li", { className: "ok", textContent: "No problems found." }));
}

const probe = el("span", { hidden: true });
document.body.append(probe);
const css = (n) => {
  probe.style.color = `var(${n})`;
  return getComputedStyle(probe).color;
};

// Wide plots squash the fine structure, so height follows width up to a cap.
const plotHeight = (width) => Math.round(Math.min(460, Math.max(200, width / 2.4)));
const resized = new ResizeObserver((entries) => {
  for (const { target } of entries) target.plot?.setSize({ width: target.clientWidth, height: plotHeight(target.clientWidth) });
});

function drawPlot(node, x, y, old, extra = {}) {
  old?.destroy();
  const axis = { stroke: css("--muted"), grid: { stroke: css("--rule") }, ticks: { stroke: css("--line") } };
  const width = node.clientWidth || 600;
  resized.observe(node);
  return (node.plot = new uPlot(
    {
      width,
      height: plotHeight(width),
      scales: { x: { time: false } },
      axes: [{ ...axis, label: "Energy (eV)" }, { ...axis, size: 56, values: (u, vals) => tickLabels(vals) }],
      series: [{}, { label: "Intensity", stroke: css("--plot"), width: 1.25, points: { show: false } }],
      legend: { show: false },
      cursor: { show: false },
      ...extra,
    },
    [x, y],
    node,
  ));
}

// ---- Spectrum plot and edges ------------------------------------------------------------------
// The edges text field is the source of truth: the chips, the markers and the list are drawn from it. Detected
// edges and the edges of the listed elements are written to it at once; removing one dismisses it. Without
// Pyodide there is no plot.

const panel = $("#spectrum-panel");
const edgeBox = $(".edge-box", panel);
const panelPlot = $(".panel-plot", panel);
const edgeList = $(".edge-list", panel);
const menu = $("#edge-menu");
const edgeStatus = $("#edge-status");
// Keep in step with EDGE in src/submit/form.ts.
const EDGE = /^([A-Z][a-z]?)[_ ]((?:K|L1|L2,3|L2|L3|M1|M2,3|M4,5|M|N2,3|N4,5|N6,7|O2,3|O4,5))$/;
// Keep in step with SHELLS and normaliseEdge in src/submit/form.ts, and SHELLS in python/eelsdb/axis2000.py.
const SHELLS = { "1s": "K", "2s": "L1", "2p": "L2,3", "2p1/2": "L2", "2p3/2": "L3", "3s": "M1", "3p": "M2,3", "3d": "M4,5" };
/** "C 1s", "C1s" and "C_1s" (XAS shell names) become "C_K"; anything else is returned unchanged. */
const normaliseEdge = (raw) => {
  const m = raw.trim().match(/^([A-Z][a-z]?)[_ ]?(\d[spd](?:[13]\/2)?)$/);
  return m && SHELLS[m[2]] ? `${m[1]}_${SHELLS[m[2]]}` : raw;
};
const EDGE_SEPARATOR = /[;\n]+|,\s+/;
const edgeKey = (c) => `${c.element}_${c.edge}`;
const edgeName = (c) => `${c.element} ${c.edge}`;
/** "Fe L2,3" with the subshells as a subscript, as edges are set everywhere else. */
const edgeLabel = (c) => {
  const [, shell, sub] = c.edge.match(/^([A-Z])(.*)$/);
  return el("span", { className: "edge-name" }, `${c.element} ${shell}`, sub && el("sub", { textContent: sub }));
};
const validEdge = (c) => EDGE.test(edgeKey(c)) && SYMBOLS.has(c.element);
const eV = (e) => `${Math.round(e)} eV`;
// auto: edges this page added (detected, or from the elements); dismissed: those the submitter removed.
const shown = { file: null, plot: null, found: [], auto: new Set(), dismissed: new Set() };

// exSpy's table for EELS and XrayDB's for X-ray absorption, grouped into the stored labels: L2 and L3 are one edge, "L2,3".
const tables = { eels: {}, xas: {} };
const labelsBy = { eels: {}, xas: {} };
const mode = () => (isXas() ? "xas" : "eels");
// Keep in step with _edge_label in python/eelsdb/checks.py.
const labelOf = (subshell) => subshell.replace(/^([LMNO])([2-7])$/, (_, shell, n) => `${shell}${n - (n % 2)},${n - (n % 2) + 1}`);
const loadTable = async (url) => (await (await fetch(url)).json()).elements;
// If the XrayDB table fails to load, X-ray absorption falls back to the EELS onsets rather than breaking the form.
const edgeTableReady = loadTable("/eels_binding_energies.json").then(async (eels) => {
  tables.eels = eels;
  tables.xas = await loadTable("/xray_edges.json").catch(() => eels);
  for (const m of ["eels", "xas"])
    for (const [element, subshells] of Object.entries(tables[m])) {
      const labels = {};
      for (const [subshell, info] of Object.entries(subshells)) {
        const energy = info["onset_energy (eV)"];
        if (!Number.isFinite(energy)) continue;
        const c = (labels[labelOf(subshell)] ??= { element, edge: labelOf(subshell), onset: energy, major: false });
        c.onset = Math.min(c.onset, energy);
        c.major ||= info.relevance === "Major";
      }
      labelsBy[m][element] = Object.values(labels).filter(validEdge);
    }
});
const range = () => [shown.file?.result?.energy_min ?? Infinity, shown.file?.result?.energy_max ?? -Infinity];

/** Lowest table onset of the label's subshells: "L2,3" is drawn at L3. */
function onset({ element, edge }) {
  const [, shell, a, b] = edge.match(/^([KLMNO])(\d)?(?:,(\d))?$/) ?? [];
  if (!shell) return null;
  const subshells = shell === "K" ? ["K"] : a ? Array.from({ length: (b ?? a) - a + 1 }, (_, i) => `${shell}${+a + i}`) : [1, 2, 3, 4, 5, 6, 7].map((i) => `${shell}${i}`);
  const energies = [...subshells, edge].map((s) => tables[mode()][element]?.[s]?.["onset_energy (eV)"]).filter(Number.isFinite);
  return energies.length ? Math.min(...energies) : null;
}

const fieldEntries = () => field("edges").value.split(EDGE_SEPARATOR).map((s) => s.trim()).filter(Boolean);
const entryEdge = (s) => {
  const m = normaliseEdge(s).match(EDGE);
  return m ? { element: m[1], edge: m[2] } : null;
};
const fieldEdges = () => fieldEntries().map(entryEdge).filter(Boolean);

function writeEdges(entries) {
  field("edges").value = entries.join("; ");
  field("edges").dispatchEvent(new Event("input", { bubbles: true }));
}
const entryKey = (s) => {
  const c = entryEdge(s);
  return c && edgeKey(c);
};

/** Replace `old` (or append) with `next`, leaving everything else the submitter typed alone. */
function setEdge(old, next) {
  const entries = fieldEntries();
  const at = old ? entries.findIndex((s) => entryKey(s) === edgeKey(old)) : -1;
  const dup = next && entries.some((s) => entryKey(s) === edgeKey(next));
  if (at >= 0) entries.splice(at, 1, ...(next && !dup ? [edgeKey(next)] : []));
  else if (next && !dup) entries.push(edgeKey(next));
  if (old && shown.auto.delete(edgeKey(old))) shown.dismissed.add(edgeKey(old));
  writeEdges(entries);
  edgeStatus.textContent = next ? `${edgeName(next)} added.` : `${edgeName(old)} removed.`;
}

async function pyCall(name, ...args) {
  const py = await withTimeout(pyodideReady());
  const fn = py.globals.get(name);
  try {
    return JSON.parse(fn(...args));
  } finally {
    fn.destroy();
  }
}

// A new spectrum file wins; when editing without one, the panel shows the spectrum's current file.
const panelFile = () => (mainFile()?.result?.x ? mainFile() : files.find((x) => x.current && x.result?.x));

/** On the files step the plot sits in its file's card, so it is clear which file it shows; later, beside the form. */
function placePanel() {
  const card = current === "files" && shown.file?.card;
  if (card) $(".file-plot", card).after(edgeBox);
  else if (edgeBox.parentNode !== panel) panel.append(edgeBox);
  panel.hidden = !shown.file || !!card;
}

let dragged = false;
const zoom = boxZoom(() => tools.update());
const tools = addPlotTools(
  panelPlot,
  [
    { id: "reset", label: "Reset zoom", enabled: () => !!shown.plot && zoom.zoomed(shown.plot), run: () => zoom.reset(shown.plot) },
    copyEnergy,
  ],
  () => shown.plot,
);

function updatePanel() {
  const f = panelFile();
  if (f === shown.file) return placePanel();
  shown.plot?.destroy();
  // Edges added for a file that is no longer the spectrum leave with it.
  if (shown.auto.size) writeEdges(fieldEntries().filter((s) => !shown.auto.has(entryKey(s))));
  Object.assign(shown, { file: f, plot: null, found: [], auto: new Set(), dismissed: new Set() });
  menu.hidePopover?.();
  placePanel();
  if (!f) return;
  $(".panel-name", panel).textContent = f.current ? `${f.file.name} (current file)` : f.file.name;
  zoom.clearY();
  shown.plot = drawPlot(panelPlot, f.result.x, f.result.y, null, {
    scales: { x: { time: false }, y: { range: (u, lo, hi) => zoom.y() ?? uPlot.rangeNum(lo, hi, 0.1, true) } },
    cursor: { points: { show: false } },
    plugins: [tooltip, zoom],
    hooks: {
      draw: [paintEdges],
      // The click that ends a drag must not add an edge. uPlot runs these hooks before boxZoom's, which clears the selection.
      setSelect: [(u) => (dragged = Math.max(u.select.width, u.select.height) >= MIN_DRAG)],
    },
  });
  shown.plot.over.append(el("div", { className: "edge-layer" }));
  shown.plot.over.addEventListener("mousedown", () => (dragged = false), true);
  tools.update();
  shown.plot.over.addEventListener("click", plotClick);
  detectEdges(f);
}

async function detectEdges(f) {
  if (f.current) return paintEdges();
  let found = [];
  try {
    found = await pyCall("suggest", f.path, field("type").value || guessType(f));
  } catch {}
  if (shown.file !== f) return;
  shown.found = found;
  syncAutoEdges();
}

/**
 * The detected edges, each named after a listed element when one is among its candidates, and the major edges of
 * the listed elements in the spectrum's range. Edges the submitter removed stay removed; added edges that are no
 * longer wanted (after a change of type or elements) leave.
 */
function syncAutoEdges() {
  const f = shown.file;
  // The edges of a published spectrum are only changed by hand.
  if (!f || f.current) return;
  const listed = new Set(elementList());
  const [lo, hi] = range();
  const name = (candidates = []) => candidates.find((c) => validEdge(c) && listed.has(c.element)) ?? candidates.find(validEdge);
  const fromElements = [...listed].flatMap((e) => (labelsBy[mode()][e] ?? []).filter((c) => c.major && c.onset >= lo && c.onset <= hi));
  const wanted = new Map();
  for (const c of [...shown.found.map((s) => name(s.candidates)).filter(Boolean), ...fromElements]) {
    if (!shown.dismissed.has(edgeKey(c))) wanted.set(edgeKey(c), c);
  }
  const entries = fieldEntries().filter((s) => !shown.auto.has(entryKey(s)) || wanted.has(entryKey(s)));
  const added = [...wanted.values()].filter((c) => !entries.some((s) => entryKey(s) === edgeKey(c)));
  entries.push(...added.map(edgeKey));
  shown.auto = new Set([...[...shown.auto].filter((k) => wanted.has(k)), ...added.map(edgeKey)]);
  writeEdges(entries);
  if (added.length) edgeStatus.textContent = `Added ${added.map(edgeName).join(", ")}.`;
}
field("type").addEventListener("change", () => shown.file && detectEdges(shown.file));
field("edges").addEventListener("input", () => {
  paintEdges();
  edgesPicker?.set(entryValues());
});

const entryValues = () => fieldEntries().map((s) => entryKey(s) ?? s);
const norm = (s) => s.toLowerCase().replace(/[\s_]+/g, " ").trim();
let edgesPicker;
edgeTableReady.then(() => {
  // One item per label in either table; its onset follows the spectrum type.
  const byKey = {};
  for (const m of ["xas", "eels"]) for (const c of Object.values(labelsBy[m]).flat()) (byKey[edgeKey(c)] ??= {})[m] = c;
  const items = Object.entries(byKey).map(([value, cs]) => ({
    value,
    cs,
    name: edgeName(cs.eels ?? cs.xas),
    chip: edgeName(cs.eels ?? cs.xas),
    get c() {
      return cs[mode()];
    },
    // Only items of the current table are listed (rank), so c is set here.
    get html() {
      return `<b>${edgeLabel(this.c).innerHTML}</b> <span class="n">${eV(this.c.onset)}</span>`;
    },
  }));
  edgesPicker = chipPicker({
    id: "f-edges",
    after: field("edges"),
    label: $('label[for="f-edges"]'),
    placeholder: "Type an element, for example Fe",
    describedby: "h-edges",
    chipsLabel: "Edges",
    listLabel: "Edges",
    none: "No matching edges",
    items,
    limit: 8,
    // The typed element's edges first, then those of listed elements, then those in the spectrum's range; by energy.
    rank: (x, q) => {
      const typed = norm(q);
      if (!norm(x.name).startsWith(typed)) return -1;
      if (!x.cs) return 0;
      if (!x.c) return -1;
      const [lo, hi] = range();
      return (x.c.element.toLowerCase() === typed.split(" ")[0] ? 0 : 4e6) + (elementList().includes(x.c.element) ? 0 : 2e6) + (x.c.onset >= lo && x.c.onset <= hi ? 0 : 1e6) + x.c.onset;
    },
    onChange: (picked) => {
      const keep = new Set(picked.map((x) => x.value));
      for (const key of entryValues()) if (!keep.has(key) && shown.auto.delete(key)) shown.dismissed.add(key);
      writeEdges([...keep]);
    },
  });
  field("edges").hidden = true;
  $("#h-edges").textContent = "Type an element to add one of its edges. The main edges of your elements in the range of your spectrum are added for you.";
  edgesPicker.set(entryValues());
  syncAutoEdges();
}, () => {});

function paintEdges() {
  const u = shown.plot;
  const layer = u && $(".edge-layer", u.over);
  if (!layer) return;
  const [lo, hi] = [u.scales.x.min, u.scales.x.max];
  const edges = fieldEdges()
    .map((c) => ({ c, energy: onset(c) }))
    .sort((a, b) => (a.energy ?? Infinity) - (b.energy ?? Infinity));
  layer.replaceChildren(
    ...edges
      .filter((m) => m.energy !== null && m.energy >= lo && m.energy <= hi)
      .map((m, i) => {
        const x = u.valToPos(m.energy, "x");
        const b = el(
          "button",
          { type: "button", className: `edge-mark${x > u.over.clientWidth - 70 ? " flip" : ""}`, ariaLabel: `Edge ${edgeName(m.c)}, ${eV(m.energy)}` },
          edgeLabel(m.c),
        );
        b.style.left = `${x}px`;
        b.style.setProperty("--row", i % 3);
        b.addEventListener("click", (e) => {
          e.stopPropagation();
          edgeMenu(m, b);
        });
        return b;
      }),
  );
  edgeList.replaceChildren(
    ...edges.map((m, i) => {
      const remove = el(
        "button",
        { type: "button", className: "chip", ariaLabel: `Remove ${edgeName(m.c)}` },
        edgeLabel(m.c),
        m.energy !== null && el("span", { className: "energy", textContent: eV(m.energy) }),
        el("span", { ariaHidden: "true", textContent: "×" }),
      );
      remove.addEventListener("click", () => {
        setEdge(m.c, null);
        ($$("button", edgeList)[Math.min(i, edges.length - 2)] ?? $(".card-label", edgeBox)).focus();
      });
      return el("li", {}, remove);
    }),
  );
  if (!edges.length) edgeList.append(el("li", { className: "muted", textContent: "None yet." }));
  $(".edge-help", edgeBox).textContent = shown.auto.size
    ? "We added the edges we found in your spectrum or expect from its elements. Click an edge to remove it. To add another, click the plot at its energy."
    : "To add an edge, click the plot at its energy.";
}

function openMenu(opener, x, title, actions) {
  menu.replaceChildren(el("p", { className: "edge-menu-title", textContent: title }));
  for (const a of actions) {
    const b = el("button", { type: "button", className: a.primary ? "primary" : "", textContent: a.label });
    b.addEventListener("click", () => {
      menu.hidePopover();
      a.run?.();
    });
    menu.append(b);
  }
  menu.opener = opener;
  menu.showPopover();
  const over = shown.plot.over.getBoundingClientRect();
  const left = Math.min(Math.max(8, over.left + x - menu.offsetWidth / 2), innerWidth - menu.offsetWidth - 8);
  menu.style.left = `${left}px`;
  // Below the plot so the edge being chosen stays visible; above it when the window is too short.
  const below = over.bottom + 6;
  menu.style.top = `${below + menu.offsetHeight + 8 <= innerHeight ? below : Math.max(8, over.top - menu.offsetHeight - 6)}px`;
  $("button", menu)?.focus();
}
menu.addEventListener("toggle", (e) => {
  if (e.newState === "closed" && menu.opener?.isConnected && (menu.contains(document.activeElement) || document.activeElement === document.body)) {
    menu.opener.focus({ preventScroll: true });
  }
});

/** Edges of the listed elements first; otherwise the order the table gave. */
const listedFirst = (candidates) => {
  const listed = new Set(elementList());
  return candidates.toSorted((a, b) => listed.has(b.element) - listed.has(a.element));
};

async function edgeMenu(m, opener) {
  let near = [];
  try {
    near = listedFirst((await pyCall("near", m.energy, isXas())).filter(validEdge).filter((c) => edgeKey(c) !== edgeKey(m.c)));
  } catch {}
  openMenu(opener, shown.plot.valToPos(m.energy, "x"), `${edgeName(m.c)} at ${eV(m.energy)}`, [
    { label: `Remove ${edgeName(m.c)}`, run: () => setEdge(m.c, null) },
    ...near.slice(0, 5).map((c) => ({ label: `Change to ${edgeName(c)} (${eV(c.onset)})`, run: () => setEdge(m.c, c) })),
    { label: "Cancel" },
  ]);
}

async function plotClick(e) {
  if (dragged) return;
  const u = shown.plot;
  const x = e.clientX - u.over.getBoundingClientRect().left;
  const energy = u.posToVal(x, "x");
  let near = [];
  try {
    near = await pyCall("near", energy, isXas());
  } catch {
    return;
  }
  const listed = new Set(fieldEdges().map(edgeKey));
  near = listedFirst(near.filter(validEdge).filter((c) => !listed.has(edgeKey(c))));
  openMenu(
    u.over,
    x,
    near.length ? `Edges near ${eV(energy)}` : `No other known edges within 15 eV of ${eV(energy)}.`,
    [...near.slice(0, 6).map((c, i) => ({ label: `Add ${edgeName(c)} (${eV(c.onset)})`, primary: i === 0, run: () => setEdge(null, c) })), { label: "Cancel" }],
  );
}

// ---- Review -----------------------------------------------------------------------------------

/** What one field says, in words: "200 kV", "21.5 mrad (approximate ± 2)", "Fourier-log, Stephens". */
function describe(fieldNode) {
  const parts = [];
  for (const c of $$("input, select, textarea", fieldNode)) {
    if (c.type === "hidden" || c.type === "file") continue;
    if (c.type === "radio") {
      if (c.checked && c.value !== "other") parts.push(c.nextElementSibling?.textContent ?? c.value);
    } else if (c.type === "checkbox") {
      if (c.checked) parts.push(c.closest("label")?.textContent.trim() ?? "Yes");
    } else if (c.tagName === "SELECT") {
      if (c.value) parts.push(c.selectedOptions[0].textContent);
    } else if (c.value.trim()) {
      const unit = c.parentElement.querySelector(".unit")?.textContent;
      const prefix = c.name.endsWith("_uncertainty") ? "± " : "";
      parts.push(prefix + c.value.trim() + (unit && !c.name.endsWith("_uncertainty") ? ` ${unit}` : ""));
    }
  }
  return parts.join(" · ");
}

function editButton(id) {
  const b = el("button", { type: "button", className: "link-button", textContent: "Edit" });
  b.dataset.goto = id;
  return b;
}

let showRelated = () => {};

function review() {
  const summary = $("#summary");
  summary.replaceChildren();
  const used = files.filter((f) => f.role && !f.current);
  const group = (id, title, rows) => {
    const dl = el("dl", { className: "meta" });
    for (const [label, value] of rows) dl.append(el("dt", { textContent: label }), el("dd", { textContent: value }));
    if (!rows.length) dl.append(el("dd", { className: "muted", textContent: "Nothing entered." }));
    summary.append(el("section", { className: "summary-group" },
      el("div", { className: "summary-head" }, el("h3", { textContent: title }),
        editButton(id)),
      dl));
  };
  const current = !mainFile() && files.find((f) => f.current);
  group("files", "Files", [...(current ? [["Spectrum file", `${current.file.name} (current file)`]] : []), ...used.map((f) => [roleLabel(f.role), f.role === "other" ? `${f.file.name}: ${f.note?.trim()}` : f.file.name])]);
  for (const s of visible()) {
    const id = s.dataset.step;
    if (["technique", "files", "review"].includes(id)) continue;
    const rows = [];
    for (const node of $$(".field", s)) {
      if (node.closest(".eels-only:disabled")) continue;
      const head = $(":scope > label, :scope > legend", node)?.cloneNode(true);
      if (!head) continue;
      const marks = $$(".req", head);
      for (const mark of marks) mark.remove();
      const label = head.textContent.trim() + (marks.length ? "*" : "");
      const value = describe(node);
      if (label && value) rows.push([label, value]);
    }
    group(id, $("h2", s).textContent, rows);
  }
  showRelated();
  finalChecks();
}

/** Run the checks again now the formula, edges and type are known. */
async function finalChecks() {
  const f = mainFile() ?? files.find((x) => x.current);
  const box = $("#final-checks");
  if (!f?.result?.points) return (box.hidden = true);
  box.hidden = false;
  $(".checks-status", box).textContent = "Checking the spectrum against the details you gave…";
  try {
    f.result = { ...(await runChecks(f, field("type").value)), title: f.result.title };
    $(".checks-status", box).textContent = "";
    showFindings($(".findings", box), f.result.findings);
    storeChecks(f);
  } catch {
    $(".checks-status", box).textContent = "The browser checks could not run again; the moderators will check the file.";
  }
}

// ---- Sending ----------------------------------------------------------------------------------

let sent = false;
addEventListener("beforeunload", (e) => {
  if (files.length && !sent) e.preventDefault();
});

function showErrors(errors) {
  for (const p of $$(".js-error", form)) p.remove();
  for (const n of $$(".has-error", form)) n.classList.remove("has-error");
  const general = $("#submit-error");
  general.hidden = true;
  let first = null;
  for (const [key, message] of Object.entries(errors)) {
    const control = field(key) ?? $(`#f-${key}`);
    if (!control || ["rate", "turnstile", "agreement", "orcid", "email"].includes(key)) {
      general.hidden = false;
      general.textContent = message;
      first ??= "review";
      continue;
    }
    const holder = control.closest(".field") ?? control.parentElement;
    holder.classList.add("has-error");
    holder.append(el("p", { className: "error js-error", textContent: message }));
    const step = control.closest("section.step").dataset.step;
    const order = visible().map((s) => s.dataset.step);
    if (first === null || order.indexOf(step) < order.indexOf(first)) first = step;
  }
  go(first ?? "review");
}

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  for (const s of visible()) {
    if (s.dataset.step !== "review" && !validStep(s)) return go(s.dataset.step);
  }
  if (!validStep($("#step-review"))) return;
  const button = $("#submit-button");
  const label = button.textContent;
  button.disabled = true;
  button.textContent = "Sending…";
  try {
    const res = await fetch(location.pathname, { method: "POST", body: new FormData(form), headers: { Accept: "application/json" } });
    if (!res.headers.get("Content-Type")?.includes("json")) throw new Error("session");
    const body = await res.json();
    if (body.redirect) {
      sent = true;
      location.assign(body.redirect);
      return;
    }
    showErrors(body.errors ?? {});
  } catch (err) {
    const general = $("#submit-error");
    general.hidden = false;
    general.textContent =
      err.message === "session"
        ? "The server did not accept the form. Your sign-in may have ended: sign in again in another tab, then press the button again."
        : "Could not reach the server. Check your connection and press the button again.";
  } finally {
    window.turnstile?.reset();
    syncSubmit();
    button.textContent = label;
  }
});

// ---- Start ------------------------------------------------------------------------------------

syncXas();
syncInputs();
const withError = $(".has-error", form)?.closest("section.step");
// A copy opens on the first step, where it says what it copied from.
go(withError?.dataset.step ?? (technique() && !form.dataset.copied ? "files" : "technique"), { focus: false });
for (const name of JSON.parse(form.dataset.copied ?? "[]")) (form.querySelector(`[name="${name}"]:checked`) ?? field(name))?.classList.add("prefilled");

// Editing: read the spectrum's current file too, for the side panel only. It is never uploaded again or used to fill fields.
if (editing && form.dataset.currentFile) {
  (async () => {
    try {
      const res = await fetch(`${form.dataset.currentFile}?preview`);
      if (!res.ok) return;
      const f = { file: new File([await res.blob()], form.dataset.currentName), role: "current", current: true, chosen: true, state: "current" };
      files.push(f);
      f.result = await runChecks(f, field("type").value);
      render();
    } catch {}
  })();
}

// Copy settings: the user's own spectra (drafts too, which the search leaves out) first, then published ones.
{
  const box = $(".copy-from");
  const input = $("#f-copy");
  if (box && input) {
    const earlier = JSON.parse(box.dataset.earlier);
    const list = el("ul", { className: "picker-list spectrum-options", id: "copy-list", hidden: true });
    list.setAttribute("role", "listbox");
    list.setAttribute("aria-label", "Spectra to copy from");
    for (const [k, v] of Object.entries({ role: "combobox", "aria-autocomplete": "list", "aria-expanded": "false", "aria-controls": list.id })) input.setAttribute(k, v);
    const picker = el("div", { className: "picker" });
    input.replaceWith(picker);
    picker.append(input, list);
    const STATUS = { draft: "your draft", pending: "yours, in moderation", published: "yours" };
    let matches = [];
    let active = -1;
    let seq = 0;
    const go = (s) => (location.href = `/submit-data/?copy=${encodeURIComponent(s.slug)}`);
    const close = () => {
      list.hidden = true;
      input.setAttribute("aria-expanded", "false");
      input.removeAttribute("aria-activedescendant");
      active = -1;
    };
    const setActive = (i) => {
      active = i;
      [...list.children].forEach((li, j) => li.setAttribute("aria-selected", String(j === i)));
      if (i < 0) input.removeAttribute("aria-activedescendant");
      else input.setAttribute("aria-activedescendant", `copy-opt-${i}`);
    };
    const show = async () => {
      const q = input.value.trim();
      const mine = ++seq;
      const own = earlier.filter((s) => !q || `${s.title} ${s.formula ?? ""}`.toLowerCase().includes(q.toLowerCase()));
      const found = q.length >= 2 ? await (await fetch(`/search/spectra.json?${new URLSearchParams({ q })}`)).json() : [];
      if (mine !== seq) return;
      const ownSlugs = new Set(earlier.map((s) => s.slug));
      // The search returns pending spectra only when they are the user's own.
      matches = [...own, ...found.filter((s) => !ownSlugs.has(s.slug))];
      if (!matches.length && !q) return close();
      list.replaceChildren(
        ...(matches.length
          ? matches.map((s, i) => {
              const meta = [s.formula, ownSlugs.has(s.slug) || s.status === "pending" ? STATUS[s.status] : s.author].filter(Boolean).join(" · ");
              const li = el("li", { id: `copy-opt-${i}` }, el("span", { textContent: s.name ?? s.title }), el("span", { className: "n", textContent: meta }));
              li.setAttribute("role", "option");
              li.addEventListener("mousedown", (e) => e.preventDefault());
              li.addEventListener("click", () => go(s));
              return li;
            })
          : [el("li", { className: "none", textContent: q.length < 2 ? "Type at least two letters" : "No matching spectra" })]),
      );
      list.hidden = false;
      input.setAttribute("aria-expanded", "true");
      setActive(matches.length ? 0 : -1);
    };
    input.addEventListener("focus", show);
    input.addEventListener("input", show);
    input.addEventListener("blur", close);
    input.addEventListener("keydown", (e) => {
      const shown = !list.hidden;
      if ((e.key === "ArrowDown" || e.key === "ArrowUp") && shown && matches.length) {
        e.preventDefault();
        setActive((active + (e.key === "ArrowDown" ? 1 : -1) + matches.length) % matches.length);
      } else if (e.key === "Enter") {
        e.preventDefault();
        if (shown && active >= 0) go(matches[active]);
      } else if (e.key === "Escape" && shown) {
        e.preventDefault();
        close();
      }
    });
  }
}

// Associated spectra: a type-ahead over published spectra (and the user's pending ones). The text field stays the
// submitted value, a space-separated list of addresses, so the form works the same without this script.
{
  const field = $("#f-associated");
  const TYPES = { coreloss: "Core loss", lowloss: "Low loss", zeroloss: "Zero loss", xrayabs: "X-ray absorption (NEXAFS)" };
  const attrs = (node, values) => {
    for (const [k, v] of Object.entries(values)) node.setAttribute(k, v);
    return node;
  };
  const slugOf = (s) => s.replace(/^https?:\/\/[^/]+\/spectra\//, "").replace(/\/$/, "");
  const chosen = new Map(); // slug → spectrum, in pick order
  const box = el("div", { className: "picker" });
  const chips = attrs(el("ul", { className: "picker-chips" }), { "aria-label": "Associated spectra" });
  const input = attrs(el("input", { type: "text", id: "f-associated-search", autocomplete: "off", placeholder: "Search by name or formula" }), {
    role: "combobox",
    "aria-autocomplete": "list",
    "aria-expanded": "false",
    "aria-controls": "associated-list",
  });
  const list = attrs(el("ul", { className: "picker-list spectrum-options", id: "associated-list", hidden: true }), { role: "listbox", "aria-label": "Matching spectra" });
  box.append(chips, input, list);
  field.after(box);
  field.hidden = true;
  $(`label[for="f-associated"]`).htmlFor = input.id;
  let matches = [];
  let active = -1;

  const write = () => (field.value = [...chosen.keys()].join(" "));
  const renderChips = () => {
    chips.replaceChildren(
      ...[...chosen.values()].map((s) => {
        const b = attrs(el("button", { type: "button", className: "chip" }, el("span", { textContent: s.name ?? s.title }), " ", attrs(el("span", { textContent: "×" }), { "aria-hidden": "true" })), { "aria-label": `Remove ${s.name ?? s.title}` });
        b.title = [s.formula, TYPES[s.type], s.author, s.status === "pending" ? "not published yet" : ""].filter(Boolean).join(" · ");
        b.addEventListener("click", () => {
          chosen.delete(s.slug);
          write();
          renderChips();
          input.focus();
        });
        return el("li", {}, b);
      }),
    );
    chips.hidden = !chosen.size;
  };
  const close = () => {
    list.hidden = true;
    input.setAttribute("aria-expanded", "false");
    input.removeAttribute("aria-activedescendant");
    active = -1;
  };
  const setActive = (i) => {
    active = i;
    [...list.children].forEach((li, j) => li.setAttribute("aria-selected", String(j === i)));
    if (i < 0) input.removeAttribute("aria-activedescendant");
    else input.setAttribute("aria-activedescendant", `associated-opt-${i}`);
  };
  const add = (s) => {
    chosen.set(s.slug, s);
    write();
    renderChips();
    input.value = "";
    close();
  };
  const fetchJson = async (params) => (await fetch(`/search/spectra.json?${params}`)).json();

  let seq = 0;
  input.addEventListener("input", async () => {
    const q = input.value.trim();
    // A pasted address goes straight in.
    if (/^https?:\/\/\S+\/spectra\/[^/\s]+\/?$/.test(q)) {
      const [s] = await fetchJson(new URLSearchParams({ slug: slugOf(q) }));
      if (s) return add(s);
    }
    if (q.length < 2) return close();
    const mine = ++seq;
    const found = await fetchJson(new URLSearchParams({ q }));
    if (mine !== seq) return;
    matches = found.filter((s) => !chosen.has(s.slug) && s.slug !== form.dataset.slug);
    list.replaceChildren(
      ...(matches.length
        ? matches.map((s, i) => {
            const li = attrs(el("li", { id: `associated-opt-${i}` }, el("span", {}, s.title, ...(s.accession ? [" ", el("span", { className: "acc", textContent: `(${s.accession})` })] : [])), el("span", { className: "n", textContent: [s.formula, TYPES[s.type], s.author].filter(Boolean).join(" · ") })), { role: "option" });
            li.addEventListener("mousedown", (e) => e.preventDefault());
            li.addEventListener("click", () => add(matches[i]));
            return li;
          })
        : [el("li", { className: "none", textContent: "No matching spectra" })]),
    );
    list.hidden = false;
    input.setAttribute("aria-expanded", "true");
    setActive(matches.length ? 0 : -1);
  });
  input.addEventListener("blur", close);
  input.addEventListener("keydown", (e) => {
    const shown = !list.hidden;
    if ((e.key === "ArrowDown" || e.key === "ArrowUp") && shown && matches.length) {
      e.preventDefault();
      setActive((active + (e.key === "ArrowDown" ? 1 : -1) + matches.length) % matches.length);
    } else if (e.key === "Enter" && shown) {
      e.preventDefault();
      if (active >= 0) add(matches[active]);
    } else if (e.key === "Escape" && shown) {
      e.preventDefault();
      close();
    } else if (e.key === "Backspace" && input.value === "" && chosen.size) {
      chosen.delete([...chosen.keys()].at(-1));
      write();
      renderChips();
    }
  });

  // Spectra already in the field (editing, or the form came back with an error) become chips.
  const initial = field.value.split(/[\s,]+/).filter(Boolean).map(slugOf);
  for (const slug of initial) chosen.set(slug, { slug, title: slug });
  renderChips();
  if (initial.length) {
    fetchJson(new URLSearchParams(initial.map((s) => ["slug", s]))).then((found) => {
      for (const s of found) if (chosen.has(s.slug)) chosen.set(s.slug, s);
      renderChips();
      if (current === "review") showRelated();
    });
  }

  const noteFields = $$('input[type="hidden"][name^="associated_note_"]', form);
  const notes = new Map(noteFields.map((n) => [n.name.slice("associated_note_".length), n.value]));
  const related = $("#related");
  let suggested = [];
  let relatedSeq = 0;
  const renderRelated = () => {
    // The form can be sent from any step, so the server's notes stay until every chosen link has its own input here.
    for (const n of noteFields) n.remove();
    const rows = [...chosen.values(), ...suggested.filter((s) => !chosen.has(s.slug))];
    $(".related-tick", related).hidden = !rows.length;
    $("ul", related).replaceChildren(
      ...rows.map((s) => {
        const name = s.name ?? (s.accession ? `${s.title} (${s.accession})` : s.title);
        const on = chosen.has(s.slug);
        const note = attrs(el("input", { type: "text", name: `associated_note_${s.slug}`, maxLength: 200, placeholder: "How it relates to this spectrum (optional)", value: notes.get(s.slug) ?? "", disabled: !on }), {
          "aria-label": `How ${name} relates to this spectrum`,
        });
        note.addEventListener("input", () => notes.set(s.slug, note.value));
        const tick = el("input", { type: "checkbox", checked: on });
        tick.addEventListener("change", () => {
          if (tick.checked) chosen.set(s.slug, s);
          else chosen.delete(s.slug);
          write();
          renderChips();
          note.disabled = !tick.checked;
        });
        const why = [s.reason && s.reason[0].toUpperCase() + s.reason.slice(1), s.status === "draft" ? "your draft" : s.status === "pending" ? "not published yet" : ""]
          .filter(Boolean)
          .join(" · ");
        return el("li", {}, el("label", { className: "check" }, tick, el("span", {}, name, why ? el("span", { className: "muted small", textContent: ` ${why}` }) : null)), note);
      }),
    );
  };
  showRelated = async () => {
    const mine = ++relatedSeq;
    renderRelated();
    // `field` in this block is the associated-spectra input.
    const value = (name) => form.querySelector(`[name="${name}"]`)?.value ?? "";
    const params = new URLSearchParams({ formula: value("formula"), title: value("title"), doi: value("ref_doi"), edges: value("edges") });
    if (form.dataset.slug) params.set("exclude", form.dataset.slug);
    try {
      const found = await (await fetch(`/submit-data/related.json?${params}`)).json();
      if (mine !== relatedSeq) return;
      suggested = found;
      renderRelated();
    } catch {}
  };
  if (current === "review") showRelated();
}

