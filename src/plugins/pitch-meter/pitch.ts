// The pitch meter's maths: the loudest steady pitch in a spectrum from the
// microphone, the highest and lowest pitch heard (ignoring one-off glitches),
// and the Doppler sums from them.
//
// The Doppler effect with the listener (the phone) still, from the Doppler
// equation, f_L = (v ± v_L)/(v ± v_s) · f_s:
//   approaching: f_max = v·f_s / (v − v_s)    receding: f_min = v·f_s / (v + v_s)
// so, from the highest and lowest pitch alone,
//   v_s = v (f_max − f_min) / (f_max + f_min)   and   f_s = 2·f_max·f_min / (f_max + f_min).

import { formatFixed, formatNumber } from "../numbers";

/** The FFT's length: at 48 kHz, 0,17 s of sound and 5,9 Hz between bins, refined between them. */
export const FFT_SIZE = 8192;
/** A pitch must stand this far (dB) above the spectrum's average to count as a note. */
export const STANDS_OUT_DB = 25;
/** And be at least this loud (dB from full scale). */
export const QUIETEST_DB = -85;
/** The speed of sound the papers use. */
export const SPEED_OF_SOUND = 340;
export const DEFAULT_RANGE = { min: 200, max: 6000 };

export interface Pitch {
  hz: number;
  db: number;
}

/**
 * The loudest pitch between minHz and maxHz in a spectrum of dB values (as an
 * AnalyserNode gives them: fftSize / 2 bins, Blackman window), placed between
 * bins by a parabola through the peak and its neighbours. Null if nothing
 * stands out from the background.
 */
export function loudestPitch(db: ArrayLike<number>, sampleRate: number, fftSize: number, minHz: number, maxHz: number): Pitch | null {
  const binHz = sampleRate / fftSize;
  const lo = Math.max(1, Math.floor(minHz / binHz));
  const hi = Math.min(db.length - 2, Math.ceil(maxHz / binHz));
  if (hi <= lo) return null;
  let best = lo;
  let sum = 0;
  let n = 0;
  for (let i = lo; i <= hi; i++) {
    const v = db[i];
    if (!Number.isFinite(v)) continue;
    sum += v;
    n++;
    if (v > db[best] || !Number.isFinite(db[best])) best = i;
  }
  const peak = db[best];
  if (!n || !Number.isFinite(peak) || peak < QUIETEST_DB || peak - sum / n < STANDS_OUT_DB) return null;
  const a = db[best - 1];
  const c = db[best + 1];
  let shift = 0;
  if (Number.isFinite(a) && Number.isFinite(c)) {
    const den = a - 2 * peak + c;
    if (den < 0) shift = Math.max(-0.5, Math.min(0.5, (0.5 * (a - c)) / den));
  }
  return { hz: (best + shift) * binHz, db: peak };
}

/** The median of three: one glitch between two good readings is ignored. */
export function median3(a: number, b: number, c: number): number {
  return Math.max(Math.min(a, b), Math.min(Math.max(a, b), c));
}

export interface Extremes {
  max: number | null;
  min: number | null;
  /** The last few readings, for the median. */
  recent: number[];
}

export const NO_EXTREMES: Extremes = { max: null, min: null, recent: [] };

/** Take in a reading (or a silence, null, which breaks the run): the highest and lowest follow the median of the last three. */
export function trackExtremes(prev: Extremes, hz: number | null): Extremes {
  if (hz === null) return { ...prev, recent: [] };
  const recent = [...prev.recent, hz].slice(-3);
  if (recent.length < 3) return { ...prev, recent };
  const m = median3(recent[0], recent[1], recent[2]);
  return { max: prev.max === null ? m : Math.max(prev.max, m), min: prev.min === null ? m : Math.min(prev.min, m), recent };
}

export interface Doppler {
  /** The source's own frequency, from the two extremes. */
  fs: number;
  /** The source's speed. */
  vs: number;
}

export function dopplerFromExtremes(fMax: number, fMin: number, v: number): Doppler | null {
  if (!(fMax > 0) || !(fMin > 0) || fMax < fMin || !(v > 0)) return null;
  return { fs: (2 * fMax * fMin) / (fMax + fMin), vs: (v * (fMax - fMin)) / (fMax + fMin) };
}

/** With the source's frequency measured at rest: its speed from the highest pitch (approaching). */
export function speedFromApproach(fs: number, fMax: number, v: number): number | null {
  if (!(fs > 0) || !(fMax > 0) || !(v > 0)) return null;
  return v * (1 - fs / fMax);
}

/** And from the lowest pitch (receding). */
export function speedFromRecession(fs: number, fMin: number, v: number): number | null {
  if (!(fs > 0) || !(fMin > 0) || !(v > 0)) return null;
  return v * (fs / fMin - 1);
}

/** A pitch as the readout shows it: whole hertz from 1 000 Hz, one decimal below. */
export function showHz(hz: number, more = 0): string {
  // Always one decimal below 1 000 Hz, so the reading doesn't jump between 972 and 971,9.
  // A non-breaking space between the thousands, so 1 030 never wraps.
  return formatFixed(hz, (hz >= 999.95 ? 0 : 1) + more).replace(/ /g, "\u00a0");
}

/**
 * The numbers in the working's line v_s = v (f_max − f_min) / (f_max + f_min), as they are printed: v as it was typed,
 * and the pitches as the readout shows them, or with as many more decimals as the line needs to give the printed speed.
 */
export function dopplerNumbers(v: number, fMax: number, fMin: number): { v: string; fMax: string; fMin: string } {
  const read = (s: string) => Number(s.replace(/\s/g, "").replace(",", "."));
  const speed = ((v * (fMax - fMin)) / (fMax + fMin)).toFixed(1);
  const typed = formatNumber(v, 3);
  let a = showHz(fMax);
  let b = showHz(fMin);
  for (let more = 1; more <= 3 && ((read(typed) * (read(a) - read(b))) / (read(a) + read(b))).toFixed(1) !== speed; more++) {
    a = showHz(fMax, more);
    b = showHz(fMin, more);
  }
  return { v: typed, fMax: a, fMin: b };
}

// ---------- for the tests: a spectrum the way an AnalyserNode makes one ----------

/** In-place radix-2 FFT (length a power of two). */
export function fft(re: Float64Array, im: Float64Array) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    for (let i = 0; i < n; i += len) {
      for (let k = 0; k < len / 2; k++) {
        const wr = Math.cos(ang * k);
        const wi = Math.sin(ang * k);
        const xr = re[i + k + len / 2] * wr - im[i + k + len / 2] * wi;
        const xi = re[i + k + len / 2] * wi + im[i + k + len / 2] * wr;
        re[i + k + len / 2] = re[i + k] - xr;
        im[i + k + len / 2] = im[i + k] - xi;
        re[i + k] += xr;
        im[i + k] += xi;
      }
    }
  }
}

/** dB spectrum of samples, Blackman-windowed and scaled as the Web Audio spec does. */
export function spectrumDb(samples: ArrayLike<number>): Float64Array {
  const n = samples.length;
  const re = new Float64Array(n);
  const im = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const w = 0.42 - 0.5 * Math.cos((2 * Math.PI * i) / n) + 0.08 * Math.cos((4 * Math.PI * i) / n);
    re[i] = samples[i] * w;
  }
  fft(re, im);
  const out = new Float64Array(n / 2);
  for (let k = 0; k < n / 2; k++) out[k] = 20 * Math.log10(Math.hypot(re[k], im[k]) / n + 1e-20);
  return out;
}
