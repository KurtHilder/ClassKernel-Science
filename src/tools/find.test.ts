import { describe, expect, it } from "vitest";
import { webToolGroups } from "../plugins/registry";
import { findTools, fold } from "./find";

const ids = (query: string) => findTools(webToolGroups(), query).flatMap((g) => g.tools.map((t) => t.id));

describe("finding a tool on the front page", () => {
  it("gives every group back when nothing is typed", () => {
    expect(findTools(webToolGroups(), "  ")).toEqual(webToolGroups());
  });

  it("finds a tool by what it is about, not only by its name", () => {
    expect(ids("pH")).toContain("ph-curves");
    expect(ids("Nernst")).toEqual(["galvanic-cells"]);
    expect(ids("momentum")).toContain("collisions");
    expect(ids("projectile")).toContain("trampoline");
    expect(ids("free fall")).toContain("trampoline");
    expect(ids("periodic table")).toContain("periodic-table");
    expect(ids("too loud")).toEqual(["noise-meter"]);
    expect(ids("Lenz")).toContain("faradays-law");
    expect(ids("galvanometer")).toContain("faradays-law");
  });

  it("needs every word, in any order and any case", () => {
    expect(ids("CELL galvanic")).toEqual(["galvanic-cells"]);
    expect(ids("galvanic noise")).toEqual([]);
  });

  it("finds a whole group by its name", () => {
    const physics = findTools(webToolGroups(), "physics");
    expect(physics.map((g) => g.id)).toContain("physics");
    expect(physics.find((g) => g.id === "physics")?.tools.length).toBe(webToolGroups().find((g) => g.id === "physics")?.tools.length);
  });

  it("drops the groups with nothing left", () => {
    const groups = findTools(webToolGroups(), "stopwatch");
    expect(groups.map((g) => g.id)).toEqual(["classroom"]);
    expect(groups[0].tools.map((t) => t.id)).toEqual(["stopwatch"]);
  });

  it("reads subscripts, superscripts and degrees as plain letters and digits", () => {
    expect(fold("Eₖ(max)")).toBe("ek(max)");
    expect(fold("m·s⁻²")).toContain("2");
    expect(fold("E°cell")).toBe("e0cell");
    expect(ids("Ek max")).toContain("photoelectric-effect");
  });
});
