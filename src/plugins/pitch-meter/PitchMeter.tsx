import { useEffect, useRef, useState } from "react";
import { useAppPick } from "../../store/appStore";
import { savePluginFile } from "../host";
import { PX_PER_MM, canvasToPng } from "../png";
import { formatFixed } from "../numbers";
import DecimalInput from "../shared/DecimalInput";
import { printCanvas, sizeCanvas } from "../shared/canvas";
import { SensorLayout, StartStop } from "../shared/SensorKit";
import { keepScreenOn } from "../shared/sensors";
import { GRAPH_H, GRAPH_W, SMALL_GRAPH_H, SMALL_GRAPH_W, TimeGraph, drawTimeGraph } from "../shared/timeGraph";
import { usePhone } from "../shared/usePhone";
import { useWindowSize } from "../shared/useWindowSize";
import {
  DEFAULT_RANGE,
  Extremes,
  FFT_SIZE,
  NO_EXTREMES,
  SPEED_OF_SOUND,
  dopplerFromExtremes,
  dopplerNumbers,
  loudestPitch,
  showHz,
  speedFromApproach,
  speedFromRecession,
  trackExtremes,
} from "./pitch";
import "./pitch-meter.css";

/** How often the spectrum is read (the FFT window is 0,17 s, so faster adds little). */
const READ_MS = 33;
const SHOW_MS = 100;
const LIVE_WINDOW_S = 10;
const MAX_RUN_S = 60;
const SAVE_MM = 160;
const ms1 = (n: number) => `${formatFixed(n, 1)} m·s⁻¹`;
const hz = (n: number) => `${showHz(n)} Hz`;

interface Sample {
  t: number;
  f: number | null;
}

/** Why the microphone couldn't be opened, in words a teacher (or a learner) can act on. */
function micError(e: unknown): string {
  const name = (e as { name?: string })?.name ?? "";
  if (name === "NotAllowedError" || name === "SecurityError") {
    return "This page isn't allowed to use the microphone. Tap the icon at the left of the address bar (on an iPhone, aA), allow the microphone for this site, and press Start again.";
  }
  if (name === "NotFoundError" || name === "OverconstrainedError") return "No microphone was found.";
  if (name === "NotReadableError") return "The microphone is busy: another app or tab may be using it.";
  return `The microphone couldn't be opened${e instanceof Error ? `: ${e.message}` : ""}.`;
}

/**
 * The pitch meter: the loudest steady pitch the microphone hears, against
 * time, with the highest and lowest kept for the Doppler effect.
 */
export default function PitchMeter() {
  const { showToast } = useAppPick("showToast");
  const [state, setState] = useState<"idle" | "starting" | "running">("idle");
  const [error, setError] = useState("");
  const [range, setRange] = useState(DEFAULT_RANGE);
  const [v, setV] = useState(SPEED_OF_SOUND);
  const [fsRest, setFsRest] = useState<number | null>(null);
  const [, setTick] = useState(0);
  const audio = useRef<{ stream: MediaStream; ctx: AudioContext; frame: number; release: () => void } | null>(null);
  const run = useRef<{ samples: Sample[]; extremes: Extremes; now: number | null }>({ samples: [], extremes: NO_EXTREMES, now: null });
  const rangeRef = useRef(range);
  rangeRef.current = range;
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const phone = usePhone();
  useWindowSize(); // the graph is drawn to fit its box, while the meter is stopped too

  /** Counts the Starts and Stops: a Start that is no longer the latest gives the microphone back. */
  const turn = useRef(0);

  const stop = () => {
    turn.current++;
    const a = audio.current;
    audio.current = null;
    if (a) {
      cancelAnimationFrame(a.frame);
      a.stream.getTracks().forEach((t) => t.stop());
      void a.ctx.close().catch(() => undefined);
      a.release();
    }
    setState("idle");
  };
  useEffect(() => stop, []);

  const start = async () => {
    stop();
    setError("");
    if (!navigator.mediaDevices?.getUserMedia) {
      setError("This browser can't reach a microphone. Open the page in an up-to-date Safari, Chrome, Edge or Firefox.");
      return;
    }
    setState("starting");
    const mine = turn.current;
    let stream: MediaStream | null = null;
    // Made inside the tap, so an iPhone lets it play.
    const ctx = new AudioContext();
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        // Raw sound: these filters would bend the very pitch being measured.
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      });
      await ctx.resume().catch(() => undefined);
      // Left the tool, or pressed Stop, while the browser was still asking.
      if (mine !== turn.current) throw new Error("stopped");
      const analyser = ctx.createAnalyser();
      analyser.fftSize = FFT_SIZE;
      analyser.smoothingTimeConstant = 0;
      ctx.createMediaStreamSource(stream).connect(analyser);
      const bins = new Float32Array(analyser.frequencyBinCount);
      run.current = { samples: [], extremes: NO_EXTREMES, now: null };
      const t0 = performance.now();
      let lastRead = 0;
      const tick = (now: number) => {
        if (now - lastRead >= READ_MS) {
          lastRead = now;
          analyser.getFloatFrequencyData(bins);
          const { min, max } = rangeRef.current;
          const p = loudestPitch(bins, ctx.sampleRate, FFT_SIZE, min, max);
          const R = run.current;
          const f = p ? p.hz : null;
          // A frame's time can fall just before the tap's own, so never below 0.
          R.samples.push({ t: Math.max(0, (now - t0) / 1000), f });
          if (R.samples.length > (MAX_RUN_S * 1000) / READ_MS + 60) R.samples.splice(0, 60);
          R.extremes = trackExtremes(R.extremes, f);
          R.now = f;
        }
        if (audio.current) audio.current.frame = requestAnimationFrame(tick);
      };
      audio.current = { stream, ctx, frame: requestAnimationFrame(tick), release: keepScreenOn() };
      setState("running");
    } catch (e) {
      stream?.getTracks().forEach((t) => t.stop());
      void ctx.close().catch(() => undefined);
      if (mine !== turn.current) return;
      setError(micError(e));
      setState("idle");
    }
  };

  useEffect(() => {
    if (state !== "running") return;
    const timer = window.setInterval(() => setTick((n) => n + 1), SHOW_MS);
    return () => window.clearInterval(timer);
  }, [state]);

  const R = run.current;
  const on = state === "running";
  const last = R.samples.length ? R.samples[R.samples.length - 1] : null;
  const { max: fMax, min: fMin } = R.extremes;
  const spread = fMax !== null && fMin !== null && fMax - fMin > 0.5;
  const doppler = spread ? dopplerFromExtremes(fMax, fMin, v) : null;
  const sum = dopplerNumbers(v, fMax ?? 0, fMin ?? 0);

  const graph = (): TimeGraph => {
    const end = last ? last.t : 0;
    const tFrom = on ? Math.max(0, Math.floor(end - LIVE_WINDOW_S + 1)) : R.samples.length ? Math.floor(R.samples[0].t) : 0;
    const tTo = on ? tFrom + LIVE_WINDOW_S : Math.max(end, tFrom + 1);
    const shown = on ? R.samples.filter((s) => s.t >= tFrom) : R.samples;
    const marks = spread
      ? [
          { value: fMax, label: `f_{max} = ${hz(fMax)}` },
          { value: fMin, label: `f_{min} = ${hz(fMin)}` },
        ]
      : [];
    return {
      points: shown.map((s) => [s.t, s.f ?? NaN]),
      xLabel: "t (s)",
      yLabel: "f (Hz)",
      tFrom,
      tTo,
      minSpan: 40,
      includeZero: false,
      colour: "#6a1b9a",
      marks,
      empty: on ? "Listening: make a steady note" : "Press Start to listen",
    };
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const c = phone ? sizeCanvas(canvas, SMALL_GRAPH_W, SMALL_GRAPH_H, false) : sizeCanvas(canvas, GRAPH_W, GRAPH_H, false);
    if (c) drawTimeGraph(c, graph(), true, phone);
  });

  const measureRest = () => {
    // The mean of the last second's readings, the source held still.
    const end = last ? last.t : 0;
    const recent = R.samples.filter((s) => s.t >= end - 1 && s.f !== null).map((s) => s.f as number);
    if (recent.length >= 5) setFsRest(recent.reduce((a, b) => a + b, 0) / recent.length);
    else showToast("No steady note in the last second: hold the source still near the phone and try again");
  };
  const resetExtremes = () => {
    run.current.extremes = NO_EXTREMES;
    setTick((n) => n + 1);
  };
  const savePng = async () => {
    const { canvas, ctx } = printCanvas(GRAPH_W, GRAPH_H, (SAVE_MM * PX_PER_MM) / GRAPH_W);
    drawTimeGraph(ctx, graph(), false);
    const name = "pitch-meter.png";
    const outcome = await savePluginFile({ name, extension: "png", label: "PNG image", bytes: await canvasToPng(canvas) });
    showToast(outcome.ok ? `Saved ${name}` : outcome.message);
  };

  const notes = (
    <>
      <h3>The Doppler effect</h3>
      <ol>
        <li>
          Tie a buzzer firmly to a string (or use a phone playing a steady tone) and switch it on. Press <b>Start</b>.
        </li>
        <li>
          Hold the buzzer still near the phone for a few seconds and press <b>Measure the source at rest</b>.
        </li>
        <li>
          Press <b>Reset the highest and lowest</b>, then swing the buzzer in a circle, well clear of everyone (or walk
          quickly past the phone with it). Keep the phone outside the circle and level with it, so that the buzzer moves
          straight towards it and straight away from it once in every turn. The pitch rises as it comes towards the phone and falls as it moves away.
        </li>
        <li>
          The highest and lowest pitch give the buzzer's speed. Compare it with the circle's circumference ÷ the time for
          one turn.
        </li>
      </ol>
      <p>
        The phone is the listener, standing still, so the Doppler equation, f<sub>L</sub> = (v ± v<sub>L</sub>) / (v ±
        v<sub>s</sub>) · f<sub>s</sub>, becomes f<sub>max</sub> = v·f<sub>s</sub> / (v − v<sub>s</sub>) approaching and f<sub>min</sub> =
        v·f<sub>s</sub> / (v + v<sub>s</sub>) moving away.
      </p>
      <p className="muted">
        It reads the loudest steady note: a tuning fork, a buzzer or a signal generator, not speech. It works with this
        computer's microphone too.
      </p>
    </>
  );

  return (
    <SensorLayout className="pitch-meter" why="On a phone it can be carried to the sound; the Pitch Meter works with this computer's microphone too." notes={notes}>
      <div className="panel sensor-readout">
        <div className="sensor-big pm-reading">
          {on && R.now !== null ? showHz(R.now) : "—"}
          <span className="sensor-unit">Hz</span>
        </div>
        <div className="sensor-caption">{on ? (R.now === null ? "listening… no steady note" : "the loudest steady pitch") : "pitch"}</div>
        <StartStop on={on || state === "starting"} busy={state === "starting"} onStart={() => void start()} onStop={stop} />
        {error && (
          <p className="sensor-problem" role="alert">
            {error}
          </p>
        )}
      </div>

      <div className="panel">
        <h3>{on ? `The last ${LIVE_WINDOW_S} seconds` : "The pitch against time"}</h3>
        <div className="sensor-graph">
          <canvas ref={canvasRef} aria-label="Frequency–time graph" />
        </div>
        <div className="sensor-stats pm-stats">
          <span>
            Highest, f<sub>max</sub>
          </span>
          <b className="pm-max">{fMax === null ? "—" : hz(fMax)}</b>
          <span>
            Lowest, f<sub>min</sub>
          </span>
          <b className="pm-min">{fMin === null ? "—" : hz(fMin)}</b>
        </div>
        <div className="sensor-row pm-buttons">
          <button onClick={resetExtremes} disabled={fMax === null}>
            Reset the highest and lowest
          </button>
          <button onClick={savePng} disabled={on || R.samples.length < 2}>
            Save PNG…
          </button>
        </div>
      </div>

      <div className="panel">
        <h3>The Doppler sums</h3>
        <label className="sensor-field">
          <span>Speed of sound, v (m·s⁻¹)</span>
          <DecimalInput label="Speed of sound, in m·s⁻¹" value={v} min={100} max={2000} decimals={1} onChange={setV} />
        </label>
        <div className="sensor-row pm-buttons">
          <button onClick={measureRest} disabled={!on}>
            Measure the source at rest
          </button>
          {fsRest !== null && <button onClick={() => setFsRest(null)}>Clear</button>}
        </div>
        {fsRest !== null && (
          <p className="pm-line">
            At rest: f<sub>s</sub> = {hz(fsRest)}
          </p>
        )}
        {doppler && fMax !== null && fMin !== null ? (
          <div className="pm-working">
            <p className="pm-line">
              From the highest and lowest pitch: v<sub>s</sub> = v (f<sub>max</sub> − f<sub>min</sub>) / (f<sub>max</sub> + f
              <sub>min</sub>) = {sum.v} × ({sum.fMax} − {sum.fMin}) / ({sum.fMax} + {sum.fMin}) ={" "}
              <b className="pm-vs">{ms1(doppler.vs)}</b>
            </p>
            <p className="pm-line">
              and f<sub>s</sub> = 2·f<sub>max</sub>·f<sub>min</sub> / (f<sub>max</sub> + f<sub>min</sub>) = <b>{hz(doppler.fs)}</b>
            </p>
            {fsRest !== null && (
              <p className="pm-line">
                With f<sub>s</sub> at rest: approaching, v<sub>s</sub> = v (1 − f<sub>s</sub> / f<sub>max</sub>) ={" "}
                <b>{ms1(speedFromApproach(fsRest, fMax, v) ?? 0)}</b>; moving away, v<sub>s</sub> = v (f<sub>s</sub> / f
                <sub>min</sub> − 1) = <b>{ms1(speedFromRecession(fsRest, fMin, v) ?? 0)}</b>
                {(fMax < fsRest || fMin > fsRest) && (
                  <span className="pm-negative">
                    {" "}
                    A negative speed can't be right: the highest pitch must be above the pitch at rest, and the lowest below it. Measure the source at rest
                    again, reset the highest and lowest, and swing it again.
                  </span>
                )}
              </p>
            )}
          </div>
        ) : (
          <p className="muted sensor-note">The sums appear once the pitch has risen and fallen.</p>
        )}
      </div>

      <div className="panel">
        <h3>Listen between</h3>
        <label className="sensor-field">
          <span>Lowest pitch (Hz)</span>
          <DecimalInput label="Lowest pitch, in Hz" value={range.min} min={50} max={range.max - 50} decimals={0} onChange={(n) => setRange((r) => ({ ...r, min: n }))} />
        </label>
        <label className="sensor-field">
          <span>Highest pitch (Hz)</span>
          <DecimalInput label="Highest pitch, in Hz" value={range.max} min={range.min + 50} max={15000} decimals={0} onChange={(n) => setRange((r) => ({ ...r, max: n }))} />
        </label>
        <p className="muted sensor-note">Sounds outside this range are ignored: raise the lowest pitch if voices or a hum get in the way.</p>
      </div>
    </SensorLayout>
  );
}
