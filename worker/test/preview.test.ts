import { describe, expect, it } from "vitest";
import { majorEdges, makePreview, parseSpectrum } from "../src/preview";

it("keeps the first two columns of ordinary text and reads both MSA layouts", () => {
  expect(parseSpectrum("# Column.2: energy\n# Column.3: mu\n7 40 9\n5;30;8")).toEqual([[5, 7], [30, 40]]);
  expect(parseSpectrum("#DATATYPE: XY\n#SPECTRUM:\n2,4\n1,3\n#ENDOFDATA:\n3,5")).toEqual([[1, 2], [3, 4]]);
  expect(parseSpectrum("#DATATYPE: Y\n#OFFSET: -1\n#XPERCHAN: 0.5\n#SPECTRUM:\n4,5,6")).toEqual([[-1, -0.5, 0], [4, 5, 6]]);
});

describe("makePreview", () => {
  it("averages into buckets and scales to 0–100", () => {
    const text = Array.from({ length: 300 }, (_, i) => `${100 + i}\t${i < 150 ? 5 : 25}`).join("\n");
    const p = makePreview(text)!;
    expect(p.e).toEqual([100, 399]);
    expect(p.y).toHaveLength(150);
    expect(p.y[0]).toBe(0);
    expect(p.y[149]).toBe(100);
  });

  it("keeps short spectra whole and rejects empty ones", () => {
    expect(makePreview("1 2\n2 4\n3 3")!.y).toEqual([0, 100, 50]);
    expect(makePreview("#FORMAT : EMSA/MAS Spectral Data File\n")).toBeNull();
  });
});

describe("majorEdges", () => {
  it("marks exSpy onsets for EELS and XrayDB edge energies for X-ray absorption", () => {
    expect(majorEdges(["Fe"], 690, 740)).toEqual([
      { energy: 708, label: "Fe L3" },
      { energy: 721, label: "Fe L2" },
    ]);
    expect(majorEdges(["Fe"], 690, 740, "xrayabs")).toEqual([
      { energy: 706.8, label: "Fe L3" },
      { energy: 719.9, label: "Fe L2" },
    ]);
  });
});
