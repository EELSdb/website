// The account picker on the summary emails admin page; same markup and keys as the news editor's author picker.
const $ = (s) => document.querySelector(s);
const people = JSON.parse($("#cc-people").textContent);
const input = $("#cc-input"), list = $("#cc-list"), account = $("#cc-account"), none = $("#cc-none");
const buttons = document.querySelectorAll("#cc-form button");
let opts = [], act = -1;

function avatarEl(p) {
  const s = document.createElement("span");
  s.className = `av ${p.hue}`;
  s.setAttribute("aria-hidden", "true");
  s.textContent = p.initials;
  return s;
}
function setAct(i) {
  act = i;
  list.querySelectorAll("[role=option]").forEach((li, j) => li.setAttribute("aria-selected", String(j === i)));
  if (i < 0) return input.removeAttribute("aria-activedescendant");
  input.setAttribute("aria-activedescendant", `cc-opt-${i}`);
  list.children[i].scrollIntoView({ block: "nearest" });
}
function close() {
  list.hidden = true;
  input.setAttribute("aria-expanded", "false");
  setAct(-1);
  const p = people.find((x) => String(x.id) === account.value);
  if (p) input.value = p.name;
}
function open() {
  const q = input.value.trim().toLowerCase();
  opts = people.filter((p) => !q || p.name.toLowerCase().split(/\s+/).some((w) => w.startsWith(q)) || p.name.toLowerCase().startsWith(q) || p.email?.toLowerCase().includes(q)).slice(0, 12);
  list.replaceChildren(...(opts.length
    ? opts.map((p, i) => {
        const li = document.createElement("li");
        li.id = `cc-opt-${i}`;
        li.setAttribute("role", "option");
        li.innerHTML = '<span class="v"></span><span class="n"></span>';
        li.prepend(avatarEl(p));
        li.querySelector(".v").textContent = p.name;
        li.querySelector(".n").textContent = p.gets ? p.email ?? "No email address" : "No card";
        li.addEventListener("mousedown", (e) => e.preventDefault());
        li.addEventListener("click", () => pick(i));
        return li;
      })
    : [Object.assign(document.createElement("li"), { className: "none", textContent: "Nobody matches" })]));
  list.hidden = false;
  input.setAttribute("aria-expanded", "true");
  setAct(opts.length ? 0 : -1);
}
function pick(i) {
  account.value = opts[i].id;
  none.hidden = opts[i].gets;
  buttons.forEach((b) => (b.disabled = !opts[i].gets));
  close();
}
input.addEventListener("input", open);
input.addEventListener("focus", () => { input.select(); open(); });
input.addEventListener("blur", close);
input.addEventListener("keydown", (e) => {
  if (e.key === "ArrowDown" || e.key === "ArrowUp") {
    e.preventDefault();
    if (list.hidden) return open();
    const n = opts.length;
    if (n) setAct((act + (e.key === "ArrowDown" ? 1 : n - 1)) % n);
  } else if (e.key === "Enter") {
    e.preventDefault();
    if (!list.hidden && act >= 0) pick(act);
  } else if (e.key === "Escape") close();
});
