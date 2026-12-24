import { useEffect, useRef, useState } from "react";
import { useAppPick } from "../../store/appStore";
import Segmented from "../../components/Segmented";
import { savePluginFile } from "../host";
import { PX_PER_MM, canvasToPng } from "../png";
import { formatFixed } from "../numbers";
import DecimalInput from "../shared/DecimalInput";
import { sameShape, useKept } from "../shared/useKept";
import { printCanvas, sizeCanvas } from "../shared/canvas";
import { SensorLayout, SensorMessage, StartStop, useSensor } from "../shared/SensorKit";
import { lowPass } from "../shared/sensors";
import { GRAPH_H, GRAPH_W, SMALL_GRAPH_H, SMALL_GRAPH_W, TimeGraph, drawTimeGraph } from "../shared/timeGraph";
import { usePhone } from "../shared/usePhone";
import { useWindowSize } from "../shared/useWindowSize";
import {
  G,
  LIFT_SMOOTHING,
  LIVE_WINDOW_S,
  MotionMode,
  Sample,
  ZERO_S,
  acceleration,
  apparentWeight,
  directionWord,
  fileNameFor,
  isFreeFall,
  liveWindow,
  rawValue,
  restCaption,
  runStats,
  toCsv,
  trimRun,
  zeroFrom,
} from "./motion";
import "./motion-sensor.css";

const SHOW_MS = 100;
/** The saved graph's width on the page. */
const SAVE_MM = 160;
const MODES: Array<{ value: MotionMode; label: string }> = [
  { value: "lift", label: "Up and down" },
  { value: "along", label: "Along the phone" },
];
const signed = (n: number, d = 2) => `${n > 0.005 ? "+" : n < -0.005 ? "−" : ""}${formatFixed(Math.abs(n), d)}`;

interface Run {
  t0: number | null;
  zeroing: Array<{ t: number; v: number }>;
  zero: number | null;
  smooth: number | null;
  samples: Sample[];
  lastRaw: number | null;
}
const freshRun = (): Run => ({ t0: null, zeroing: [], zero: null, smooth: null, samples: [], lastRaw: null });

/**
 * The motion sensor: the phone's accelerometer as an a–t graph, live, with the
 * apparent weight in a lift; a run kept for saving as a PNG or CSV.
 */
export default function MotionSensor() {
  const { showToast } = useAppPick("showToast");
  // Kept by the tab, over a reload too: the settings, and a run from when it is stopped until the next one.
  const [mode, setMode] = useKept<MotionMode>("motion-sensor", "mode", "lift");
  const [mass, setMass] = useKept("motion-sensor", "mass", 60);
  const [flip, setFlip] = useKept("motion-sensor", "flip", false);
  const [kept, setKept] = useKept<Sample[]>("motion-sensor", "run", [], (r) => sameShape(r, [{ t: 0, a: 0 }]));
  const [, setTick] = useState(0);
  const run = useRef<Run>({ ...freshRun(), samples: kept });
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const phone = usePhone();
  useWindowSize(); // the graph is drawn to fit its box, while the sensor is stopped too
  const settings = useRef({ mode, flip });
  settings.current = { mode, flip };

  const sensor = useSensor("motion", (r) => {
    const { mode: m, flip: f } = settings.current;
    const v = rawValue(r, m);
    if (v === null) return;
    const R = run.current;
    if (R.t0 === null) R.t0 = r.t;
    const t = (r.t - R.t0) / 1000;
    R.lastRaw = v;
    if (R.zero === null) {
      // The first half second, the phone still: its reading at rest.
      R.zeroing.push({ t, v });
      if (t > ZERO_S) R.zero = zeroFrom(R.zeroing) ?? (m === "lift" ? G : 0);
      return;
    }
    let a = acceleration(v, R.zero, m, f);
    if (m === "lift") a = R.smooth = lowPass(R.smooth, a, LIFT_SMOOTHING);
    R.samples.push({ t: t - ZERO_S, a });
    if (R.samples.length % 600 === 0) R.samples = trimRun(R.samples);
  });

  // Redraw a few times a second while it runs.
  useEffect(() => {
    if (!sensor.on) return;
    const timer = window.setInterval(() => setTick((n) => n + 1), SHOW_MS);
    return () => window.clearInterval(timer);
  }, [sensor.on]);

  const R = run.current;
  const running = sensor.state === "running";
  const zeroing = running && R.zero === null;
  const shownSamples = sensor.on ? liveWindow(R.samples) : R.samples;
  const last = R.samples.length ? R.samples[R.samples.length - 1] : null;
  const stats = !sensor.on ? runStats(R.samples) : null;

  const graph = (): TimeGraph => {
    const end = last ? last.t : 0;
    const live = sensor.on;
    const tFrom = live ? Math.max(0, Math.floor(end - LIVE_WINDOW_S + 1)) : R.samples.length ? R.samples[0].t : 0;
    const tTo = live ? tFrom + LIVE_WINDOW_S : Math.max(end, tFrom + 1);
    return {
      points: shownSamples.map((s) => [s.t, s.a]),
      xLabel: "t (s)",
      yLabel: mode === "lift" ? "a (m·s⁻²), upwards positive" : "a (m·s⁻²), towards the phone's top",
      tFrom,
      tTo,
      minSpan: mode === "lift" ? 4 : 6,
      includeZero: true,
      colour: "#1565c0",
      empty: sensor.on ? (zeroing ? "Zeroing: keep the phone still" : "") : "Press Start to begin a run",
    };
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = phone ? sizeCanvas(canvas, SMALL_GRAPH_W, SMALL_GRAPH_H, false) : sizeCanvas(canvas, GRAPH_W, GRAPH_H, false);
    if (ctx) drawTimeGraph(ctx, graph(), true, phone);
  });

  const start = () => {
    run.current = freshRun();
    setKept([]);
    setTick((n) => n + 1);
    void sensor.start();
  };
  const stop = () => {
    sensor.stop();
    setKept(run.current.samples);
  };
  const restartIfOn = () => {
    if (sensor.on) run.current = freshRun();
  };

  const savePng = async () => {
    const scale = (SAVE_MM * PX_PER_MM) / GRAPH_W;
    const { canvas, ctx } = printCanvas(GRAPH_W, GRAPH_H, scale);
    drawTimeGraph(ctx, graph(), false);
    const name = fileNameFor(mode, "png");
    const outcome = await savePluginFile({ name, extension: "png", label: "PNG image", bytes: await canvasToPng(canvas) });
    showToast(outcome.ok ? `Saved ${name}` : outcome.message);
  };
  const saveCsv = async () => {
    const name = fileNameFor(mode, "csv");
    const bytes = new TextEncoder().encode("\ufeff" + toCsv(R.samples, mode, mass));
    const outcome = await savePluginFile({ name, extension: "csv", label: "CSV spreadsheet", bytes });
    showToast(outcome.ok ? `Saved ${name}` : outcome.message);
  };

  const a = last && running && !zeroing ? last.a : null;
  const freeFall = mode === "lift" && running && R.lastRaw !== null && R.zero !== null && isFreeFall(R.lastRaw);

  const notes = (
    <>
      <h3>In a lift</h3>
      <ol>
        <li>
          Choose <b>Up and down</b> and type your mass.
        </li>
        <li>
          Lay the phone flat on the lift's floor (or hold it very still), press <b>Start</b>, and keep it still for a moment
          while it zeroes.
        </li>
        <li>
          Ride up or down. a is positive while the lift speeds up going up or slows down going down; the apparent weight
          is then more than mg.
        </li>
        <li>
          Press <b>Stop</b> to see the whole ride, and save it.
        </li>
      </ol>
      <h3 className="ms-notes-head">Free fall</h3>
      <p>
        Toss the phone gently onto a bed or a thick cushion, from no higher than half a metre. While it's in the air it
        shows <b>Free fall</b>: the only force on it is its weight, so nothing pushes on the sensor, which itself reads
        about 0. The phone's acceleration is then g, 9,8 m·s⁻² downwards.
      </p>
      <h3 className="ms-notes-head">A trolley</h3>
      <p>
        Choose <b>Along the phone</b> and tape the phone to the trolley with its top facing forward. A collision lasts a
        few hundredths of a second, which is only a few readings at about 60 a second: the graph shows its shape, not an
        exact peak. If speeding up forwards shows as negative, as it may on some phones, tick <b>The phone faces
        backwards</b>.
      </p>
    </>
  );

  return (
    <SensorLayout className="motion-sensor" why="The Motion Sensor reads the phone's accelerometer, which laptops don't have." notes={notes}>
      <div className="panel sensor-readout">
        {freeFall ? (
          <div className="ms-freefall" role="status">
            Free fall
          </div>
        ) : (
          <div className="sensor-big ms-reading">
            {a === null ? "—" : signed(a)}
            <span className="sensor-unit">m·s⁻²</span>
          </div>
        )}
        <div className="sensor-caption">{zeroing ? "Zeroing: keep the phone still…" : a === null ? "acceleration" : `acceleration, ${directionWord(a, mode)}`}</div>
        {mode === "lift" && (
          <div className="sensor-mid ms-weight">
            Apparent weight: {a === null ? "—" : `${formatFixed(apparentWeight(mass, a), 0)} N`}
          </div>
        )}
        {mode === "lift" && <div className="sensor-caption">{restCaption(mass)}</div>}
        <StartStop on={sensor.on} busy={sensor.state === "asking"} onStart={start} onStop={stop} />
        <SensorMessage state={sensor.state} kind="motion" />
      </div>

      <div className="panel">
        <h3>{sensor.on ? `The last ${LIVE_WINDOW_S} seconds` : R.samples.length ? "The run" : "The graph"}</h3>
        <div className="sensor-graph">
          <canvas ref={canvasRef} aria-label="Acceleration–time graph" />
        </div>
        {stats && (
          <div className="sensor-stats ms-stats">
            <span>Largest a</span>
            <b>
              {signed(stats.max.a)} m·s⁻² at {formatFixed(stats.max.t, 2)} s
            </b>
            <span>Smallest a</span>
            <b>
              {signed(stats.min.a)} m·s⁻² at {formatFixed(stats.min.t, 2)} s
            </b>
            <span>Length of the run</span>
            <b>{formatFixed(stats.duration, 1)} s</b>
            <span>Readings a second</span>
            <b>{formatFixed(stats.rate, 0)}</b>
          </div>
        )}
        <div className="sensor-row ms-save">
          <button onClick={savePng} disabled={sensor.on || R.samples.length < 2}>
            Save PNG…
          </button>
          <button onClick={saveCsv} disabled={sensor.on || R.samples.length < 2}>
            Save CSV…
          </button>
        </div>
        <p className="muted sensor-note">
          {sensor.on ? "Stop to keep the run (up to the last minute) and save it." : "The CSV has semicolons and decimal commas, for a South African spreadsheet or Plot Data."}
        </p>
      </div>

      <div className="panel">
        <h3>What to measure</h3>
        <Segmented
          label="What to measure"
          options={MODES}
          value={mode}
          onChange={(m) => {
            setMode(m);
            restartIfOn();
          }}
        />
        {mode === "lift" ? (
          <label className="sensor-field">
            <span>Your mass (kg)</span>
            <DecimalInput label="Your mass, in kg" value={mass} min={1} max={500} decimals={3} onChange={setMass} />
          </label>
        ) : (
          <label className="sensor-field ms-flip">
            <span>The phone faces backwards</span>
            <input
              type="checkbox"
              checked={flip}
              onChange={(e) => {
                setFlip(e.target.checked);
                restartIfOn();
              }}
            />
          </label>
        )}
        <p className="muted sensor-note">
          {mode === "lift"
            ? "Up and down reads the size of the push on the phone, so it works whichever way the phone lies, as long as the motion is up and down."
            : "Along the phone reads the acceleration along its length, with gravity taken out. If speeding up forwards shows as negative, tick the box."}
        </p>
      </div>
    </SensorLayout>
  );
}
