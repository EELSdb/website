// Box zoom, a Reset button over the plot and a right-click (long-press on touch) menu for a uPlot chart; uPlot has
// none of them.

/** The smallest drag, in pixels, that counts as a box rather than a click. */
export const MIN_DRAG = 4;

/** Whether a box zoom is worth applying: big enough to be meant, and over some of the data. */
export function usefulZoom(sel, xs, lo, hi, minPx = MIN_DRAG) {
  return sel.width >= minPx && sel.height >= minPx && xs.some((x) => x >= lo && x <= hi);
}

/** Axis tick labels with as many decimals as the tick step needs; 10,000 and up as 10K. */
export function tickLabels(vals) {
  const steps = vals.slice(1).map((v, i) => Math.abs(v - vals[i])).filter((s) => s > 0);
  const step = steps.length ? Math.min(...steps) : 1;
  const top = Math.max(...vals.map(Math.abs));
  // Compact notation divides by 1000 per unit (K, M, …), so it needs that many more decimals. One extra decimal
  // covers uPlot's 2.5 × 10ⁿ steps; trailing zeros are dropped anyway.
  const unit = top >= 1e4 ? 3 * Math.floor(Math.log10(top) / 3) : 0;
  const digits = Math.min(20, Math.max(0, unit - Math.floor(Math.log10(step)) + 1));
  const fmt = new Intl.NumberFormat("en", { maximumFractionDigits: digits, ...(unit ? { notation: "compact" } : {}) });
  return vals.map((v) => fmt.format(v + 0));
}

/**
 * A uPlot plugin: drag a box to zoom x and y. uPlot re-ranges y whenever x is set, so the y scale's range function
 * must return `zoom.y()` when that is not null. `changed()` runs after every change of x; `full(u)` is the x range
 * that reset() returns to. A double-click resets both axes too.
 */
export function boxZoom(changed = () => {}, full = (u) => [u.data[0][0], u.data[0].at(-1)]) {
  let y = null;
  return {
    opts: (u, o) => ({
      ...o,
      cursor: {
        ...o.cursor,
        drag: { ...o.cursor?.drag, x: true, y: true, setScale: false },
        bind: {
          ...o.cursor?.bind,
          // Like uPlot's default, only on the plot itself, not on markers drawn over it.
          dblclick: (u, targ, handler) => (e) => {
            if (e.button !== 0 || e.target !== targ) return;
            y = null;
            return handler(e);
          },
        },
      },
    }),
    hooks: {
      setSelect: (u) => {
        const { left, top, width, height } = u.select;
        const [lo, hi] = [u.posToVal(left, "x"), u.posToVal(left + width, "x")];
        u.setSelect({ left: 0, top: 0, width: 0, height: 0 }, false);
        if (!usefulZoom({ width, height }, u.data[0], lo, hi)) return;
        y = [u.posToVal(top + height, "y"), u.posToVal(top, "y")];
        u.setScale("x", { min: lo, max: hi });
      },
      setScale: (u, key) => key === "x" && changed(),
    },
    y: () => y,
    clearY: () => (y = null),
    zoomed: (u) => {
      const [lo, hi] = full(u);
      return y != null || u.scales.x.min > lo || u.scales.x.max < hi;
    },
    reset: (u) => {
      y = null;
      const [min, max] = full(u);
      u.setScale("x", { min, max });
    },
  };
}

const sig = new Intl.NumberFormat("en", { maximumSignificantDigits: 5 });
// Compared spectra rarely share energies (uPlot.join leaves gaps), so interpolate each one at x between its own
// nearest points; null outside its data.
const valueAt = (xs, ys, i, x) => {
  let [l, r] = [i, i];
  while (l >= 0 && (ys[l] == null || xs[l] > x)) l--;
  while (r < xs.length && (ys[r] == null || xs[r] < x)) r++;
  if (l < 0 || r >= xs.length) return null;
  return l === r ? ys[l] : ys[l] + ((ys[r] - ys[l]) * (x - xs[l])) / (xs[r] - xs[l]);
};
/** A uPlot plugin: the energy and each shown series' value at the cursor, in a box beside it. */
export const tooltip = {
  hooks: {
    init: (u) => u.over.append(Object.assign(document.createElement("div"), { className: "plot-tip", hidden: true })),
    setCursor: (u) => {
      const tip = u.over.querySelector(".plot-tip");
      const i = u.cursor.idx;
      tip.hidden = i == null;
      if (i == null) return;
      const x = u.posToVal(u.cursor.left, "x");
      const head = document.createElement("b");
      head.textContent = `${x.toFixed(2)} eV`;
      const rows = u.series.slice(1).flatMap((s, k) => {
        const v = valueAt(u.data[0], u.data[k + 1], i, x);
        if (v == null || !s.show) return [];
        const name = document.createElement("span");
        const mark = document.createElement("i");
        mark.style.borderColor = s._stroke ?? s.stroke;
        name.append(mark, s.label);
        const value = document.createElement("span");
        value.textContent = sig.format(v);
        return [name, value];
      });
      tip.replaceChildren(head, ...rows);
      const gap = 14;
      const [w, h] = [tip.offsetWidth, tip.offsetHeight];
      const left = u.cursor.left + gap + w > u.over.clientWidth ? u.cursor.left - gap - w : u.cursor.left + gap;
      tip.style.left = `${Math.max(0, left)}px`;
      tip.style.top = `${Math.min(Math.max(0, u.cursor.top - h / 2), u.over.clientHeight - h)}px`;
    },
  },
};

/** The menu item that copies the energy under the pointer. */
export const copyEnergy = {
  id: "copy-energy",
  label: ({ energy }) => (energy == null ? "Copy energy" : `Copy energy (${energy.toFixed(2)} eV)`),
  menuOnly: true,
  enabled: ({ energy }) => energy != null,
  run: async ({ energy }) => {
    try {
      await navigator.clipboard.writeText(energy.toFixed(2));
      return `Copied ${energy.toFixed(2)} eV.`;
    } catch {
      return "Your browser did not allow the copy.";
    }
  },
};

/**
 * Adds the actions that are not menuOnly as buttons in the top-right corner of the plot area, shown only while
 * enabled, and every action to a menu on right-click and long-press. Each action is
 * `{ id, label, run(ctx), enabled?(ctx), menuOnly? }`, where label may be a function of ctx; ctx.energy is the x value
 * under the pointer when the menu opened, or null. run may return (a promise of) a short message, shown beside the
 * buttons. Esc on the focused plot runs the action with id "reset". `plot` returns the current uPlot, which a rebuild
 * may replace; call update() after each rebuild and zoom.
 */
export function addPlotTools(root, actions, plot = () => null) {
  root.tabIndex = 0;
  root.setAttribute("role", "group");
  if (!root.hasAttribute("aria-label")) root.setAttribute("aria-label", "Plot. Esc resets the zoom; Shift+F10 opens more actions.");
  const status = Object.assign(document.createElement("span"), { className: "plot-status" });
  status.setAttribute("role", "status");
  let statusTimer;
  const run = async (a, ctx) => {
    const said = await a.run(ctx);
    if (typeof said !== "string") return;
    status.textContent = said;
    clearTimeout(statusTimer);
    statusTimer = setTimeout(() => (status.textContent = ""), 4000);
  };
  const labelOf = (a, ctx) => (typeof a.label === "function" ? a.label(ctx) : a.label);
  const bar = Object.assign(document.createElement("div"), { className: "plot-overlay" });
  // Clicks here are not clicks on the plot (the submit form adds an edge on those).
  bar.addEventListener("click", (e) => e.stopPropagation());
  const buttons = actions
    .filter((a) => !a.menuOnly)
    .map((a) => {
      const b = Object.assign(document.createElement("button"), { type: "button", className: "button secondary", textContent: labelOf(a, { energy: null }) });
      b.addEventListener("click", () => run(a, { energy: null }));
      return [a, b];
    });
  bar.append(status, ...buttons.map(([, b]) => b));

  const update = () => {
    // Inside the plot area, so it sits clear of the axes; a rebuild replaces that element.
    const over = plot()?.over;
    if (over && bar.parentNode !== over) over.append(bar);
    for (const [a, b] of buttons) {
      const off = a.enabled ? !a.enabled({ energy: null }) : false;
      // A hidden button drops focus to the page; keep it on the plot.
      if (off && b === document.activeElement) root.focus();
      b.hidden = off;
    }
  };

  let menu = null;
  const close = (refocus) => {
    if (!menu) return;
    menu.remove();
    menu = null;
    removeEventListener("pointerdown", outside, true);
    removeEventListener("scroll", dismiss, true);
    if (refocus) refocus.focus({ preventScroll: true });
  };
  const outside = (e) => menu && !menu.contains(e.target) && close();
  const dismiss = () => close();
  const energyAt = (x, y) => {
    const u = plot();
    if (!u) return null;
    const r = u.over.getBoundingClientRect();
    return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom ? u.posToVal(x - r.left, "x") : null;
  };
  const open = (x, y) => {
    if (menu) return;
    const back = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : root;
    const ctx = { energy: energyAt(x, y) };
    menu = Object.assign(document.createElement("div"), { className: "plot-menu" });
    menu.setAttribute("role", "menu");
    menu.setAttribute("aria-label", "Plot");
    for (const a of actions) {
      const b = Object.assign(document.createElement("button"), { type: "button", textContent: labelOf(a, ctx), disabled: a.enabled ? !a.enabled(ctx) : false });
      b.setAttribute("role", "menuitem");
      b.addEventListener("click", () => {
        close(back);
        run(a, ctx);
      });
      menu.append(b);
    }
    menu.addEventListener("keydown", (e) => {
      const items = [...menu.querySelectorAll("button:not(:disabled)")];
      const i = items.indexOf(document.activeElement);
      const go = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: -1 }[e.key];
      if (go !== undefined) items.at(go % items.length)?.focus();
      else if (e.key === "Escape" || e.key === "Tab") close(back);
      else return;
      e.preventDefault();
      e.stopPropagation();
    });
    document.body.append(menu);
    const { offsetWidth: w, offsetHeight: h } = menu;
    menu.style.left = `${Math.max(8, Math.min(x, innerWidth - w - 8))}px`;
    menu.style.top = `${Math.max(8, Math.min(y, innerHeight - h - 8))}px`;
    menu.querySelector("button:not(:disabled)")?.focus({ preventScroll: true });
    addEventListener("pointerdown", outside, true);
    addEventListener("scroll", dismiss, true);
  };

  const corner = () => {
    const r = root.getBoundingClientRect();
    open(r.left + 16, r.top + 16);
  };
  root.addEventListener("contextmenu", (e) => {
    e.preventDefault();
    // A menu opened from the keyboard may have no pointer position.
    if (e.clientX || e.clientY) open(e.clientX, e.clientY);
    else corner();
  });
  // Shift+F10 opens no context menu in every browser (none on a Mac), so handle it here.
  root.addEventListener("keydown", (e) => {
    // Only on the plot itself: Esc on a control inside it belongs to that control.
    if (e.key === "Escape" && !menu && e.target === root) {
      const reset = actions.find((a) => a.id === "reset");
      if (reset && (!reset.enabled || reset.enabled({ energy: null }))) run(reset, { energy: null });
    } else if (e.key === "ContextMenu" || (e.key === "F10" && e.shiftKey)) {
      e.preventDefault();
      corner();
    }
  });
  let press, start;
  root.addEventListener("touchstart", (e) => {
    clearTimeout(press);
    start = e.touches.length === 1 ? e.touches[0] : null;
    if (!start) return;
    press = setTimeout(() => open(start.clientX, start.clientY), 500);
  }, { passive: true });
  root.addEventListener("touchmove", (e) => start && Math.hypot(e.touches[0].clientX - start.clientX, e.touches[0].clientY - start.clientY) > 10 && clearTimeout(press), { passive: true });
  for (const type of ["touchend", "touchcancel"]) root.addEventListener(type, () => clearTimeout(press), { passive: true });

  update();
  return { update };
}
