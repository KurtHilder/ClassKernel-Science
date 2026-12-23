// What the page says about the pulses on the rope.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { Pulse, WaveParams } from "./waveModel";
import { DEFAULT_PARAMS } from "./waveStore";

/** The page with these settings and these pulses on the rope. */
async function page(patch: Partial<WaveParams>, pulses: Pulse[] = []) {
  const params = { ...DEFAULT_PARAMS, ...patch };
  vi.resetModules();
  vi.stubGlobal("localStorage", { getItem: (k: string) => (k === "classkernel.wave-machine.params" ? JSON.stringify(params) : null), setItem: () => undefined });
  vi.doMock("./waveModel", async (original) => ({ ...(await original<typeof import("./waveModel")>()), startState: () => ({ t: 1, phase: 0, front: 0, pulses: pulses.map((q) => ({ ...q })) }) }));
  const { default: Tool } = await import("./WaveMachine");
  const html = renderToStaticMarkup(createElement(Tool)).replace(/&#x27;/g, "'");
  const plain = (s: string) => s.replace(/<[^>]+>/g, "");
  const readouts = Object.fromEntries([...html.matchAll(/sim-readout-label">(.*?)<\/span><span class="sim-readout-value">(.*?)<\/span>/g)].map((m) => [plain(m[1]), plain(m[2])]));
  return { now: plain(/<p class="sim-now">(.*?)<\/p>/.exec(html)![1]), readouts, html: plain(html) };
}

const left = (c: number, amp = 0.5): Pulse => ({ c, dir: 1, amp });
const right = (c: number, amp = 0.3): Pulse => ({ c, dir: -1, amp });

describe("what the page says about pulses", () => {
  const says = async (pulses: Pulse[], patch: Partial<WaveParams> = {}) => (await page({ mode: "pulses", ...patch }, pulses)).now;
  const ONE = "The pulse travels along the rope at a steady speed, keeping its shape. Send one from the other end to see them meet.";
  const PASSED = "The pulses have passed through each other: each carries on unchanged, as if the other hadn't been there.";
  const COMING = "The pulses travel towards each other at the same speed, each keeping its shape.";

  it("talks of one pulse, two coming, and two that have crossed", async () => {
    expect(await says([])).toBe("Send a pulse from each end, and watch what happens when they meet.");
    expect(await says([left(3)])).toBe(ONE);
    expect(await says([right(3)])).toBe(ONE);
    expect(await says([left(2), right(8)])).toBe(COMING);
    expect(await says([left(8), right(2)])).toBe(PASSED);
  });
  it("never says two pulses going the same way come towards each other", async () => {
    expect(await says([left(2), left(6)])).toBe("The pulses travel the same way along the rope at the same speed, so they never meet. Send one from the other end to see them meet.");
  });
  it("calls it no interference when a pulse has no height", async () => {
    const flat = await says([left(5, 0), right(5.5)], { left: 0 });
    expect(flat).toBe("The pulses overlap: the rope's displacement is the sum of theirs. Exactly on top of each other, 0 + (0,3) = 0,3 m: one of them has no height, so the other is unchanged.");
    expect(await says([left(5), right(5.5)])).toContain("constructive interference");
    expect(await says([left(5), right(5.5, -0.3)], { right: -0.3 })).toContain("destructive interference");
  });
});

describe("what the page says about a reflection", () => {
  const back = [left(12)];
  it("turns the words round for a trough", async () => {
    expect((await page({ mode: "reflection", left: -0.5 }, back)).now).toBe("At the fixed end the pulse pulled down on the wall, and the wall pulled up on the rope: it comes back inverted.");
    expect((await page({ mode: "reflection", left: -0.5, end: "free" }, back)).now).toBe("At the free end the ring flicked down the pole and back: the pulse comes back the same way up.");
    expect((await page({ mode: "reflection", left: 0.5 }, back)).now).toBe("At the fixed end the pulse pulled up on the wall, and the wall pulled down on the rope: it comes back inverted.");
    expect((await page({ mode: "reflection", left: 0.5, end: "free" }, back)).now).toBe("At the free end the ring flicked up the pole and back: the pulse comes back the same way up.");
    expect((await page({ mode: "reflection", left: -0.5, end: "free" })).readouts["The reflected pulse"]).toBe("the same way up");
    expect((await page({ mode: "reflection", left: 0.5, end: "free" })).readouts["The reflected pulse"]).toBe("upright");
  });
});
