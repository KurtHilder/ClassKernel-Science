import { PointerEvent as ReactPointerEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAppPick } from "../../store/appStore";
import { savePluginFile } from "../host";
import { canvasToPng, mm } from "../png";
import { formatFixed, formatNumber } from "../numbers";
import { enterFullscreen, restoreWindow } from "../../lib/teachingWindow";
import Icon from "../../components/Icon";
import Segmented from "../../components/Segmented";
import { printCanvas, sizeCanvas } from "../shared/canvas";
import { Memo, NumberField, Sub } from "../shared/SimControls";
import { HOLD_HEIGHT, Hold, Mat, Plan, RELEASES, Release, STEPS, canLetGo, plan, releaseMode, stateAt, stepTime } from "./trampoline";
import { GRAPH_H, GRAPH_W, GraphSize, SCENE_H, SCENE_W, drawGraphs, drawScene } from "./drawing";
import { Positive, memo, n2 } from "./memo";
import { useTrampoline } from "./trampolineStore";
import "../shared/sim-controls.css";
import "./trampoline.css";

const PRINT_MM_PER_UNIT = 0.2;

/** A speed with the way it is going: "4,85 m·s⁻¹ ↓". */
function speed(v: number): string {
  if (Math.abs(v) < 0.005) return "at rest";
  return `${n2(Math.abs(v))} m·s⁻¹ ${v > 0 ? "↑" : "↓"}`;
}

/** A step's size as the buttons say it: "1 ms", "10 ms", "0,1 s". */
function stepLabel(step: number): string {
  return step < 0.1 ? `${formatNumber(step * 1000, 0)} ms` : `${formatNumber(step, 1)} s`;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/**
 * The graphs' size in drawing units, from their box: as tall as the picture
 * beside them, or (under it, on a phone) a set height; their text at about
 * its own size, and never under 0,8 of it.
 */
function graphSize(graph: HTMLCanvasElement, scene: HTMLCanvasElement | null, fit: boolean): GraphSize | null {
  const box = graph.parentElement?.getBoundingClientRect();
  if (!box || box.width < 2) return null;
  if (fit && box.height > 2) {
    const k = clamp(box.height / GRAPH_H, 0.8, 1.6);
    return { w: box.width / k, h: box.height / k };
  }
  const sceneBox = scene?.parentElement?.getBoundingClientRect();
  const sceneH = scene ? parseFloat(scene.style.height) || 0 : 0;
  if (sceneBox && sceneH > 0 && Math.abs(sceneBox.top - box.top) < 2) {
    const k = clamp(sceneH / GRAPH_H, 0.8, 1.35);
    return { w: box.width / k, h: sceneH / k };
  }
  const k = clamp(box.width / 440, 0.8, 1);
  return { w: box.width / k, h: 620 };
}

/**
 * One step back or on a press (or with Enter or Space), and on and on while
 * it is held down.
 */
function StepButton({ dir, step, onStep }: { dir: 1 | -1; step: number; onStep: (dir: 1 | -1) => void }) {
  const timer = useRef<number | null>(null);
  // A press held long enough to repeat has done its steps: the click that ends it adds none.
  const repeated = useRef(false);
  const stop = () => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
  };
  useEffect(() => stop, []);
  const hold = (e: ReactPointerEvent) => {
    if (e.button !== 0) return;
    repeated.current = false;
    stop();
    const again = (delay: number) => {
      timer.current = window.setTimeout(() => {
        repeated.current = true;
        onStep(dir);
        again(60);
      }, delay);
    };
    again(450);
  };
  const label = stepLabel(step);
  const name = `${dir < 0 ? "Back" : "Forward"} ${label}`;
  return (
    <button
      className="tr-step"
      onPointerDown={hold}
      onPointerUp={stop}
      onPointerLeave={stop}
      onPointerCancel={stop}
      onContextMenu={(e) => e.preventDefault()}
      onClick={(e) => {
        if (e.detail === 0 || !repeated.current) onStep(dir);
        repeated.current = false;
      }}
      aria-label={name}
      title={`${name} (${dir < 0 ? "←" : "→"} key; hold to keep going)`}
    >
      {dir < 0 && <Icon name="chevron_left" size={20} />}
      {dir < 0 ? "−" : "+"}
      {label}
      {dir > 0 && <Icon name="chevron_right" size={20} />}
    </button>
  );
}

/**
 * A child bouncing on a trampoline lets go of a teddy bear: vertical
 * projectile motion, with the position, velocity and acceleration of both
 * drawn against time, and the memo.
 */
export default function TrampolineView() {
  const { showToast } = useAppPick("showToast");
  const s = useTrampoline();
  const { params: p, options: o, t, running, pressedAt } = s;
  const pl = useMemo(() => plan(p, pressedAt), [p, pressedAt]);
  const sg = o.positive === "up" ? 1 : -1;
  const q = o.question;
  const mode = releaseMode(p);
  const [classView, setClassView] = useState(false);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const sceneRef = useRef<HTMLCanvasElement | null>(null);
  const graphRef = useRef<HTMLCanvasElement | null>(null);

  // ---------- the run ----------

  const planRef = useRef<Plan>(pl);
  planRef.current = pl;
  const classViewRef = useRef(classView);
  classViewRef.current = classView;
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
    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const st = useTrampoline.getState();
      const plan = planRef.current;
      if (st.running) {
        const next = Math.min(plan.tEnd, st.t + dt * st.options.rate);
        st.setT(next);
        if (next >= plan.tEnd) st.setRunning(false);
        dirty.current = true;
      }
      if (!dirty.current) return;
      dirty.current = false;
      draw();
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, []);

  const draw = () => {
    const st = useTrampoline.getState();
    const plan = planRef.current;
    const fit = classViewRef.current;
    const sign = st.options.positive === "up" ? 1 : -1;
    const scene = sceneRef.current && sizeCanvas(sceneRef.current, SCENE_W, SCENE_H, fit);
    if (scene) drawScene(scene, st.params, plan, stateAt(st.params, plan, st.t), { screen: true, question: st.options.question, sign });
    const size = graphRef.current && graphSize(graphRef.current, sceneRef.current, fit);
    const graph = graphRef.current && size && sizeCanvas(graphRef.current, size.w, size.h, fit);
    if (graph && size) drawGraphs(graph, st.params, plan, st.t, { screen: true, values: st.options.values && !st.options.question, sign, show: { x: st.options.showX, v: st.options.showV, a: st.options.showA } }, size);
  };

  // ---------- choosing a moment ----------

  /** A step back or on, from wherever the run is: it pauses there. */
  const stepBy = useCallback((dir: 1 | -1) => {
    const st = useTrampoline.getState();
    st.goTo(stepTime(st.t, st.options.step, dir, planRef.current.tEnd));
  }, []);

  // The arrow keys step too, unless a field, a list or a slider has them.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.key !== "ArrowLeft" && e.key !== "ArrowRight") || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      const at = e.target as HTMLElement | null;
      if (at?.closest("input, select, textarea, [contenteditable='true'], [role='slider'], [role='radiogroup'], [role='tablist'], [role='dialog']")) return;
      e.preventDefault();
      stepBy(e.key === "ArrowLeft" ? -1 : 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [stepBy]);

  // ---------- actions ----------

  const finished = t >= pl.tEnd - 1e-9;
  const run = () => {
    if (!running && finished) {
      s.reset();
      s.setRunning(true);
      return;
    }
    s.setRunning(!running);
  };
  const letGoNow = canLetGo(p, pressedAt, t);

  const openClassView = () => {
    setClassView(true);
    void enterFullscreen();
  };
  const closeClassView = useCallback(() => {
    setClassView(false);
    void restoreWindow();
  }, []);
  useEffect(() => {
    if (!classView) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeClassView();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [classView, closeClassView]);
  useEffect(() => () => void (classViewRef.current && restoreWindow()), []);

  const save = async (what: "picture" | "graphs") => {
    setBusy(true);
    setStatus("Saving…");
    try {
      const [W, H] = what === "picture" ? [SCENE_W, SCENE_H] : [GRAPH_W, GRAPH_H];
      const { canvas, ctx } = printCanvas(W, H, mm(PRINT_MM_PER_UNIT));
      if (what === "picture") drawScene(ctx, p, pl, stateAt(p, pl, t), { screen: false, question: q, sign: sg });
      else drawGraphs(ctx, p, pl, t, { screen: false, values: o.values && !q, sign: sg, show: { x: o.showX, v: o.showV, a: o.showA } });
      const bytes = await canvasToPng(canvas);
      const name = what === "picture" ? `trampoline_${mode}.png` : `trampoline_${mode}_graphs.png`;
      const outcome = await savePluginFile({ name, extension: "png", label: "PNG image", bytes });
      setStatus(outcome.message);
      if (outcome.ok) showToast(`Saved ${name}`);
    } catch (e) {
      console.error("Trampoline picture save failed", e);
      setStatus(`Could not save the picture: ${e}`);
    } finally {
      setBusy(false);
    }
  };

  // ---------- panels ----------

  const steps = useMemo(() => memo(p, pl, o.positive), [p, pl, o.positive]);
  const now = stateAt(p, pl, t);
  const released = !now.teddy.held;
  const hidden = "?";
  const landed = pl.teddy?.landings.find((l) => l.t <= t + 1e-9);
  const readouts = (
    <div className="sim-readouts">
      <div className="sim-readout">
        <span className="sim-readout-label">Time</span>
        <span className="sim-readout-value">{formatFixed(t, 3)} s</span>
      </div>
      <div className="sim-readout">
        <span className="sim-readout-label">Child's velocity</span>
        <span className="sim-readout-value">{q && released ? hidden : speed(now.child.v)}</span>
      </div>
      <div className="sim-readout">
        <span className="sim-readout-label">Teddy's velocity</span>
        <span className="sim-readout-value">{q && released ? hidden : speed(now.teddy.v)}</span>
      </div>
      <div className="sim-readout">
        <span className="sim-readout-label">Teddy above the mat</span>
        <span className="sim-readout-value">{q && released ? hidden : `${n2(Math.max(0, now.teddy.y))} m`}</span>
      </div>
      <div className="sim-readout">
        <span className="sim-readout-label">Teddy hit the mat at</span>
        <span className="sim-readout-value">{!landed ? "—" : q ? hidden : `${n2(landed.speedIn)} m·s⁻¹`}</span>
      </div>
    </div>
  );

  const runButton = (
    <button className={running ? "" : "primary"} onClick={run}>
      <Icon name={running ? "pause" : "play_arrow"} size={20} /> {running ? "Pause" : "Run"}
    </button>
  );
  const resetButton = (
    <button onClick={s.reset}>
      <Icon name="restart_alt" size={20} /> Reset
    </button>
  );
  const letGoButton = mode === "button" && (
    <button className={letGoNow && running ? "primary tr-letgo" : "tr-letgo"} onClick={s.letGo} disabled={!letGoNow}>
      <Icon name="back_hand" size={20} /> Let go of the teddy
    </button>
  );

  // The time: a step back or on, a slider through the run, and the size of a step.
  const reach = Number.isFinite(pl.tEnd) ? pl.tEnd : Math.max(s.reached, t, 1);
  const timeStrip = (
    <div className="tr-time sim-wide" role="group" aria-label="Choose the moment">
      <StepButton dir={-1} step={o.step} onStep={stepBy} />
      <input
        type="range"
        className="tr-scrub"
        aria-label="Time into the run"
        aria-valuetext={`${formatFixed(t, 3)} s`}
        min={0}
        max={reach}
        step={o.step}
        value={Math.min(t, reach)}
        onChange={(e) => s.goTo(Math.min(pl.tEnd, Number(e.target.value)))}
      />
      <StepButton dir={1} step={o.step} onStep={stepBy} />
      <Segmented<number>
        small
        label="Step size"
        options={STEPS.map((v) => ({ value: v, label: stepLabel(v) }))}
        value={o.step}
        onChange={(v) => s.setOptions({ step: v })}
      />
    </div>
  );
  const questionButton = (
    <button onClick={() => s.setOptions({ question: !q })}>
      <Icon name={q ? "visibility" : "quiz"} size={20} /> {q ? "Show the answers" : "Question mode"}
    </button>
  );

  const releases = RELEASES.filter((r) => !(r.springyOnly && p.mat === "instant"));
  const a = `${sg > 0 ? "−" : ""}9,8 m·s⁻²`;

  return (
    <div className={`sim-tool trampoline ${classView ? "class-view" : ""}`}>
      {!classView && (
        <div className="sim-controls">
          <div className="panel">
            <div className="row sim-row">
              {runButton}
              {resetButton}
            </div>
            {letGoButton && <div className="row sim-row">{letGoButton}</div>}
            <div className="row sim-row">
              {questionButton}
              <button onClick={openClassView} title="Fill the screen so the class can see it">
                <Icon name="co_present" size={20} /> Show to class
              </button>
            </div>
            <div className="row sim-row">
              <button className="small" disabled={busy} onClick={() => void save("picture")}>
                <Icon name="save" size={18} /> Save the picture…
              </button>
              <button className="small" disabled={busy} onClick={() => void save("graphs")}>
                <Icon name="save" size={18} /> Save the graphs…
              </button>
            </div>
            {status && <div className="sim-status muted">{status}</div>}
            {pl.problem && <p className="sim-warn">{pl.problem}</p>}
          </div>

          <div className="panel">
            <h3>Letting go</h3>
            <select className="sim-select" aria-label="When the teddy is let go" value={mode} onChange={(e) => s.setParams({ release: e.target.value as Release })}>
              {releases.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.label}
                </option>
              ))}
            </select>
            <p className="muted sim-note">
              {mode === "button"
                ? "Press Let go of the teddy while it runs — or pause, step to the exact moment with − and + under the picture, then press it."
                : "On the second bounce, so the first shows the two moving together."}
            </p>
            <div className="row sim-row">
              <span className="sim-field-label">The teddy is held</span>
              <Segmented<Hold>
                small
                label="Where the teddy is held"
                options={[
                  { value: "head", label: "Above the head" },
                  { value: "chest", label: "At the chest" },
                ]}
                value={p.hold}
                onChange={(v) => s.setParams({ hold: v })}
              />
            </div>
            <p className="muted sim-note">
              Out in front, its base {formatNumber(HOLD_HEIGHT[p.hold], 2)} m above the child's feet, so it falls beside the child onto the mat.
            </p>
          </div>

          <div className="panel">
            <h3>The bounce</h3>
            <NumberField label="How high the child bounces" unit="m" value={p.bounceHeight} min={0.2} max={3} step={0.05} slider decimals={2} onChange={(v) => s.setParams({ bounceHeight: v })} />
            <p className="muted sim-note">The feet above the mat at the top of each bounce.</p>
            <NumberField label="Mass of the child" unit="kg" value={p.childMass} min={15} max={90} step={1} slider onChange={(v) => s.setParams({ childMass: v })} />
            <NumberField label="Mass of the teddy" unit="kg" value={p.teddyMass} min={0.1} max={5} step={0.1} onChange={(v) => s.setParams({ teddyMass: v })} />
            <div className="row sim-row">
              <span className="sim-field-label">The mat</span>
              <Segmented<Mat>
                small
                label="The mat"
                options={[
                  { value: "springy", label: "Springy" },
                  { value: "instant", label: "Instant bounce" },
                ]}
                value={p.mat}
                onChange={(v) => s.setParams({ mat: v })}
              />
            </div>
            <p className="muted sim-note">
              {p.mat === "springy"
                ? `The mat stretches and pushes back (k = 4 000 N·m⁻¹): ${n2(pl.cycle.contact)} s on the mat each bounce, sinking ${n2(pl.cycle.maxSqueeze)} m.`
                : "The velocity reverses in an instant, as the papers' bouncing-ball graphs draw it."}
            </p>
          </div>

          <div className="panel">
            <h3>Display</h3>
            <div className="row sim-row">
              <span className="sim-field-label">Positive is</span>
              <Segmented<Positive>
                small
                label="Sign convention"
                options={[
                  { value: "up", label: "Upwards" },
                  { value: "down", label: "Downwards" },
                ]}
                value={o.positive}
                onChange={(v) => s.setOptions({ positive: v })}
              />
            </div>
            <div className="row sim-row">
              <span className="sim-field-label">Speed</span>
              <Segmented<number>
                small
                label="Playback speed"
                options={[
                  { value: 1, label: "Real time" },
                  { value: 0.5, label: "½" },
                  { value: 0.25, label: "¼" },
                ]}
                value={o.rate}
                onChange={(v) => s.setOptions({ rate: v })}
              />
            </div>
            <label className="sim-check">
              <input type="checkbox" checked={o.showX} onChange={(e) => s.setOptions({ showX: e.target.checked })} />
              Position–time graph
            </label>
            <label className="sim-check">
              <input type="checkbox" checked={o.showV} onChange={(e) => s.setOptions({ showV: e.target.checked })} />
              Velocity–time graph
            </label>
            <label className="sim-check">
              <input type="checkbox" checked={o.showA} onChange={(e) => s.setOptions({ showA: e.target.checked })} />
              Acceleration–time graph
            </label>
            <label className="sim-check">
              <input type="checkbox" checked={o.values} onChange={(e) => s.setOptions({ values: e.target.checked })} />
              Numbers on the axes
            </label>
          </div>
        </div>
      )}

      <div className="sim-main">
        <div className={`sim-board tr-board ${classView ? "class-view" : ""}`}>
          <div className="sim-canvas-box">
            <canvas
              ref={sceneRef}
              className="sim-canvas sim-picture"
              role="img"
              aria-label={`A child of ${formatNumber(p.childMass, 1)} kg bouncing ${formatNumber(p.bounceHeight, 2)} m high on a trampoline, holding a teddy ${p.hold === "head" ? "above the head" : "at the chest"}`}
            />
          </div>
          <div className="sim-canvas-box tr-graph-box">
            <canvas ref={graphRef} className="sim-canvas" role="img" aria-label="Position, velocity and acceleration of the child and the teddy against time" />
          </div>
          {timeStrip}
          {readouts}
          {classView && (
            <div className="sim-class-bar">
              {runButton}
              {resetButton}
              {letGoButton}
              {questionButton}
              <button onClick={closeClassView} title="Back to the controls (Esc)" aria-label="Back to the controls">
                <Icon name="close" size={20} /> Close
              </button>
            </div>
          )}
        </div>

        {!classView && (
          <div className="panel sim-notes">
            {q ? (
              <p className="muted sim-hidden">Question mode: the working is hidden. Switch it off to show the memo.</p>
            ) : (
              <>
                <h3>The memo</h3>
                <Memo steps={steps} />
              </>
            )}
            <h3 style={{ marginTop: 14 }}>Exam points</h3>
            <dl className="sim-steps">
              <dt>Free fall</dt>
              <dd>Motion in which the only force acting is the gravitational force (the weight). Every object in free fall near the Earth has the same acceleration, g = 9,8 m·s⁻² downwards, whatever its mass — air resistance ignored.</dd>
              <dt>Letting go</dt>
              <dd>The teddy keeps the velocity it had in the child's hands: let go on the way up, it carries on rising before it falls. Only the force of the hands is taken away.</dd>
              <dt>At the top</dt>
              <dd>The velocity is zero for an instant, but the acceleration is still 9,8 m·s⁻² downwards: the v–t graph crosses the time axis without changing its gradient.</dd>
              <dt>The graphs</dt>
              <dd>
                <Sub text={`In free fall the v–t graph is a straight line with gradient a = ${a}, going up and coming down; the area under it is the displacement. The position–time graph is a parabola whose gradient is the velocity. The a–t graph is a horizontal line at ${a}.`} />
              </dd>
              <dt>Together</dt>
              <dd>While the child and the teddy are both in the air they have the same velocity and the same acceleration, so the gap between them stays the same and their v–t graphs lie on top of each other.</dd>
              <dt>On the mat</dt>
              <dd>The mat's upward force is greater than the weight, so the net force and the acceleration are upwards — even while the child is still moving down into it.</dd>
              <dt>Signs</dt>
              <dd>Choose a positive direction, say it, and keep it. With upwards positive, g and every downward velocity and displacement are negative.</dd>
            </dl>
          </div>
        )}
      </div>
    </div>
  );
}
