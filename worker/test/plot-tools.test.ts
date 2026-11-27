import { expect, it } from "vitest";
// @ts-expect-error plain browser module, no types
import { boxZoom, copyEnergy, tickLabels, usefulZoom } from "../public/plot-tools.js";

it("ignores box zooms that are tiny or hold no data", () => {
  const xs = [280, 281, 282];
  expect(usefulZoom({ width: 2, height: 50 }, xs, 280, 281)).toBe(false);
  expect(usefulZoom({ width: 50, height: 2 }, xs, 280, 281)).toBe(false);
  expect(usefulZoom({ width: 50, height: 50 }, xs, 300, 310)).toBe(false);
  expect(usefulZoom({ width: 50, height: 50 }, xs, 280.5, 281.5)).toBe(true);
});

it("labels small and large ticks readably", () => {
  expect(tickLabels([0, 0.005, 0.01, 0.015])).toEqual(["0", "0.005", "0.01", "0.015"]);
  expect(tickLabels([0, 50000, 100000])).toEqual(["0", "50K", "100K"]);
  expect(tickLabels([10000, 10050, 10100])).toEqual(["10K", "10.05K", "10.1K"]);
  expect(tickLabels([280, 285, 290])).toEqual(["280", "285", "290"]);
  expect(tickLabels([0, 0.025, 0.05, 0.075, 0.1])).toEqual(["0", "0.025", "0.05", "0.075", "0.1"]);
  expect(tickLabels([0, 2500, 5000, 7500, 10000])).toEqual(["0", "2.5K", "5K", "7.5K", "10K"]);
  expect(tickLabels([250, 252.5, 255, 257.5])).toEqual(["250", "252.5", "255", "257.5"]);
  expect(tickLabels([0.2, 0.4, 0.6000000000000001])).toEqual(["0.2", "0.4", "0.6"]);
});

it("names the energy in the copy menu item", () => {
  expect(copyEnergy.label({ energy: 284.5312 })).toBe("Copy energy (284.53 eV)");
  expect(copyEnergy.label({ energy: null })).toBe("Copy energy");
});

it("box-zooms x and y, ignores empty boxes and resets both", () => {
  // A 100 px square plot showing x 0–10 and y 0–1, top down.
  type Box = { left: number; top: number; width: number; height: number };
  const u = {
    data: [[0, 5, 10]],
    scales: { x: { min: 0, max: 10 } },
    select: { left: 0, top: 0, width: 0, height: 0 },
    posToVal: (px: number, axis: string) => (axis === "x" ? px / 10 : 1 - px / 100),
    setSelect(sel: Box) {
      this.select = sel;
    },
    setScale(key: string, { min, max }: { min: number; max: number }) {
      this.scales.x = { min, max };
    },
  };
  let changes = 0;
  const zoom = boxZoom(() => changes++);
  const drag = (sel: Box) => {
    u.select = sel;
    zoom.hooks.setSelect(u);
  };

  drag({ left: 80, top: 10, width: 15, height: 20 });
  expect(u.scales.x).toEqual({ min: 0, max: 10 });
  expect(zoom.zoomed(u)).toBe(false);

  drag({ left: 40, top: 10, width: 20, height: 20 });
  expect(u.scales.x).toEqual({ min: 4, max: 6 });
  expect(zoom.y()).toEqual([0.7, 0.9]);
  expect(u.select.width).toBe(0);
  zoom.hooks.setScale(u, "x");
  expect(changes).toBe(1);
  expect(zoom.zoomed(u)).toBe(true);

  zoom.reset(u);
  expect(u.scales.x).toEqual({ min: 0, max: 10 });
  expect(zoom.y()).toBeNull();
  expect(zoom.zoomed(u)).toBe(false);
});
