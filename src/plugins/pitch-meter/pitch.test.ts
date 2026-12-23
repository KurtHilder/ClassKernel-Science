import { describe, expect, it, vi } from "vitest";
import { ReactNode } from "react";
import PitchMeter from "./PitchMeter";
import { seededRandom } from "../shared/canvas";
import { pageText } from "../shared/page.fixture";
import { FFT_SIZE, NO_EXTREMES, dopplerFromExtremes, dopplerNumbers, loudestPitch, median3, showHz, spectrumDb, speedFromApproach, speedFromRecession, trackExtremes } from "./pitch";

// The page round the tool (the QR code and the Start button) needs a browser: only its notes are looked at here.
vi.mock("../shared/SensorKit", () => ({ SensorLayout: ({ notes }: { notes: ReactNode }) => notes, StartStop: () => null }));

const RATE = 48000;
function tone(hz: number, amplitude = 0.3, noise = 0, seed = 1): Float64Array {
  const rnd = seededRandom(seed);
  return Float64Array.from({ length: FFT_SIZE }, (_, i) => amplitude * Math.sin((2 * Math.PI * hz * i) / RATE + 0.7) + noise * (rnd() - 0.5));
}

describe("reading a pitch from the microphone's spectrum", () => {
  it.each([256, 440, 1000, 1987.3, 3150.6])("finds a %s Hz tone to within half a hertz", (hz) => {
    const p = loudestPitch(spectrumDb(tone(hz)), RATE, FFT_SIZE, 200, 6000);
    expect(p).not.toBeNull();
    expect(Math.abs((p?.hz ?? 0) - hz)).toBeLessThan(0.5);
  });

  it("still finds a tone in background noise, and finds nothing in noise alone or silence", () => {
    const p = loudestPitch(spectrumDb(tone(2000, 0.2, 0.2)), RATE, FFT_SIZE, 200, 6000);
    expect(Math.abs((p?.hz ?? 0) - 2000)).toBeLessThan(1);
    expect(loudestPitch(spectrumDb(tone(2000, 0, 0.3)), RATE, FFT_SIZE, 200, 6000)).toBeNull();
    expect(loudestPitch(spectrumDb(new Float64Array(FFT_SIZE)), RATE, FFT_SIZE, 200, 6000)).toBeNull();
  });

  it("only looks between the lowest and highest pitch set", () => {
    const both = tone(150, 0.4).map((v, i) => v + 0.1 * Math.sin((2 * Math.PI * 2500 * i) / RATE));
    expect(Math.abs((loudestPitch(spectrumDb(both), RATE, FFT_SIZE, 200, 6000)?.hz ?? 0) - 2500)).toBeLessThan(0.5);
    expect(Math.abs((loudestPitch(spectrumDb(both), RATE, FFT_SIZE, 100, 6000)?.hz ?? 0) - 150)).toBeLessThan(0.5);
  });
});

describe("the highest and lowest pitch", () => {
  it("follows the median of three readings, so one glitch is ignored", () => {
    expect(median3(1, 9, 3)).toBe(3);
    expect(median3(5, 5, 1)).toBe(5);
    let e = NO_EXTREMES;
    for (const hz of [2000, 2010, 2020, 4100, 2030, 2010, 1990, 1980, null, 900, 1975, 1985]) e = trackExtremes(e, hz);
    expect(e.max).toBe(2030);
    expect(e.min).toBe(1975); // the 900 Hz glitch after a silence is outvoted
  });
});

describe("the Doppler sums", () => {
  it("works out the source's frequency and speed from the highest and lowest pitch", () => {
    // A 2 000 Hz buzzer at 10 m·s⁻¹, v = 340 m·s⁻¹.
    const fMax = (340 * 2000) / (340 - 10);
    const fMin = (340 * 2000) / (340 + 10);
    const d = dopplerFromExtremes(fMax, fMin, 340);
    expect(d?.fs).toBeCloseTo(2000, 9);
    expect(d?.vs).toBeCloseTo(10, 9);
    expect(speedFromApproach(2000, fMax, 340)).toBeCloseTo(10, 9);
    expect(speedFromRecession(2000, fMin, 340)).toBeCloseTo(10, 9);
    expect(dopplerFromExtremes(1900, 2000, 340)).toBeNull();
    expect(dopplerFromExtremes(2000, 1900, 0)).toBeNull();
  });

  it("shows the speed of sound as it was typed", () => {
    expect(dopplerNumbers(331.5, 452, 428).v).toBe("331,5");
    expect(dopplerNumbers(340, 452, 428).v).toBe("340");
  });

  it("prints pitches that give the printed speed, in 200 random cases below and above 1 000 Hz", () => {
    const rand = seededRandom(20);
    const num = (s: string) => Number(s.replace(/\s/g, "").replace(",", "."));
    const wrong: string[] = [];
    for (let n = 0; n < 200; n++) {
      const fs = n % 2 ? 250 + 700 * rand() : 1100 + 4000 * rand();
      const vs = 2 + 28 * rand();
      const v = [340, 331.5, 343][n % 3];
      const [hi, lo] = [(fs * v) / (v - vs), (fs * v) / (v + vs)];
      const printed = dopplerNumbers(v, hi, lo);
      const [V, a, b] = [num(printed.v), num(printed.fMax), num(printed.fMin)];
      const speed = dopplerFromExtremes(hi, lo, v)!.vs.toFixed(1);
      if (((V * (a - b)) / (a + b)).toFixed(1) !== speed) wrong.push(`${printed.v} × (${printed.fMax} − ${printed.fMin}) / (…) is not ${speed}`);
    }
    expect(wrong).toEqual([]);
    // Where the readout's figures already give it, they stay.
    expect(dopplerNumbers(340, 2060.6, 1942.9)).toEqual({ v: "340", fMax: "2\u00a0061", fMin: "1\u00a0943" });
  });

  it("names the Doppler equation, which the IEB data sheet doesn't have", () => {
    const words = pageText(PitchMeter).replace(/\s+/g, " ");
    expect(words).toContain("so the Doppler equation, fL = (v ± vL) / (v ± vs) · fs, becomes fmax = v·fs / (v − vs) approaching");
    expect(words).not.toContain("data sheet");
  });

  it("shows a pitch to one decimal below 1 000 Hz and in whole hertz above", () => {
    expect(showHz(440.04)).toBe("440,0");
    expect(showHz(999.97)).toBe("1\u00a0000");
    expect(showHz(256.37)).toBe("256,4");
    expect(showHz(2048.4)).toBe("2\u00a0048");
  });
});
