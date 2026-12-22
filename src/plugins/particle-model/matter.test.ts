import { describe, expect, it } from "vitest";
import { MASS, SUBSTANCES, boils, createRun, deg, energyAt, energyText, phaseName, setHeater, stages, stateAt, stepRun } from "./matter";

const water = SUBSTANCES.water;

describe("the heating curve", () => {
  it("warms the solid, melts it at the melting point, warms the liquid, boils it, then warms the gas", () => {
    const st = stages(water);
    // Q = mcΔT and Q = mL, with m = 0,1 kg.
    expect(st.warmSolid).toBeCloseTo(MASS * 2100 * 20, 6);
    expect(st.melt - st.warmSolid).toBeCloseTo(MASS * 334e3, 6);
    expect(st.warmLiquid - st.melt).toBeCloseTo(MASS * 4200 * 100, 6);
    expect(st.boil - st.warmLiquid).toBeCloseTo(MASS * 2260e3, 6);
    expect(st.top - st.boil).toBeCloseTo(MASS * 2000 * 20, 6);
    expect(stateAt(water, 0)).toMatchObject({ T: -20, phase: "solid", melted: 0 });
    expect(stateAt(water, st.warmSolid / 2).T).toBeCloseTo(-10, 6);
    expect(stateAt(water, (st.warmSolid + st.melt) / 2)).toMatchObject({ T: 0, phase: "melting", melted: 0.5 });
    expect(stateAt(water, (st.melt + st.warmLiquid) / 2)).toMatchObject({ T: 50, phase: "liquid", melted: 1, boiled: 0 });
    expect(stateAt(water, (st.warmLiquid + st.boil) / 2)).toMatchObject({ T: 100, phase: "boiling", boiled: 0.5 });
    expect(stateAt(water, st.top)).toMatchObject({ T: 120, phase: "gas", boiled: 1 });
  });

  it("boils for about seven times as long as it melts (water's latent heats)", () => {
    const st = stages(water);
    expect((st.boil - st.warmLiquid) / (st.melt - st.warmSolid)).toBeCloseTo(2260 / 334, 6);
  });

  it("stearic acid doesn't boil in the range shown; ethanol melts and boils far below water", () => {
    expect(boils(SUBSTANCES.stearic)).toBe(false);
    const s = SUBSTANCES.stearic;
    expect(stateAt(s, stages(s).top)).toMatchObject({ T: 100, phase: "liquid", boiled: 0 });
    expect(boils(SUBSTANCES.ethanol)).toBe(true);
    expect(stateAt(SUBSTANCES.ethanol, energyAt(SUBSTANCES.ethanol, 25)).phase).toBe("liquid");
  });

  it("energyAt undoes stateAt on the warming stretches", () => {
    for (const T of [-15, -1, 1, 50, 99, 101, 115]) expect(stateAt(water, energyAt(water, T)).T).toBeCloseTo(T, 6);
  });
});

describe("a run", () => {
  it("at the heater's steady power, sits at 0 °C while melting for m·L/P seconds", () => {
    const run = createRun("water");
    const st = stages(water);
    const meltStart = st.warmSolid / water.power;
    const meltTime = (MASS * water.lf) / water.power;
    stepRun(run, meltStart + 1);
    expect(stateAt(water, run.E).T).toBe(0);
    stepRun(run, meltTime - 2);
    expect(stateAt(water, run.E)).toMatchObject({ T: 0, phase: "melting" });
    stepRun(run, 2);
    expect(stateAt(water, run.E).phase).toBe("liquid");
    expect(run.history.some((h) => h[2] === "melting" && h[1] === 0)).toBe(true);
  });

  it("switches the heater off at the top of the range", () => {
    const run = createRun("water");
    stepRun(run, stages(water).top / water.power + 5);
    expect(run.heater).toBe("off");
    expect(run.stopped).toContain("120 °C");
    expect(stateAt(water, run.E).T).toBeCloseTo(120, 6);
  });

  it("stops its clock once it is over, until the heater is set again", () => {
    const run = createRun("water");
    stepRun(run, stages(water).top / water.power + 5);
    // Heating water is over after 10,3 minutes; a class reads the graph for a while after that.
    const end = run.t;
    expect(end / 60).toBeCloseTo(10.3, 1);
    const points = run.history.length;
    stepRun(run, 1800);
    expect(run.t).toBe(end);
    expect(run.history).toHaveLength(points);
    // Cooling it again carries on from there.
    setHeater(run, "cool");
    stepRun(run, 60);
    expect(run.t).toBeCloseTo(end + 60, 6);
    expect(stateAt(water, run.E).T).toBeLessThan(120);
  });

  it("cooling mirrors heating: condensing at 100 °C, then freezing at 0 °C", () => {
    const run = createRun("water", "top");
    expect(run.heater).toBe("cool");
    const st = stages(water);
    stepRun(run, (st.top - (st.warmLiquid + st.boil) / 2) / water.power);
    expect(stateAt(water, run.E)).toMatchObject({ T: 100, phase: "boiling" });
    expect(phaseName("boiling", run.heater)).toBe("condensing");
    // On to the middle of the freezing plateau.
    stepRun(run, (run.E - (st.warmSolid + st.melt) / 2) / water.power);
    expect(stateAt(water, run.E)).toMatchObject({ T: 0, phase: "melting" });
    expect(phaseName(stateAt(water, run.E).phase, run.heater)).toBe("freezing");
    setHeater(run, "off");
    expect(phaseName("melting", run.heater)).toBe("solid and liquid");
  });

  it("explains where the energy goes, with a proper minus sign", () => {
    expect(energyText(water, stateAt(water, 4500), "heat")).toContain("stays at 0 °C");
    expect(energyText(SUBSTANCES.ethanol, stateAt(SUBSTANCES.ethanol, 3000), "heat")).toContain("−114 °C");
    expect(deg(-0.4)).toBe("0");
    expect(deg(-114)).toBe("−114");
  });
});
