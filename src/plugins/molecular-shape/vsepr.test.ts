import { describe, expect, it } from "vitest";
import { MOLECULES, directions, idealAngle, lonePairs, maxLone, memo, modelOf, modelOfBuilt, moleculeById, polarityWords, shapeOf, valenceElectrons } from "./vsepr";

const angleBetween = (a: number[], b: number[]) => (Math.acos(a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) * 180) / Math.PI;

describe("VSEPR", () => {
  it("counts valence electrons and lone pairs on the central atom", () => {
    expect(valenceElectrons("C")).toBe(4);
    expect(valenceElectrons("N")).toBe(5);
    expect(valenceElectrons("Be")).toBe(2);
    expect(lonePairs(moleculeById("nh3"))).toBe(1);
    expect(lonePairs(moleculeById("h2o"))).toBe(2);
    expect(lonePairs(moleculeById("co2"))).toBe(0);
    expect(lonePairs(moleculeById("ch2o"))).toBe(0);
    expect(lonePairs(moleculeById("sf6"))).toBe(0);
  });

  it("names each shape from the bonding and lone pairs", () => {
    expect(shapeOf(2, 0)).toBe("linear");
    expect(shapeOf(3, 0)).toBe("trigonal planar");
    expect(shapeOf(4, 0)).toBe("tetrahedral");
    expect(shapeOf(3, 1)).toBe("trigonal pyramidal");
    expect(shapeOf(2, 2)).toBe("angular");
    expect(shapeOf(2, 1)).toBe("angular");
    expect(shapeOf(5, 0)).toBe("trigonal bipyramidal");
    expect(shapeOf(6, 0)).toBe("octahedral");
  });

  it("every molecule in the list gets the shape the SAG expects", () => {
    const shape = (id: string) => modelOf(moleculeById(id)).shape;
    expect(["co2", "becl2", "hcn"].map(shape)).toEqual(["linear", "linear", "linear"]);
    expect(["bf3", "ch2o"].map(shape)).toEqual(["trigonal planar", "trigonal planar"]);
    expect(["ch4", "ccl4", "ch3cl", "chcl3"].map(shape)).toEqual(Array(4).fill("tetrahedral"));
    expect(["nh3", "pcl3"].map(shape)).toEqual(["trigonal pyramidal", "trigonal pyramidal"]);
    expect(["h2o", "of2"].map(shape)).toEqual(["angular", "angular"]);
    expect(shape("pcl5")).toBe("trigonal bipyramidal");
    expect(shape("sf6")).toBe("octahedral");
    expect(MOLECULES).toHaveLength(15);
  });

  it("places the bonds at the bond angle", () => {
    const tet = directions(4, 0, 109.5).bonds;
    expect(angleBetween(tet[0], tet[1])).toBeCloseTo(109.47, 1);
    const nh3 = directions(3, 1, 107).bonds;
    expect(angleBetween(nh3[0], nh3[1])).toBeCloseTo(107, 6);
    const h2o = directions(2, 2, 104.5).bonds;
    expect(angleBetween(h2o[0], h2o[1])).toBeCloseTo(104.5, 6);
    const oct = directions(6, 0, 90).bonds;
    expect(angleBetween(oct[0], oct[2])).toBeCloseTo(90, 6);
  });

  it("built molecules: lone pairs only up to four pairs, and lone pairs squeeze the angle", () => {
    expect(maxLone(2)).toBe(2);
    expect(maxLone(4)).toBe(0);
    expect(idealAngle(3, 1)).toBe(107);
    expect(modelOfBuilt({ bonding: 2, lone: 2, polarBonds: true }).formula).toBe("AX_2E_2");
    expect(modelOfBuilt({ bonding: 5, lone: 3, polarBonds: false }).lonePairs).toBe(0);
  });
});

describe("polarity", () => {
  const polar = (id: string) => modelOf(moleculeById(id)).polar;
  it("symmetrical molecules with polar bonds are non-polar", () => {
    expect(["co2", "becl2", "bf3", "ccl4", "pcl5", "sf6"].map(polar)).toEqual(Array(6).fill(false));
  });
  it("unsymmetrical ones are polar", () => {
    expect(["hcn", "ch2o", "ch3cl", "chcl3", "nh3", "pcl3", "h2o", "of2"].map(polar)).toEqual(Array(8).fill(true));
  });
  it("methane is non-polar because its slightly polar C–H bonds (ΔEN 0,4) cancel", () => {
    const m = modelOf(moleculeById("ch4"));
    expect(m.polar).toBe(false);
    expect(m.bonds.every((b) => b.polar)).toBe(true);
    expect(m.atoms.map((a) => a.charge)).toEqual(["-", "+", "+", "+", "+"]);
    expect(polarityWords(m)).toBe("Non-polar: its bonds are polar, but the shape is symmetrical, so the bond dipoles cancel.");
  });
  it("the central atom's δ comes from its most polar bond: δ⁺ on the carbon of CH₃Cl, CHCl₃, CH₂O and HCN", () => {
    for (const id of ["ch3cl", "chcl3", "ch2o", "hcn"]) {
      const m = modelOf(moleculeById(id));
      expect(m.atoms.map((a) => a.element + a.charge).sort(), id).toEqual(m.atoms.map((a) => a.element + (["Cl", "O", "N"].includes(a.element) ? "-" : "+")).sort());
    }
  });
  it("δ⁺ and δ⁻ on the atoms of a polar bond", () => {
    const m = modelOf(moleculeById("h2o"));
    expect(m.atoms[0].charge).toBe("-");
    expect(m.atoms[1].charge).toBe("+");
  });
  it("the working ends with why", () => {
    const steps = memo(modelOf(moleculeById("ccl4")), moleculeById("ccl4"));
    expect(steps.map((s) => s.head)).toEqual(["The central atom", "Bonding pairs", "Lone pairs", "The shape", "Bond polarity", "The molecule"]);
    expect(steps[4].lines).toEqual(["C–Cl: ΔEN = 0,5, polar"]);
    expect(steps[5].lines[0]).toBe("Non-polar: its bonds are polar, but the shape is symmetrical, so the bond dipoles cancel.");
  });
});

describe("the settings", () => {
  it("cuts the lone pairs back to fit the bonds, and keeps a known molecule", async () => {
    const { validParams } = await import("./shapeStore");
    expect(validParams({ bonding: 4, lone: 2 }).lone).toBe(0);
    expect(validParams({ bonding: 2, lone: 2 }).lone).toBe(2);
    expect(validParams({ molecule: "xyz" }).molecule).toBe("ch4");
    expect(validParams({ mode: "build", bonding: 9 }).bonding).toBe(3);
  });
});

describe("the words for bonds that aren't single, and for two atoms", () => {
  const all = (id: string) => memo(modelOf(moleculeById(id)), moleculeById(id)).flatMap((s) => s.lines).join(" ");
  it("counts CO₂'s double bonds as groups of electrons, and water's as pairs", () => {
    expect(all("co2")).toContain("2 groups of electrons push");
    expect(all("h2o")).toContain("4 electron pairs push");
  });
  it("gives CH₃Cl's different atoms as the reason it is polar, and water's shape as its", () => {
    expect(polarityWords(modelOf(moleculeById("ch3cl")))).toBe("Polar: the atoms round the central atom aren't all the same, so the bond dipoles don't cancel.");
    expect(polarityWords(modelOf(moleculeById("h2o")))).toContain("the shape isn't symmetrical");
  });
  it("gives no bond angle for two atoms", () => {
    for (const lone of [0, 1, 3]) {
      const m = modelOfBuilt({ bonding: 1, lone, polarBonds: true });
      expect(m.angleText).toBe("none (one bond)");
      const words = memo(m, null).flatMap((s) => s.lines).join(" ");
      expect(words).not.toContain("°");
      expect(words).toContain("no bond angle");
      expect(words).toContain("its one bond is polar");
    }
  });
});

describe("one bond with lone pairs", () => {
  it("the lone pairs stand where the panel says the pairs are arranged", () => {
    const between = (a: number[], b: number[]) => (Math.acos(a.reduce((sum, v, i) => sum + v * b[i], 0) / (Math.hypot(...a) * Math.hypot(...b))) * 180) / Math.PI;
    for (const [lone, angle] of [[1, 180], [2, 120], [3, 109.5]]) {
      const d = directions(1, lone, 180);
      expect(d.lone).toHaveLength(lone);
      const all = [...d.bonds, ...d.lone];
      all.forEach((a, i) => all.slice(i + 1).forEach((b) => expect(Math.abs(between(a, b) - angle)).toBeLessThan(0.2)));
    }
  });
});
