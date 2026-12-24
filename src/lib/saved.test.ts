import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EXAMPLES as COLLISIONS } from "../plugins/collisions/collisions";
import { EXAMPLES as SLOPES } from "../plugins/slope/examples";
import { STEPS } from "../plugins/shared/timeSteps";

/** This computer's storage, with what it holds and how often it was written. */
let held: Record<string, string>;
let writes: string[];

beforeEach(() => {
  held = {};
  writes = [];
  vi.resetModules();
  vi.useFakeTimers();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => held[key] ?? null,
    setItem: (key: string, text: string) => {
      held[key] = text;
      writes.push(key);
    },
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("remembering settings", () => {
  it("writes once, 0,3 s after the last of many changes, and each setting on its own", async () => {
    const { remember, saved } = await import("./saved");
    for (let i = 1; i <= 60; i++) {
      remember("a", { x: i });
      vi.advanceTimersByTime(17);
    }
    remember("b", [1]);
    expect(writes).toEqual([]);
    expect(saved("a")).toEqual({ x: 60 }); // not written yet, but known
    vi.advanceTimersByTime(300);
    expect(writes).toEqual(["a", "b"]);
    expect(held).toEqual({ a: '{"x":60}', b: "[1]" });
    vi.advanceTimersByTime(5000);
    expect(writes).toHaveLength(2);
  });

  it("writes at once when the page is left or put away", async () => {
    const page = Object.assign(new EventTarget(), { visibilityState: "visible" });
    const win = new EventTarget();
    vi.stubGlobal("window", win);
    vi.stubGlobal("document", page);
    const { remember } = await import("./saved");
    remember("a", 1);
    win.dispatchEvent(new Event("pagehide"));
    expect(held).toEqual({ a: "1" });
    remember("a", 2);
    page.dispatchEvent(new Event("visibilitychange"));
    expect(held).toEqual({ a: "1" });
    page.visibilityState = "hidden";
    page.dispatchEvent(new Event("visibilitychange"));
    expect(held).toEqual({ a: "2" });
  });

  it("works where the browser keeps nothing", async () => {
    vi.stubGlobal("localStorage", undefined);
    const { loadSaved, remember, saved } = await import("./saved");
    remember("a", 1);
    vi.advanceTimersByTime(300);
    expect(saved("a")).toBeNull();
    expect(loadSaved("a", { x: 1 })).toEqual({ x: 1 });
  });
});

describe("loading settings", () => {
  const start = { n: 5, on: true, name: "a", list: ["x"] };

  it.each([
    ["nothing", undefined],
    ["not JSON", "{n:"],
    ["another kind of thing", "[3]"],
    ["null", "null"],
    ["other types", '{"n":"7","on":1,"name":null,"list":{"0":"y"},"more":1}'],
    ["a number that is none", '{"n":1e999}'],
  ])("%s gives the start's", async (_, text) => {
    if (text) held.key = text;
    const { loadSaved } = await import("./saved");
    expect(loadSaved("key", start)).toEqual(start);
  });

  it("keeps what is right beside what is wrong, by the checks", async () => {
    held.key = '{"n":-1,"on":false,"name":"b","list":["y"]}';
    const { between, loadSaved, oneOf } = await import("./saved");
    expect(loadSaved("key", start, { n: between(0, 10), name: oneOf(["a", "b"]) })).toEqual({ n: 5, on: false, name: "b", list: ["y"] });
  });
});

/** Every tool whose settings are read with `loadSaved`: its keys, and its settings now. */
const TOOLS: Array<[tool: string, params: string, options: string, load: () => Promise<{ params: object; options?: object }>]> = [
  ["Trampoline", "classkernel.trampoline.params", "classkernel.trampoline.options", async () => (await import("../plugins/trampoline/trampolineStore")).useTrampoline.getState()],
  ["AC Generator", "classkernel.generator.params", "classkernel.generator.options", async () => (await import("../plugins/generator/generatorStore")).useGenerator.getState()],
  ["Photoelectric Effect", "classkernel.photoelectric.params", "classkernel.photoelectric.options", async () => (await import("../plugins/photoelectric/photonStore")).usePhotons.getState()],
  ["Collision Theory", "classkernel.reactionRates.params", "classkernel.reactionRates.options", async () => (await import("../plugins/reaction-rates/rateStore")).useRates.getState()],
  ["Chemical Equilibrium", "classkernel.equilibrium.params", "classkernel.equilibrium.options", async () => (await import("../plugins/equilibrium/equilibriumStore")).useEquilibrium.getState()],
  ["Inclined Plane", "classkernel.slope.params", "classkernel.slope.options", async () => (await import("../plugins/slope/slopeStore")).useSlope.getState()],
  ["Collisions", "classkernel.collisions.params", "classkernel.collisions.options", async () => (await import("../plugins/collisions/collisionStore")).useCollisions.getState()],
  ["Faraday's Law", "classkernel.induction.params", "", async () => (await import("../plugins/induction/inductionStore")).useInduction.getState()],
];

describe("damaged settings, or another version's", () => {
  /** The same settings with every number (or every choice) changed. */
  const spoil = (o: object, number: number, choice: string) =>
    JSON.stringify(Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v === "number" ? number : typeof v === "string" ? choice : v])));

  for (const [tool, params, options, load] of TOOLS)
    it(`${tool} opens with its own settings, never with values that its boxes don't allow`, async () => {
      const own = await load();
      const start = structuredClone({ params: own.params, options: own.options });
      for (const [number, choice] of [[-1e9, "nonsense"], [1e9, ""], [-1e9, "constructor"]] as const) {
        vi.resetModules();
        held = { [params]: spoil(start.params, number, choice), [options]: spoil(start.options ?? {}, number, choice) };
        const now = await load();
        // Faraday's Law and its height and frequency: the nearest that the box allows.
        const near = tool === "Faraday's Law" ? { height: number < 0 ? 0 : 0.3, frequency: number < 0 ? 0.2 : 2 } : {};
        expect({ params: now.params, options: now.options }).toEqual({ params: { ...start.params, ...near }, options: start.options });
      }
    });

  it("a bounce of −5 m, which froze Trampoline, is 1,2 m again", async () => {
    held["classkernel.trampoline.params"] = '{"bounceHeight":-5,"childMass":40}';
    const { useTrampoline } = await import("../plugins/trampoline/trampolineStore");
    expect(useTrampoline.getState().params).toMatchObject({ bounceHeight: 1.2, childMass: 40 });
  });

  it("the Clock's saved zone and face", async () => {
    const { isValidTimeZone } = await import("./time");
    expect([isValidTimeZone("Africa/Johannesburg"), isValidTimeZone("Africa/Nowhere")]).toEqual([true, false]);
  });
});

describe("every example and choice is still there after a reload", () => {
  const same = async (key: string, params: object, load: () => Promise<{ params: object }>) => {
    vi.resetModules();
    held = { [key]: JSON.stringify(params) };
    expect((await load()).params).toEqual(params);
  };

  it("Inclined Plane's and Collisions' examples", async () => {
    for (const e of SLOPES) await same("classkernel.slope.params", e.params, TOOLS[5][3]);
    for (const e of COLLISIONS) await same("classkernel.collisions.params", e.params, TOOLS[6][3]);
  });

  it("the ends of the light's wavelength and frequency", async () => {
    const [, key, , load] = TOOLS[2];
    const { DEFAULT_PARAMS } = await import("../plugins/photoelectric/photonStore");
    const { frequencyOf } = await import("../plugins/photoelectric/photons");
    for (const frequency of [frequencyOf(100), frequencyOf(1000), 3e14, 30e14]) await same(key, { ...DEFAULT_PARAMS, frequency }, load);
  });

  it("every step of the step buttons", async () => {
    for (const step of STEPS) {
      vi.resetModules();
      held = { "classkernel.collisions.options": JSON.stringify({ step }) };
      expect((await TOOLS[6][3]()).options).toMatchObject({ step });
    }
  });
});
