import { describe, expect, it } from "vitest";
import { drawBoard, toPx } from "./drawing";
import { GridSetup, preset } from "./fields";

/** How wide each letter is taken to be, in scene pixels. */
const WIDTH = 8;

/** The words the board writes, a subscript as its own piece: "F", "2" for F₂. */
function written(setup: GridSetup) {
  const out: Array<{ s: string; x: number; y: number }> = [];
  const canvas: Record<string | symbol, unknown> = {
    measureText: (s: string) => ({ width: WIDTH * s.length }),
    fillText: (s: string, x: number, y: number) => out.push({ s, x, y }),
  };
  const ctx = new Proxy(canvas, { get: (c, key) => (key in c ? c[key] : () => undefined) }) as unknown as CanvasRenderingContext2D;
  drawBoard(ctx, setup, [], { screen: true, lines: false, vectors: true, distances: false, question: false, chargeUnit: "μC" });
  return out;
}

/** The labels of the arrows, such as "F_2", and where each is: from x to right, at the height y. */
const arrowLabels = (setup: GridSetup, sym: string) => {
  const all = written(setup);
  return all.flatMap(({ s, x, y }, i) => {
    if (s !== sym) return [];
    const sub = all[i + 1];
    return [{ name: `${sym}_${sub.s}`, x, y, right: sub.x + WIDTH * sub.s.length }];
  });
};

/** A preset with these charges, in μC. */
const charged = (id: "line" | "right" | "unlike", ...charges: number[]): GridSetup => {
  const setup = preset(id) as GridSetup;
  return { ...setup, bodies: setup.bodies.map((b, i) => ({ ...b, amount: charges[i] * 1e-6 })) };
};

describe("a force or field of 0", () => {
  // Both presets have the force on Q₂, from Q₁ and Q₃: in a line, and at a right angle.
  it.each(["line", "right"] as const)("%s: has no label, and the others keep their numbers", (id) => {
    const names = (...charges: number[]) => arrowLabels(charged(id, ...charges), "F").map((l) => l.name);
    expect(names(2, -1, 3)).toEqual(["F_1", "F_2", "F_net"]);
    expect(names(0, -1, 3)).toEqual(["F_2", "F_net"]);
    expect(names(2, -1, 0)).toEqual(["F_1", "F_net"]);
    // Q₂ itself has no charge: no force on it at all.
    expect(names(2, 0, 3)).toEqual([]);
  });

  it("leaves the only other force beside the net, with its label clear of the net's", () => {
    // Along a line, above it; on an upright line, to the left of it.
    const [f2, net] = arrowLabels(charged("line", 0, -1, 3), "F");
    expect(net.y - f2.y).toBeGreaterThan(10);
    const [up2, upNet] = arrowLabels(charged("right", 0, 2, -4), "F");
    expect(up2.right).toBeLessThan(upNet.x);
  });

  it("is the same for the field at P, where a label beside its arrow stays off the net", () => {
    const [e2, net] = arrowLabels(charged("unlike", 0, -2), "E");
    expect([e2.name, net.name]).toEqual(["E_2", "E_net"]);
    // The net's arrow is at P's height, 5 squares down the board.
    expect(toPx({ x: 0, y: 5 }).y - e2.y).toBeGreaterThan(25);
  });
});
