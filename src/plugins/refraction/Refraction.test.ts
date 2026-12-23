// The sentence and the readouts as the page writes them.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { drawScene, PRISM, prismRay } from "./drawing";
import { COLOURS, prismIndex, traceThrough } from "./optics";
import { DEFAULT_PARAMS, RefractionParams } from "./refractionStore";

async function page(patch: Partial<RefractionParams>) {
  const params = { ...DEFAULT_PARAMS, ...patch };
  vi.resetModules();
  vi.stubGlobal("localStorage", { getItem: (k: string) => (k === "classkernel.refraction.params" ? JSON.stringify(params) : null), setItem: () => undefined });
  const { default: Tool } = await import("./Refraction");
  const html = renderToStaticMarkup(createElement(Tool)).replace(/<\/?su[bp]>/g, "_").replace(/&#x27;/g, "'");
  const plain = (s: string) => s.replace(/<[^>]+>/g, "").replace(/_/g, "");
  const now = plain(/<p class="sim-now">(.*?)<\/p>/.exec(html)![1]);
  const readouts = Object.fromEntries([...html.matchAll(/sim-readout-label">(.*?)<\/span><span class="sim-readout-value">(.*?)<\/span>/g)].map((m) => [plain(m[1]), plain(m[2])]));
  return { now, readouts, html: plain(html) };
}

const comma = (x: string) => Number(x.replace(",", ".").replace("°", ""));

describe("the prism's numbers", () => {
  it("are the real ones, whether or not the spread is drawn bigger", async () => {
    for (const spread of [true, false]) {
      const { readouts, now, html } = await page({ setup: "prism", incidence: 50, spread });
      expect([readouts["Red deviated by"], readouts["Violet deviated by"], readouts["Spread"]]).toEqual(["38,3°", "39,8°", "1,5°"]);
      expect(now).toContain("Violet is deviated most (39,8°), red least (38,3°): a spectrum.");
      expect(html).toContain("violet (410 nm): n = 1,53, refracted at 30,1° into the glass");
    }
    expect((await page({ setup: "prism", incidence: 50, light: "violet" })).readouts["Deviation of violet"]).toBe("39,8°");
  });
});

describe("the prism's spread", () => {
  it("is the difference of the two deviations as they are shown", async () => {
    for (let incidence = 33; incidence <= 85; incidence++) {
      const { readouts } = await page({ setup: "prism", incidence });
      expect([incidence, comma(readouts["Spread"])]).toEqual([incidence, Number((comma(readouts["Violet deviated by"]) - comma(readouts["Red deviated by"])).toFixed(1))]);
    }
  });
});

describe("the prism at small angles of incidence", () => {
  const ALL = "At this angle all the light is totally internally reflected at the prism's second face: it leaves through the bottom without a spectrum.";
  const SOME = "At this angle some colours are totally internally reflected at the second face and leave through the bottom; the others go straight out.";
  /** How much of what is drawn is totally internally reflected. */
  const drawn = (incidence: number, spread: number) => {
    const { start, dir } = prismRay(incidence);
    const n = COLOURS.filter((c) => traceThrough(PRISM, prismIndex(c.nm, spread), start, dir).tir).length;
    return n === 0 ? "none" : n === 7 ? "all" : "some";
  };

  it("never calls reflected light a spectrum, and the words fit the picture", async () => {
    const seen = new Set<string>();
    for (const spread of [true, false])
      for (let incidence = 20; incidence <= 40; incidence++) {
        const { now, readouts } = await page({ setup: "prism", incidence, spread });
        const red = comma(readouts["Red deviated by"]);
        const violet = comma(readouts["Violet deviated by"]);
        // In real glass: a reflected colour leaves deviated far more than 90°.
        const real = red > 90 && violet > 90 ? "all" : violet > 90 ? "some" : "none";
        const picture = drawn(incidence, spread ? 4 : 1);
        seen.add(`${real}/${picture}`);
        if (now.includes("): a spectrum.")) {
          expect(real).toBe("none");
          expect(violet).toBeGreaterThan(red);
        }
        if (real === picture) expect(now === ALL ? "all" : now === SOME ? "some" : now.startsWith("White light enters") ? "none" : now).toBe(real);
        else expect(now).toMatch(/^The spread is drawn 4 times bigger than it really is, so in the picture .*\. In real glass /);
      }
    expect([...seen].sort()).toEqual(["all/all", "all/some", "none/none", "none/some", "some/some"]);
  });

  it("says where one colour goes when it is reflected", async () => {
    expect((await page({ setup: "prism", incidence: 25, light: "red" })).now).toMatch(/^At this angle the red ray is totally internally reflected at the prism's second face: it leaves through the bottom, deviated by /);
    expect((await page({ setup: "prism", incidence: 31, light: "violet" })).now).toMatch(/in the picture the violet ray is totally internally reflected at the second face\. In real glass it leaves through the second face, deviated by /);
    expect((await page({ setup: "prism", incidence: 28, light: "red" })).now).toMatch(/in the picture the red ray leaves through the second face\. In real glass it is totally internally reflected there/);
  });

  it("notes the bigger spread on the picture for one colour too", async () => {
    const words: string[] = [];
    const ctx = new Proxy({ fillText: (s: string) => words.push(s), measureText: () => ({ width: 8 }) } as Record<string | symbol, unknown>, { get: (c, k) => (k in c ? c[k] : () => undefined) });
    for (const light of ["white", "red", "violet"]) {
      words.length = 0;
      drawScene(ctx as unknown as CanvasRenderingContext2D, { ...DEFAULT_PARAMS, setup: "prism", light, spread: true }, { screen: true, question: false });
      expect(words).toContain("The colours' spread is drawn 4 times bigger than it really is");
    }
  });
});

describe("at 0°, and with nothing to refract", () => {
  it("says the light goes straight on", async () => {
    expect((await page({ angle: 0 })).now).toBe("Going from air into glass, the light slows down but goes straight on, along the normal: θ2 = 0°. A little of it reflects at the same angle as it arrived.");
    expect((await page({ angle: 0, top: "glass", bottom: "air" })).now).toContain("the light speeds up but goes straight on, along the normal: θ2 = 0°.");
    expect((await page({ angle: 0, top: "water", bottom: "water" })).now).toBe("Going from water into water, the light doesn't change speed and goes straight on, along the normal: θ2 = 0°.");
    expect((await page({ angle: 40, top: "water", bottom: "water" })).now).toBe("Going from water into water, the light doesn't change speed, so it doesn't bend: θ2 = 40°.");
  });
  it("says so for the block too, both ways round", async () => {
    expect((await page({ setup: "block", blockAngle: 0 })).now).toBe("The ray enters the flat face at 0° and goes straight through, without bending. Read both angles off the protractor for each angle of incidence.");
    expect((await page({ setup: "block", way: "curved", blockAngle: 0 })).now).toBe("Inside the glass the light meets the flat face at 0° and goes straight through into the air. Turn it towards 41,8°, the critical angle, and the refracted ray swings round to skim the face.");
  });
  it("says the fibre's light never meets the wall, in the sentence, the readout and the working", async () => {
    for (const cladding of [1.3, 1.6]) {
      const { now, readouts, html } = await page({ setup: "fibre", entry: 0, core: 1.5, cladding });
      expect(now).toBe("The light goes straight along the axis and never meets the wall.");
      expect(readouts["The light"]).toBe("kept in");
      expect(readouts["Angle at the wall, θ"]).toBe("—");
      expect(html).not.toContain("meets the wall at 90°");
      expect(html).not.toContain("every time");
      expect(html).not.toContain("the light leaks out.");
    }
  });
});
