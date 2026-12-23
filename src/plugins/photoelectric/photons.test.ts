import { describe, expect, it } from "vitest";
import {
  ELEMENTS,
  EV,
  FILAMENT_LAMP,
  H,
  METALS,
  allTransitions,
  band,
  colourName,
  electronsPerSecond,
  emission,
  filamentBrightness,
  fractionCollected,
  frequencyOf,
  photocurrent,
  stoppingVoltage,
  thresholdFrequency,
  thresholdWavelength,
  transition,
  currentEquals,
  microamps,
  spectrumColour,
  wavelengthColour,
  wavelengthOf,
} from "./photons";
import { photoMemo } from "./memo";

describe("light", () => {
  it("f = c/λ and back, with c = 3 × 10⁸ m·s⁻¹", () => {
    expect(frequencyOf(500)).toBeCloseTo(6e14, -8);
    expect(wavelengthOf(6e14)).toBeCloseTo(500, 9);
    expect(wavelengthOf(frequencyOf(437))).toBeCloseTo(437, 9);
  });

  it("names the band and the colour (visible 400–700 nm)", () => {
    expect(band(350)).toBe("ultraviolet");
    expect(band(400)).toBe("visible");
    expect(band(701)).toBe("infrared");
    expect(colourName(650)).toBe("red");
    expect(colourName(530)).toBe("green");
    expect(colourName(470)).toBe("blue");
    expect(colourName(250)).toBe("ultraviolet");
  });

  it("keeps 400 and 700 nm visible after the trip through the frequency and back", () => {
    for (let nm = 100; nm <= 1000; nm++) {
      const back = wavelengthOf(frequencyOf(nm));
      expect([nm, band(back), colourName(back)]).toEqual([nm, band(nm), colourName(nm)]);
    }
    expect(colourName(wavelengthOf(frequencyOf(700)))).toBe("red");
  });

  it("draws red light red, green light green and UV as a grey", () => {
    const rgb = (s: string) => s.match(/\d+/g)!.map(Number);
    const [r1, g1, b1] = rgb(wavelengthColour(650));
    expect(r1).toBeGreaterThan(200);
    expect(g1).toBeLessThan(40);
    expect(b1).toBe(0);
    const [r2, g2, b2] = rgb(wavelengthColour(530));
    expect(g2).toBeGreaterThan(200);
    expect(g2).toBeGreaterThan(r2);
    expect(g2).toBeGreaterThan(b2);
    expect(wavelengthColour(200)).toBe("#9e8fb8");
  });
});

describe("the photoelectric effect", () => {
  it("works the 2022 memo's way: 450 nm on W₀ = 3,40 × 10⁻¹⁹ J leaves Eₖ(max) = 1 × 10⁻¹⁹ J", () => {
    // (6,6 × 10⁻³⁴)(3 × 10⁸)/(450 × 10⁻⁹) = 3,40 × 10⁻¹⁹ + Eₖ(max)
    const e = emission(frequencyOf(450), 3.4e-19 / EV);
    expect(e.energy).toBeCloseTo(4.4e-19, 30);
    expect(e.emitted).toBe(true);
    expect(e.ekMax).toBeCloseTo(1.0e-19, 30);
  });

  it("E = W₀ + Eₖ(max), and v_max from Eₖ(max) = ½mv² with mₑ = 9,1 × 10⁻³¹ kg", () => {
    // 420 nm on W₀ = 2,3 eV: ½(9,1 × 10⁻³¹)v² = 4,71 × 10⁻¹⁹ − 3,68 × 10⁻¹⁹.
    const e = emission(frequencyOf(420), 2.3);
    expect(e.energy).toBeCloseTo(4.714e-19, 22);
    expect(e.workFunction).toBeCloseTo(3.68e-19, 30);
    expect(e.energy).toBeCloseTo(e.workFunction + e.ekMax, 30);
    expect(0.5 * 9.1e-31 * e.vMax ** 2).toBeCloseTo(e.ekMax, 30);
    expect(e.vMax).toBeCloseTo(4.77e5, -3);
  });

  it("below the threshold frequency nothing is emitted, however intense the light", () => {
    const zinc = METALS.find((m) => m.id === "zinc")!;
    const f0 = thresholdFrequency(zinc.workFunction);
    expect(f0).toBeCloseTo((4.3 * 1.6e-19) / 6.6e-34, -6);
    const below = emission(f0 * 0.98, zinc.workFunction);
    expect(below.emitted).toBe(false);
    expect(below.ekMax).toBe(0);
    expect(below.vMax).toBe(0);
    expect(electronsPerSecond(100, below)).toBe(0);
    expect(photocurrent(100, below)).toBe(0);
    // At the threshold itself: emitted, with nothing to spare.
    const at = emission(f0, zinc.workFunction);
    expect(at.emitted).toBe(true);
    expect(at.ekMax).toBeCloseTo(0, 30);
  });

  it("leaves nothing over exactly at the threshold, whatever the work function", () => {
    for (let k = 10; k <= 70; k++) {
      const e = emission(thresholdFrequency(k / 10), k / 10);
      expect([k / 10, e.emitted, e.ekMax, e.vMax, stoppingVoltage(e)]).toEqual([k / 10, true, 0, 0, 0]);
    }
  });

  it("λ₀ is the longest wavelength that still ejects electrons", () => {
    const l0 = thresholdWavelength(2.3);
    expect(emission(frequencyOf(l0 - 1), 2.3).emitted).toBe(true);
    expect(emission(frequencyOf(l0 + 1), 2.3).emitted).toBe(false);
  });

  it("intensity changes how many electrons a second, not their Eₖ(max)", () => {
    const e = emission(frequencyOf(300), 2.1);
    expect(electronsPerSecond(50, e)).toBeCloseTo(electronsPerSecond(100, e) / 2, 0);
    // 100 % is 10 µA.
    expect(photocurrent(100, e)).toBeCloseTo(10e-6, 12);
  });

  it("the Eₖ(max)–f line has gradient h and meets the axes at f₀ and −W₀ for every metal", () => {
    for (const m of METALS) {
      const f1 = thresholdFrequency(m.workFunction) * 1.2;
      const f2 = f1 * 1.5;
      const e1 = emission(f1, m.workFunction).ekMax;
      const e2 = emission(f2, m.workFunction).ekMax;
      expect((e2 - e1) / (f2 - f1)).toBeCloseTo(H, 40);
      // Extended back to f = 0, the line gives −W₀.
      expect(e1 - H * f1).toBeCloseTo(-m.workFunction * EV, 30);
    }
  });

  it("the metals are in order of work function, all distinct", () => {
    const w = METALS.map((m) => m.workFunction);
    expect([...w].sort((a, b) => a - b)).toEqual(w);
    expect(new Set(w).size).toBe(w.length);
  });
});

describe("emission spectra", () => {
  it("n = 3 → n = 2 gives the red Balmer line: ΔE = 1,89 eV, λ ≈ 655 nm with the data sheet's h", () => {
    const t = transition(3, 2);
    expect(t.energyEv).toBeCloseTo(1.89, 10);
    expect(t.energyJ).toBeCloseTo(3.024e-19, 30);
    expect(t.wavelength).toBeCloseTo(654.8, 0);
    expect(colourName(t.wavelength)).toBe("red");
  });

  it("matches the memo: [−3,4 − (−13,6)](1,6 × 10⁻¹⁹)/(6,6 × 10⁻³⁴) = 2,47 × 10¹⁵ Hz", () => {
    expect(transition(2, 1).frequency).toBeCloseTo(2.473e15, -12);
    expect(band(transition(2, 1).wavelength)).toBe("ultraviolet");
  });

  it("falls to n = 1 are ultraviolet, to n = 2 mostly visible, to n = 3 infrared", () => {
    for (const t of allTransitions()) {
      if (t.to === 1) expect(band(t.wavelength)).toBe("ultraviolet");
      if (t.to >= 3) expect(band(t.wavelength)).toBe("infrared");
    }
    const visible = allTransitions().filter((t) => band(t.wavelength) === "visible");
    expect(visible.map((t) => `${t.from}→${t.to}`)).toEqual(["3→2", "4→2", "5→2", "6→2"]);
    expect(allTransitions()).toHaveLength(15);
  });

  it("a bigger fall means a more energetic photon, a higher frequency and a shorter wavelength", () => {
    const a = transition(4, 2);
    const b = transition(3, 2);
    expect(a.energyEv).toBeGreaterThan(b.energyEv);
    expect(a.frequency).toBeGreaterThan(b.frequency);
    expect(a.wavelength).toBeLessThan(b.wavelength);
  });

  it("every element's lines are visible and its brightest is 1", () => {
    for (const el of ELEMENTS) {
      for (const [l, s] of el.lines) {
        expect(band(l)).toBe(l > 700 ? "infrared" : "visible");
        expect(s).toBeGreaterThan(0);
        expect(s).toBeLessThanOrEqual(1);
      }
      expect(Math.max(...el.lines.map(([, s]) => s))).toBe(1);
    }
  });
});

describe("the stopping voltage (PE-03)", () => {
  it("eV_s = Eₖ(max), and the current is just zero there", () => {
    const e = emission(frequencyOf(300), 2.4);
    const vs = stoppingVoltage(e);
    expect(vs * 1.6e-19).toBeCloseTo(e.ekMax, 30);
    expect(photocurrent(100, e, 0)).toBeCloseTo(10e-6, 12);
    expect(photocurrent(100, e, 2)).toBeCloseTo(10e-6, 12);
    expect(photocurrent(100, e, -vs / 2)).toBeCloseTo(5e-6, 12);
    expect(photocurrent(100, e, -vs)).toBeCloseTo(0, 15);
    expect(photocurrent(100, e, -vs - 0.5)).toBe(0);
    // Slightly less negative than V_s: still a small current.
    expect(fractionCollected(e, -vs + 0.01)).toBeGreaterThan(0);
  });

  it("depends on the frequency, not the intensity", () => {
    const low = emission(frequencyOf(400), 2.1);
    const high = emission(frequencyOf(300), 2.1);
    expect(stoppingVoltage(high)).toBeGreaterThan(stoppingVoltage(low));
    // Half the intensity: half the current at every battery voltage, the same zero.
    expect(photocurrent(50, low, -0.3)).toBeCloseTo(photocurrent(100, low, -0.3) / 2, 15);
    expect(fractionCollected(low, -stoppingVoltage(low))).toBeCloseTo(0, 12);
  });

  it("nothing emitted: no stopping voltage and no current", () => {
    const below = emission(frequencyOf(700), 4.3);
    expect(stoppingVoltage(below)).toBe(0);
    expect(fractionCollected(below, 1)).toBe(0);
  });

  it("the memo works V_s from Eₖ(max): sodium at 250 nm needs 2,55 V", () => {
    const steps = photoMemo({ frequency: frequencyOf(250), setBy: "wavelength", workFunction: 2.4, metalName: "Sodium", intensity: 60, battery: -1 });
    const vs = steps.find((x) => x.head === "Stopping voltage");
    expect(vs?.lines[0]).toMatch(/= 2,55 V$/);
    expect(steps.find((x) => x.head === "How many")?.lines[1]).toMatch(/some are turned back/);
  });
});

describe("a filament lamp's continuous spectrum (PE-04)", () => {
  it("has light at every visible wavelength, brighter towards the red", () => {
    expect(FILAMENT_LAMP.continuous).toBe(true);
    expect(FILAMENT_LAMP.lines).toEqual([]);
    expect(filamentBrightness(750)).toBeCloseTo(1, 12);
    let before = 0;
    for (let l = 380; l <= 750; l += 10) {
      const b = filamentBrightness(l);
      expect(b).toBeGreaterThan(before);
      before = b;
    }
    // At about 2 800 K violet is a few times dimmer than red.
    expect(filamentBrightness(400)).toBeLessThan(0.3);
  });

  it("is never the mystery tube: only the gases are", () => {
    expect(ELEMENTS.some((e) => e.continuous)).toBe(false);
  });
});

describe("light the eye can't see, and a current too small to read", () => {
  it("is drawn grey outside 400 to 700 nm, as the tool calls it invisible there", () => {
    expect([wavelengthColour(390), wavelengthColour(399)]).toEqual(["#9e8fb8", "#9e8fb8"]);
    expect([wavelengthColour(701), wavelengthColour(720)]).toEqual(["#a1887f", "#a1887f"]);
    for (const l of [400, 550, 700]) expect(wavelengthColour(l)).toBe(spectrumColour(l));
    expect(spectrumColour(720)).toMatch(/^rgb/);
  });

  it("isn't 0,0 µA while some electrons still reach the collector", () => {
    expect([0, 3e-8, 5.1e-8, 1.24e-6].map(microamps)).toEqual(["0,0", "< 0,05", "0,1", "1,2"]);
    expect([3e-8, 1.24e-6].map(currentEquals)).toEqual(["< 0,05", "= 1,2"]);
  });
});
