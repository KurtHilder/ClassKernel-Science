import { Fragment, ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAppPick } from "../../store/appStore";
import { savePluginFile } from "../host";
import { canvasToPng, mm } from "../png";
import { formatFixed, formatNumber } from "../numbers";
import { prefersReducedMotion } from "../../lib/motion";
import { enterFullscreen, restoreWindow } from "../../lib/teachingWindow";
import Icon from "../../components/Icon";
import Segmented from "../../components/Segmented";
import TeacherMode, { TeacherReadout, TeacherSlider } from "../shared/TeacherMode";
import { isNarrow, sizeCanvas } from "../shared/canvas";
import {
  FBD_PANEL_H,
  FBD_PANEL_W,
  GRAPH_H,
  GRAPH_W,
  LabelStyle,
  LastPlaces,
  Layout,
  SKETCH_H,
  SKETCH_W,
  SMALL_GRAPH_H,
  SMALL_GRAPH_W,
  SMALL_SKETCH_H,
  SMALL_SKETCH_W,
  drawFbds,
  drawGraph,
  drawOneFbd,
  drawSketch,
  easeLayout,
  fbdScene,
  layoutFor,
} from "./drawing";
import { EXAMPLES, exampleById } from "./examples";
import { memo, subscriptRuns } from "./memo";
import { G, MAX_ANGLE, clampStart, cutString, forces, shownForces, slipAngle, stateText, step } from "./slope";
import { ClassGraph, Speed, useSlope } from "./slopeStore";
import "./slope.css";

const SPEEDS: Array<{ value: Speed; label: string }> = [
  { value: 0.25, label: "×¼" },
  { value: 0.5, label: "×½" },
  { value: 1, label: "×1" },
];

/** How fast Tilt raises the slope, degrees a second. */
const TILT_RATE = 4;
/** v–t samples every this many seconds of the motion. */
const SAMPLE_EVERY = 0.04;
/** The saved sketch: millimetres per scene unit, so it prints about 12 cm wide. */
const PRINT_MM_PER_UNIT = 0.12;

/** "F_{g∥}" with real subscripts. */
function Sub({ text }: { text: string }) {
  return (
    <>
      {subscriptRuns(text).map(([t, sub], i) => (sub ? <sub key={i}>{t}</sub> : <Fragment key={i}>{t}</Fragment>))}
    </>
  );
}

function parseInput(text: string): number | null {
  const cleaned = text.replace(/[\s ]/g, "").replace(",", ".").replace("−", "-");
  if (!/^-?(\d+\.?\d*|\.\d+)$/.test(cleaned)) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

/** A number typed either way (2,5 or 2.5), with a slider under it when there is a sensible range. */
function NumberField({
  label,
  unit,
  value,
  min,
  max,
  step,
  slider = false,
  onChange,
  disabled = false,
}: {
  label: ReactNode;
  unit: string;
  value: number;
  min: number;
  max: number;
  step: number;
  slider?: boolean;
  onChange: (v: number) => void;
  disabled?: boolean;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const n = draft === null ? null : parseInput(draft);
  const bad = draft !== null && (n === null || n < min || n > max);
  const name = typeof label === "string" ? label : "";
  return (
    <div className="sl-field">
      <div className="sl-field-head">
        <span className="sl-field-label">{label}</span>
        <span className="sl-number">
          <input
            type="text"
            inputMode="decimal"
            aria-label={`${name} in ${unit}`.trim()}
            aria-invalid={bad}
            className={bad ? "sl-bad" : ""}
            disabled={disabled}
            value={draft ?? formatNumber(value, 3)}
            onChange={(e) => {
              setDraft(e.target.value);
              const v = parseInput(e.target.value);
              if (v !== null && v >= min && v <= max) onChange(v);
            }}
            onBlur={() => {
              if (n !== null && (n < min || n > max)) onChange(Math.min(max, Math.max(min, n)));
              setDraft(null);
            }}
          />
          <span className="muted">{unit}</span>
        </span>
      </div>
      {slider && (
        <input
          type="range"
          aria-label={`${name} slider`}
          min={min}
          max={max}
          step={step}
          value={value}
          disabled={disabled}
          onChange={(e) => onChange(parseFloat(e.target.value))}
        />
      )}
    </div>
  );
}

/** Narrower than this the controls go above the board, and the sketch is as wide as the page. */
const NARROW = "(max-width: 900px)";

/** What teacher mode's sheet can show: each diagram on its own, or the v–t graph. */
const CLASS_GRAPHS: Array<{ value: ClassGraph; label: string }> = [
  { value: "block", label: "Forces" },
  { value: "resolved", label: "Resolved" },
  { value: "hanging", label: "Hanging" },
  { value: "vt", label: "v–t" },
];

/** The hanging mass's diagram only when there is one. */
function classGraphFor(pick: ClassGraph, pulley: boolean): ClassGraph {
  return pick === "hanging" && !pulley ? "block" : pick;
}

const n2 = (v: number) => formatFixed(v, 2).replace(/^-/, "−");

/**
 * Block on a slope: set up a slope question, run it, and watch the block stay
 * put or move — with its free-body diagrams, the v–t graph and the memo.
 */
export default function SlopeSimulator() {
  const { showToast } = useAppPick("showToast");
  const s = useSlope();
  const { params: p, motion: m, running, tilting, speed, options: o } = s;
  const sketchRef = useRef<HTMLCanvasElement | null>(null);
  const fbdRef = useRef<HTMLCanvasElement | null>(null);
  const graphRef = useRef<HTMLCanvasElement | null>(null);
  const classGraphRef = useRef<HTMLCanvasElement | null>(null);
  const [classView, setClassView] = useState(false);
  const [slipped, setSlipped] = useState<number | null>(null);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);

  const f = useMemo(() => forces(p, m), [p, m]);
  // What the diagrams and readouts show: once the hanging mass has landed, everything at rest. The memo keeps the motion.
  const fShown = useMemo(() => shownForces(p, m), [p, m]);
  const steps = useMemo(() => memo(p, f, m), [p, f, m]);
  const q = o.question;

  // ---------- the loop ----------

  const layout = useRef<Layout | null>(null);
  const places = useRef<LastPlaces>(new Map());
  const classViewNow = useRef(false);
  classViewNow.current = classView;
  const dirty = useRef(true);
  dirty.current = true;
  useEffect(() => {
    const onResize = () => (dirty.current = true);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  useEffect(() => {
    let frame = 0;
    let last = performance.now();
    let nextSample = 0;
    let restFor = 0;
    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const st = useSlope.getState();
      let busyFrame = false;
      if (st.running) {
        busyFrame = true;
        const sim = dt * st.speed;
        const next = step(st.params, st.motion, sim);
        // At rest with nothing falling: after a couple of seconds there is nothing more to see.
        const still = Math.abs(next.v) < 1e-9 && forces(st.params, next).state === "rest" && !(next.cut && next.hangV > 0);
        restFor = still ? restFor + sim : 0;
        const sample = next.t >= nextSample || !!next.ended || (Math.abs(next.v) < 1e-9) !== (Math.abs(st.motion.v) < 1e-9);
        if (sample) nextSample = next.t + SAMPLE_EVERY;
        st.setMotion(next, sample);
        if (next.ended || restFor > 2) st.setRunning(false);
      } else if (st.tilting) {
        busyFrame = true;
        const from = st.params.angle;
        const to = Math.min(MAX_ANGLE, from + TILT_RATE * dt * st.speed);
        const slip = slipAngle({ ...st.params, angle: from }, from);
        if (slip !== null && slip <= to) {
          // It slips: stop tilting just past the angle, and let it go. A slope already past it stays as it is.
          if (slip > from) st.setParams({ angle: Math.min(MAX_ANGLE, Math.ceil(slip * 10 + 1e-9) / 10) });
          st.setTilting(false);
          st.setRunning(true);
          // The angle it slips at, unless the slope was steeper than that already.
          const first = slip > from ? slip : slipAngle(st.params);
          setSlipped(first !== null && from - first <= 0.1 + 1e-9 ? first : null);
        } else if (to >= MAX_ANGLE) {
          st.setParams({ angle: MAX_ANGLE });
          st.setTilting(false);
        } else st.setParams({ angle: to });
      }
      // On a phone: smaller scenes, with bigger writing, and the diagrams one above the other.
      const small = isNarrow(sketchRef.current);
      const target = layoutFor(st.params, small, st.options.forcesInPicture);
      const from = layout.current?.w === target.w ? layout.current : target;
      layout.current = easeLayout(from, target, prefersReducedMotion() ? 1 : 1 - Math.exp(-dt * 8));
      const settling = Math.abs(layout.current.scale - target.scale) > 0.01 || Math.abs(layout.current.ox - target.ox) > 0.1 || Math.abs(layout.current.oy - target.oy) > 0.1;
      if (!busyFrame && !settling && !dirty.current) return;
      dirty.current = false;
      const fNow = shownForces(st.params, st.motion);
      const teacher = classViewNow.current;
      // As big as fits both ways: on a wide page the sketch's box is cut to leave the diagrams in view.
      const fit = teacher || !window.matchMedia(NARROW).matches;
      const sketch = sketchRef.current && (small ? sizeCanvas(sketchRef.current, SMALL_SKETCH_W, SMALL_SKETCH_H, fit) : sizeCanvas(sketchRef.current, SKETCH_W, SKETCH_H, fit));
      if (sketch) {
        const look = {
          screen: true,
          angleValue: st.options.angleValue,
          forces: st.options.forcesInPicture,
          velocity: st.options.velocity,
          labels: st.options.labels,
          question: st.options.question,
        };
        drawSketch(sketch, st.params, st.motion, fNow, layout.current, look, places.current);
      }
      const fbdLook = { screen: true, labels: st.options.labels, sizes: st.options.sizes && !st.options.question };
      if (teacher) {
        // One picture beside the readouts: a diagram, or the v–t graph.
        const pick = classGraphFor(st.options.classGraph, st.params.setup === "pulley");
        const canvas = classGraphRef.current;
        if (canvas && pick === "vt") {
          const graph = sizeCanvas(canvas, SMALL_GRAPH_W, SMALL_GRAPH_H, true);
          if (graph) drawGraph(graph, st.samples, true, st.options.question, true);
        } else if (canvas && pick !== "vt") {
          const fbd = sizeCanvas(canvas, FBD_PANEL_W, FBD_PANEL_H, true);
          if (fbd) drawOneFbd(fbd, st.params, fNow, st.motion, { ...fbdLook, big: true }, pick);
        }
        return;
      }
      const arrangement = small ? "column" : "row";
      const scene = fbdScene(st.params, arrangement);
      const fbd = fbdRef.current && sizeCanvas(fbdRef.current, scene.w, scene.h, false);
      if (fbd) drawFbds(fbd, st.params, fNow, st.motion, fbdLook, arrangement);
      const graph = graphRef.current && (small ? sizeCanvas(graphRef.current, SMALL_GRAPH_W, SMALL_GRAPH_H, false) : sizeCanvas(graphRef.current, GRAPH_W, GRAPH_H, false));
      if (graph) drawGraph(graph, st.samples, true, st.options.question, small);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, []);

  // ---------- actions ----------

  const run = () => {
    if (m.ended) s.reset();
    setSlipped(null);
    s.setRunning(!running);
  };
  const reset = () => {
    s.reset();
    setSlipped(null);
  };
  const tilt = () => {
    if (tilting) return s.setTilting(false);
    setSlipped(null);
    s.reset();
    s.setTilting(true);
  };
  const cut = () => {
    s.setMotion(cutString(p, m), true);
    if (!running) s.setRunning(true);
  };
  const loadExample = (id: string) => {
    const e = exampleById(id);
    if (!e) return;
    setSlipped(null);
    s.load(e.params, id);
  };

  const openClassView = () => {
    setClassView(true);
    void enterFullscreen();
  };
  const closeClassView = useCallback(() => {
    setClassView(false);
    void restoreWindow();
  }, []);
  useEffect(() => () => void (classViewNow.current && restoreWindow()), []);

  /** Save one of the pictures in black and white at 300 dpi. */
  const save = async (what: "sketch" | "fbd") => {
    setBusy(true);
    setStatus("Saving…");
    try {
      const scene = fbdScene(p, "row");
      const [W, H] = what === "sketch" ? [SKETCH_W, SKETCH_H] : [scene.w, scene.h];
      const scale = mm(PRINT_MM_PER_UNIT);
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(W * scale);
      canvas.height = Math.round(H * scale);
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("No 2D canvas");
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      const start = { ...m };
      if (what === "sketch") {
        drawSketch(ctx, p, start, f, layoutFor(p), { screen: false, angleValue: o.angleValue, forces: false, velocity: false, labels: o.labels, question: o.question });
      } else {
        drawFbds(ctx, p, fShown, m, { screen: false, labels: o.labels, sizes: o.sizes && !o.question });
      }
      const bytes = await canvasToPng(canvas);
      const name = what === "sketch" ? `slope_${formatNumber(p.angle, 1).replace(",", "_")}deg.png` : "slope_free_body_diagrams.png";
      const outcome = await savePluginFile({ name, extension: "png", label: "PNG image", bytes });
      setStatus(outcome.message);
      if (outcome.ok) showToast(`Saved ${name}`);
    } catch (e) {
      console.error("Slope picture save failed", e);
      setStatus(`Could not save the picture: ${e}`);
    } finally {
      setBusy(false);
    }
  };

  // ---------- panels ----------

  const pulley = p.setup === "pulley";
  const example = exampleById(s.exampleId);
  const displacement = m.x - clampStart(p);
  const muSWarn = !p.frictionless && p.muK > p.muS;

  const runButton = (
    <button className={running ? "" : "primary"} onClick={run} disabled={tilting}>
      <Icon name={running ? "pause" : "play_arrow"} size={20} /> {running ? "Pause" : m.ended ? "Run again" : m.t > 0 ? "Carry on" : "Run"}
    </button>
  );
  const tiltButton = !pulley && (
    <button onClick={tilt} disabled={running} title="Raise the angle slowly until the block slips">
      <Icon name="rotate_right" size={20} /> {tilting ? "Stop tilting" : "Tilt until it slips"}
    </button>
  );
  const cutButton = pulley && (
    <button onClick={cut} disabled={m.cut} title="Cut the string between the block and the hanging mass">
      <Icon name="content_cut" size={20} /> {m.cut ? "String cut" : "Cut the string"}
    </button>
  );

  // Once it has stopped for good: a and the net force are zero, and the speed it hit with is kept beside v = 0.
  const aNow = m.ended ? 0 : f.a;
  const hit =
    m.ended && m.impact && !q ? (
      <>
        {m.impact.what[0].toUpperCase()}
        {m.impact.what.slice(1)} at <span className="sl-hit-speed">{n2(m.impact.speed)} m·s⁻¹</span>
      </>
    ) : null;
  const readouts = (
    <div className="sl-readouts">
      <div className="sl-readout">
        <span className="sl-readout-label">t</span>
        <span className="sl-readout-value">{n2(m.t)} s</span>
      </div>
      <div className="sl-readout">
        <span className="sl-readout-label">Δx (up +)</span>
        <span className="sl-readout-value">{q ? "?" : `${n2(displacement)} m`}</span>
      </div>
      <div className="sl-readout">
        <span className="sl-readout-label">v (up +)</span>
        <span className="sl-readout-value">{q ? "?" : `${n2(m.v)} m·s⁻¹`}</span>
        {hit && <span className="sl-hit">{hit}</span>}
      </div>
      <div className="sl-readout">
        <span className="sl-readout-label">a (up +)</span>
        <span className="sl-readout-value">{q ? "?" : `${n2(aNow)} m·s⁻²`}</span>
      </div>
      <div className="sl-readout sl-state">
        <span className="sl-readout-label">The block</span>
        <span className="sl-readout-value small-value">{q && m.t === 0 ? "Will it move?" : stateText(f, m, p)}</span>
      </div>
    </div>
  );

  const questionButton = (
    <button onClick={() => s.setOptions({ question: !q })}>
      <Icon name={q ? "visibility" : "quiz"} size={20} /> {q ? "Show the numbers" : "Question mode"}
    </button>
  );
  const resetButton = (
    <button onClick={reset} disabled={m.t === 0 && !tilting && m.v === p.v0}>
      <Icon name="restart_alt" size={20} /> Reset
    </button>
  );
  const sketch = (
    <canvas ref={sketchRef} className="sl-sketch" role="img" aria-label={`A ${formatNumber(p.mass, 2)} kg block on a ${formatNumber(p.angle, 1)}° slope. ${stateText(f, m, p)}.`} />
  );
  const slippedNote = slipped !== null && !q && (
    <>
      It slipped at θ = {formatFixed(slipped, 1)}°{!pulley && p.force === 0 && <> — tan {formatFixed(slipped, 1)}° = {formatFixed(Math.tan((slipped * Math.PI) / 180), 2)} = μₛ</>}.
    </>
  );
  const liftedNote = f.state === "lifted" && "The applied force lifts the block off the slope — make F smaller or its angle to the slope smaller.";

  if (classView) {
    const pick = classGraphFor(o.classGraph, pulley);
    const shownGraph = pick === "vt" ? "The block's velocity against time, up the slope positive" : `Free-body diagram: ${pick === "resolved" ? "the block, resolved along the slope" : pick === "hanging" ? "the hanging mass" : "the block"}, drawn to scale`;
    const value = (v: string, unit: string) => (q ? "?" : <>{v} <small>{unit}</small></>);
    const friction = p.frictionless ? "0,00" : n2(Math.abs(fShown.friction));
    const readoutList: TeacherReadout[] = [
      {
        id: "v",
        label: "Velocity (up +)",
        value: (
          <>
            {value(n2(m.v), "m·s⁻¹")}
            {hit && <span className="sl-hit">{hit}</span>}
          </>
        ),
      },
      { id: "a", label: "Acceleration (up +)", value: value(n2(aNow), "m·s⁻²") },
      { id: "net", label: "Net force (up +)", value: value(n2(m.ended ? 0 : fShown.net), "N") },
      { id: "friction", label: fShown.isStatic ? "Static friction" : "Friction", value: value(friction, "N") },
      { id: "normal", label: "Normal force", value: value(n2(fShown.normal), "N") },
      { id: "t", label: "Time", value: <>{n2(m.t)} <small>s</small></> },
    ];
    const along = ["a", "net", "friction", "normal"];
    const nowLine = (
      <>
        {slippedNote && <strong>{slippedNote} </strong>}
        {liftedNote || `${q && m.t === 0 ? "Will it move?" : stateText(f, m, p)}.`}
      </>
    );
    return (
      <TeacherMode
        tool="inclined-plane"
        title="Inclined Plane"
        picture={sketch}
        graph={<canvas ref={classGraphRef} className="sl-graph" role="img" aria-label={shownGraph} />}
        graphPicker={
          <Segmented<ClassGraph>
            small
            label="Beside the readouts"
            options={pulley ? CLASS_GRAPHS : CLASS_GRAPHS.filter((g) => g.value !== "hanging")}
            value={pick}
            onChange={(v) => s.setOptions({ classGraph: v })}
          />
        }
        readouts={readoutList}
        now={q ? null : nowLine}
        onClose={closeClassView}
        bar={
          <>
            {runButton}
            {resetButton}
            {tiltButton}
            {cutButton}
            {questionButton}
          </>
        }
        controls={
          <>
            <Segmented
              small
              label="Set-up"
              options={[
                { value: "block", label: "Block on its own" },
                { value: "pulley", label: "With a hanging mass" },
              ]}
              value={p.setup}
              onChange={(v) => s.setParams({ setup: v })}
            />
            <TeacherSlider label="Angle θ" unit="°" value={p.angle} min={0} max={MAX_ANGLE} step={0.5} decimals={1} affects={along} onChange={(v) => !tilting && s.setParams({ angle: v })} />
            <TeacherSlider label="Mass of the block" unit="kg" value={p.mass} min={0.5} max={Math.max(20, p.mass)} step={0.5} decimals={1} affects={along} onChange={(v) => s.setParams({ mass: v })} />
            {pulley && (
              <TeacherSlider label="Hanging mass" unit="kg" value={p.hangingMass} min={0.5} max={Math.max(20, p.hangingMass)} step={0.5} decimals={1} affects={along} onChange={(v) => s.setParams({ hangingMass: v })} />
            )}
            {!p.frictionless && (
              <>
                <TeacherSlider label="μₛ (static)" unit="" value={p.muS} min={0} max={Math.max(1, p.muS)} step={0.01} decimals={2} affects={along} onChange={(v) => s.setParams({ muS: v })} />
                <TeacherSlider label="μₖ (kinetic)" unit="" value={p.muK} min={0} max={Math.max(1, p.muK)} step={0.01} decimals={2} affects={along} onChange={(v) => s.setParams({ muK: v })} />
              </>
            )}
            {!pulley && (
              <TeacherSlider label="Applied force F" unit="N" value={p.force} min={0} max={Math.max(100, p.force)} step={0.5} decimals={1} affects={along} onChange={(v) => s.setParams({ force: v })} />
            )}
            <div className="sl-tm-checks">
              <label className="sim-check">
                <input type="checkbox" checked={p.frictionless} onChange={(e) => s.setParams({ frictionless: e.target.checked })} />
                Frictionless
              </label>
              <label className="sim-check">
                <input type="checkbox" checked={o.forcesInPicture} onChange={(e) => s.setOptions({ forcesInPicture: e.target.checked })} />
                Forces on the block
              </label>
              <label className="sim-check">
                <input type="checkbox" checked={o.sizes} onChange={(e) => s.setOptions({ sizes: e.target.checked })} />
                Sizes on the diagram
              </label>
            </div>
            <div className="sl-tm-speed">
              <span className="sim-field-label">Speed</span>
              <Segmented small label="Running speed" options={SPEEDS} value={speed} onChange={s.setSpeed} />
            </div>
          </>
        }
      />
    );
  }

  return (
    <div className="slope-sim">
      <div className="sl-controls">
        <div className="panel">
          <div className="row">
            {runButton}
            {resetButton}
          </div>
          <div className="row sl-row">
            {tiltButton}
            {cutButton}
          </div>
          <div className="row sl-row">
            <span className="sl-field-label">Speed</span>
            <Segmented small label="Running speed" options={SPEEDS} value={speed} onChange={s.setSpeed} />
          </div>
          <div className="row sl-row">
            <button onClick={openClassView} title="Teacher mode: the slope big, with a free-body diagram or the v–t graph and the controls beside it">
              <Icon name="co_present" size={20} /> Show to class
            </button>
          </div>
          <div className="row sl-row">
            <button className="small" disabled={busy} onClick={() => void save("sketch")}>
              <Icon name="save" size={18} /> Save the sketch…
            </button>
            <button className="small" disabled={busy} onClick={() => void save("fbd")}>
              <Icon name="save" size={18} /> Save the diagrams…
            </button>
          </div>
          {status && <div className="sl-status muted">{status}</div>}
        </div>

        <div className="panel">
          <h3>Examples</h3>
          <select aria-label="Example" className="sl-select" value={s.exampleId} onChange={(e) => loadExample(e.target.value)}>
            <option value="">Choose an example…</option>
            {EXAMPLES.map((e) => (
              <option key={e.id} value={e.id}>
                {e.name}
              </option>
            ))}
          </select>
          {example && (
            <p className="muted sl-note">
              <Sub text={example.note} />
            </p>
          )}
        </div>

        <div className="panel">
          <h3>The slope</h3>
          <div className="sl-seg">
            <Segmented
              small
              label="Set-up"
              options={[
                { value: "block", label: "Block on its own" },
                { value: "pulley", label: "With a hanging mass" },
              ]}
              value={p.setup}
              onChange={(v) => s.setParams({ setup: v })}
            />
          </div>
          <NumberField label="Angle θ" unit="°" value={p.angle} min={0} max={MAX_ANGLE} step={0.5} slider disabled={tilting} onChange={(v) => s.setParams({ angle: v })} />
          <NumberField label="Mass of the block" unit="kg" value={p.mass} min={0.1} max={100} step={0.1} slider onChange={(v) => s.setParams({ mass: v })} />
          {pulley && (
            <NumberField label="Hanging mass" unit="kg" value={p.hangingMass} min={0.1} max={100} step={0.1} slider onChange={(v) => s.setParams({ hangingMass: v })} />
          )}
          <label className="sl-check">
            <input type="checkbox" checked={p.frictionless} onChange={(e) => s.setParams({ frictionless: e.target.checked })} />
            Frictionless
          </label>
          {!p.frictionless && (
            <>
              <NumberField label="μₛ (static)" unit="" value={p.muS} min={0} max={1.5} step={0.01} slider onChange={(v) => s.setParams({ muS: v })} />
              <NumberField label="μₖ (kinetic)" unit="" value={p.muK} min={0} max={1.5} step={0.01} slider onChange={(v) => s.setParams({ muK: v })} />
              {muSWarn && <p className="sl-warn">μₖ is usually smaller than μₛ: a block slides more easily than it starts.</p>}
            </>
          )}
        </div>

        {!pulley && (
          <div className="panel">
            <h3>Applied force F</h3>
            <NumberField label="F" unit="N" value={p.force} min={0} max={1000} step={0.5} slider onChange={(v) => s.setParams({ force: v })} />
            <div className="row sl-row">
              <span className="sl-field-label">Along the slope</span>
              <Segmented
                small
                label="Direction of the applied force"
                options={[
                  { value: "up", label: "Up" },
                  { value: "down", label: "Down" },
                ]}
                value={p.forceDir}
                onChange={(v) => s.setParams({ forceDir: v })}
              />
            </div>
            <NumberField label="Angle to the slope" unit="°" value={p.forceAngle} min={-90} max={90} step={1} slider onChange={(v) => s.setParams({ forceAngle: v })} />
            <p className="muted sl-note">
              Positive tilts F away from the slope (a pull); negative into it (a push).
              {p.angle > 0 && (
                <>
                  {" "}
                  <button className="text sl-inline" onClick={() => s.setParams({ forceAngle: -p.angle, forceDir: "up" })}>
                    Make it horizontal
                  </button>
                </>
              )}
            </p>
          </div>
        )}

        <div className="panel">
          <h3>The start</h3>
          <NumberField label="Slope length" unit="m" value={p.length} min={1} max={20} step={0.5} onChange={(v) => s.setParams({ length: v, start: Math.min(p.start, v) })} />
          <NumberField label="Start, from the bottom" unit="m" value={p.start} min={0} max={p.length} step={0.1} slider onChange={(v) => s.setParams({ start: v })} />
          <NumberField label="Starting velocity (up +)" unit="m·s⁻¹" value={p.v0} min={-20} max={20} step={0.1} slider onChange={(v) => s.setParams({ v0: v })} />
        </div>

        <div className="panel">
          <h3>Display</h3>
          <div className="row sl-row">
            <span className="sl-field-label">Label the forces with</span>
            <Segmented<LabelStyle>
              small
              label="Force labels"
              options={[
                { value: "symbols", label: "Symbols" },
                { value: "words", label: "Words" },
              ]}
              value={o.labels}
              onChange={(v) => s.setOptions({ labels: v })}
            />
          </div>
          <label className="sl-check">
            <input type="checkbox" checked={o.sizes} onChange={(e) => s.setOptions({ sizes: e.target.checked })} />
            Write each force's size on the diagrams
          </label>
          <label className="sl-check">
            <input type="checkbox" checked={o.forcesInPicture} onChange={(e) => s.setOptions({ forcesInPicture: e.target.checked })} />
            Draw the forces on the block in the picture too
          </label>
          <label className="sl-check">
            <input type="checkbox" checked={o.velocity} onChange={(e) => s.setOptions({ velocity: e.target.checked })} />
            Show the velocity arrow
          </label>
          <label className="sl-check">
            <input type="checkbox" checked={o.angleValue} onChange={(e) => s.setOptions({ angleValue: e.target.checked })} />
            Write the angle's value (or just θ)
          </label>
          <label className="sl-check">
            <input type="checkbox" checked={q} onChange={(e) => s.setOptions({ question: e.target.checked })} />
            Question mode: hide the numbers and the memo
          </label>
        </div>
      </div>

      <div className="sl-main" tabIndex={0} role="region" aria-label="Pictures and results">
        <div className="sl-board">
          <div className="sl-sketch-box">{sketch}</div>
          {readouts}
          {slippedNote && <p className="sl-banner">{slippedNote}</p>}
          {liftedNote && <p className="sl-warn">{liftedNote}</p>}
          <div className="sl-fbd-box">
            <canvas ref={fbdRef} className="sl-fbd" role="img" aria-label="Free-body diagrams of the block, drawn to scale" />
          </div>
        </div>

        <div className="panel sl-graph-panel">
          <h3>Velocity–time graph</h3>
          {/* In a box of its own, so the canvas is sized to the panel's inside, not across its padding. */}
          <div className="sl-graph-box">
            <canvas ref={graphRef} className="sl-graph" role="img" aria-label="The block's velocity against time, up the slope positive" />
          </div>
        </div>
        <div className="panel sl-memo">
          {q ? (
            <p className="muted sl-hidden">Question mode: the working is hidden. Switch it off to show the memo.</p>
          ) : (
            <>
              <h3>The memo{m.t > 0 ? `, at t = ${n2(m.t)} s` : ""}</h3>
              <dl className="sl-steps">
                {steps.map((st) => (
                  <Fragment key={st.head}>
                    <dt>{st.head}</dt>
                    <dd>
                      {st.lines.map((l, i) => (
                        <div key={i}>
                          <Sub text={l} />
                        </div>
                      ))}
                    </dd>
                  </Fragment>
                ))}
              </dl>
              <p className="muted sl-note">
                g = {formatNumber(G, 1)} m·s⁻², as on the data sheet.
                {pulley ? " The string is light and inextensible and the pulley frictionless." : ""} The free-body diagrams are drawn to scale.
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

