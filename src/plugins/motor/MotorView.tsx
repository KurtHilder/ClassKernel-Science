// DC Motor: a coil between the poles of a magnet, fed through a split-ring
// commutator from a battery. Close the switch and the forces on the coil's
// sides turn it; change the voltage, the field, the coil, the load, reverse
// the battery or swap the poles and watch the force, the turning effect and
// the speed change. Graphs of the torque against the angle turned, and of the
// speed and the current against time.

import { Fragment, ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { useAppPick } from "../../store/appStore";
import { savePluginFile } from "../host";
import { canvasToPng, mm } from "../png";
import { formatFixed, formatNumber } from "../numbers";
import { enterFullscreen, restoreWindow } from "../../lib/teachingWindow";
import Icon from "../../components/Icon";
import Segmented from "../../components/Segmented";
import { isNarrow, printCanvas, sizeCanvas } from "../shared/canvas";
import { Memo, NumberField } from "../shared/SimControls";
import { useRedraw } from "../shared/useRedraw";
import TeacherMode, { TeacherReadout, TeacherSlider } from "../shared/TeacherMode";
import TimeControls, { useStepKeys } from "../shared/TimeControls";
import { stepTime } from "../shared/timeSteps";
import { KEEP, MotorState, SLOWS, Sample, backEmf, current, direction, forceOnP, memo, motorTorque, position, rpm, run, sampleIndex, sampleOf, sideCurrent, sideForce, startState, stateAt, turnedDeg, clockwise } from "./motor";
import { APP_H, APP_W, GRAPH_H, GRAPH_W, GraphData, Look, SMALL_H, SMALL_W, drawGraph, drawMotor } from "./drawing";
import { GRAPHS, GraphKind, HandRule, useMotor } from "./motorStore";
import "../shared/sim-controls.css";
import "./motor.css";

const PRINT_MM_PER_UNIT = 0.15;

const POINTS: Array<[string, string]> = [
  ["The motor effect", "A conductor carrying a current in a magnetic field feels a force. Its size is F = BIL when the conductor is at right angles to the field, so a coil of N turns has NBIL on each side."],
  ["Direction", "The force is at right angles to both the current and the field. Reverse either one and the force reverses; reverse both and it doesn't."],
  ["Turning", "The currents in the coil's two sides are opposite, so the forces on them are opposite: together they turn the coil. The turning effect is largest with the coil's plane along the field and zero with it perpendicular."],
  ["Split ring", "The split-ring commutator reverses the current in the coil every half turn, just as the plane passes perpendicular to the field, so the coil keeps turning the same way."],
  ["Faster", "A bigger current (more voltage), a stronger field, more turns or a bigger coil give a bigger force and a faster motor."],
];

const ASK: Array<[string, string]> = [
  ["What would happen with slip rings instead of a split ring?", "The current in the coil would never reverse, so after half a turn the forces would turn it back: it would rock to and fro and stop with its plane perpendicular to the field."],
  ["Name two ways to make the motor turn the other way.", "Reverse the battery (the current) or swap the poles (the field). Doing both keeps it turning the same way."],
  ["Why might the motor not start when the switch is closed?", "If the coil's plane is perpendicular to the field, the forces on its sides line up through the axis: there is no turning effect (the dead spot)."],
  ["Name three ways to make the motor turn faster.", "More voltage (a bigger current), a stronger magnet, more turns on the coil, or a bigger coil."],
];

const RULES: Array<{ value: HandRule; label: string }> = [
  { value: "right", label: "Right-hand rule" },
  { value: "fleming", label: "Fleming's left hand" },
];

/** What the readouts and words show, refreshed a few times a second. */
interface Snap {
  t: number;
  theta: number;
  omega: number;
  /** The run kept to step through, s: from start to end. */
  start: number;
  end: number;
}

const SLOW_OPTIONS = SLOWS.map((v) => ({ value: v as number, label: `${v}×` }));

export default function MotorView() {
  const { showToast } = useAppPick("showToast");
  const s = useMotor();
  const { params: p, options: o, on } = s;
  const q = o.question;

  const [classView, setClassView] = useState(false);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [snap, setSnap] = useState<Snap>({ t: 0, theta: startState().theta, omega: 0, start: 0, end: 0 });
  const sceneRef = useRef<HTMLCanvasElement | null>(null);
  const graphRef = useRef<HTMLCanvasElement | null>(null);
  const redraw = useRedraw(sceneRef, graphRef);
  const classViewRef = useRef(classView);
  classViewRef.current = classView;
  const sim = useRef<MotorState>(startState());
  /** The run so far (the last KEEP seconds of it), a sample every half millisecond, to draw the graphs and to step back through. */
  const samples = useRef<Sample[]>([]);

  /** The current as the readouts show it, for the ammeter: so the two always agree. */
  const meter = useRef(0);

  const snapNow = useCallback(() => {
    const m = sim.current;
    const st = useMotor.getState();
    meter.current = current(st.params, m.theta, m.omega, st.on);
    const all = samples.current;
    const start = all.length ? all[0].t : 0;
    const end = all.length ? all[all.length - 1].t : m.t;
    setSnap((old) => (old.t === m.t && old.theta === m.theta && old.omega === m.omega && old.start === start && old.end === end ? old : { t: m.t, theta: m.theta, omega: m.omega, start, end }));
  }, []);

  /** The motor runs on from where it is for dt (real) seconds, with the settings as they are, adding to the run. */
  const advance = (dt: number) => {
    const st = useMotor.getState();
    const { state, samples: fresh } = run(st.params, sim.current, st.on, dt);
    sim.current = state;
    const all = samples.current;
    for (const x of fresh) all.push(x);
    // The moment it reached too, so the run ends where the motor is.
    if (!all.length || all[all.length - 1].t < state.t - 1e-9) all.push(sampleOf(st.params, state, st.on));
    // Let go of the start of a long run, a second at a time.
    if (all[0].t < state.t - KEEP - 1) all.splice(0, sampleIndex(all, state.t - KEEP));
  };

  // Start again: the coil back along the field, at rest, and the graphs cleared.
  useEffect(() => {
    const st = useMotor.getState();
    sim.current = startState();
    samples.current = [sampleOf(st.params, sim.current, st.on)];
    snapNow();
  }, [s.resets, snapNow]);

  // Stepped back and then changed (the switch, a value): the run from here on is the new one.
  useEffect(
    () =>
      useMotor.subscribe((st, old) => {
        if (st.params === old.params && st.on === old.on) return;
        const all = samples.current;
        const now = sim.current;
        if (all.length && all[all.length - 1].t > now.t + 1e-9) all.splice(sampleIndex(all, now.t + 1e-9));
        if (!all.length || all[all.length - 1].t < now.t - 1e-9) all.push(sampleOf(st.params, now, st.on));
        snapNow();
      }),
    [snapNow],
  );

  // The run loop: the motor run on in real time, shown slowed down.
  useEffect(() => {
    let frame = 0;
    let last = performance.now();
    let lastSnap = 0;
    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const st = useMotor.getState();
      const moving = st.on || sim.current.omega !== 0;
      if (moving && !st.paused) {
        // Carrying on from a moment stepped back to: the run from there on is run again.
        const all = samples.current;
        if (all.length && all[all.length - 1].t > sim.current.t + 1e-9) all.splice(sampleIndex(all, sim.current.t + 1e-9));
        advance(dt / st.options.slow);
        redraw.mark();
      }
      if (redraw.due()) draw();
      if (now - lastSnap > 120) {
        lastSnap = now;
        snapNow();
      }
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---------- choosing a moment ----------

  /** To a moment in the run, paused there: one kept, or further on (the motor runs on to it). */
  const goTo = useCallback(
    (t: number) => {
      const st = useMotor.getState();
      if (!st.paused) st.setPaused(true);
      const all = samples.current;
      const start = all.length ? all[0].t : 0;
      const target = Math.max(start, t);
      const kept = stateAt(all, target);
      if (kept) sim.current = kept;
      else {
        // Past the end of the run: from its end, on to the moment.
        const last = all[all.length - 1];
        if (last) sim.current = { t: last.t, theta: last.theta, omega: last.omega };
        if (target > sim.current.t) advance(target - sim.current.t);
      }
      snapNow();
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [snapNow],
  );

  /** A step back or on, from wherever the run is: it pauses there. */
  const stepBy = useCallback(
    (dir: 1 | -1) => {
      const st = useMotor.getState();
      goTo(stepTime(sim.current.t, st.options.step, dir, Number.MAX_SAFE_INTEGER));
    },
    [goTo],
  );
  useStepKeys(stepBy);

  const lookOf = (screen: boolean): Look => {
    const st = useMotor.getState();
    const oo = st.options;
    return { screen, current: oo.current, forces: oo.forces && !oo.question, hand: oo.hand, rule: oo.rule, question: oo.question, slow: oo.slow, paused: st.paused, meter: meter.current };
  };

  const graphData = (): GraphData => {
    const st = useMotor.getState();
    // The run up to the moment shown (it may have been stepped back).
    const all = samples.current;
    const now = sim.current.t;
    const upTo = all.length && all[all.length - 1].t <= now + 1e-9 ? all : all.slice(0, sampleIndex(all, now + 1e-9));
    return { kind: st.options.graph, params: st.params, theta: sim.current.theta, omega: sim.current.omega, on: st.on, samples: upTo, t: now };
  };

  const draw = () => {
    const st = useMotor.getState();
    const fit = classViewRef.current;
    const look = lookOf(true);
    const scene = sceneRef.current && sizeCanvas(sceneRef.current, APP_W, APP_H, fit);
    if (scene) drawMotor(scene, st.params, sim.current.theta, sim.current.omega, st.on, look);
    const small = fit || isNarrow(graphRef.current);
    const graph = graphRef.current && (small ? sizeCanvas(graphRef.current, SMALL_W, SMALL_H, fit) : sizeCanvas(graphRef.current, GRAPH_W, GRAPH_H, false));
    if (graph) drawGraph(graph, graphData(), { ...look, values: st.options.values }, small);
  };

  // ---------- actions ----------

  const openClassView = () => {
    setClassView(true);
    void enterFullscreen();
  };
  const closeClassView = useCallback(() => {
    setClassView(false);
    void restoreWindow();
  }, []);
  useEffect(() => () => void (classViewRef.current && restoreWindow()), []);

  const save = async (what: "picture" | "graph") => {
    setBusy(true);
    setStatus("Saving…");
    try {
      const [W, H] = what === "picture" ? [APP_W, APP_H] : [GRAPH_W, GRAPH_H];
      const { canvas, ctx } = printCanvas(W, H, mm(PRINT_MM_PER_UNIT));
      const look = lookOf(false);
      if (what === "picture") drawMotor(ctx, p, sim.current.theta, sim.current.omega, on, look);
      else drawGraph(ctx, graphData(), { ...look, values: o.values });
      const bytes = await canvasToPng(canvas);
      const name = what === "picture" ? "dc_motor.png" : `dc_motor_${o.graph}_graph.png`;
      const outcome = await savePluginFile({ name, extension: "png", label: "PNG image", bytes });
      setStatus(outcome.message);
      if (outcome.ok) showToast(`Saved ${name}`);
    } catch (e) {
      console.error("DC motor picture save failed", e);
      setStatus(`Could not save the picture: ${e}`);
    } finally {
      setBusy(false);
    }
  };

  // ---------- what to show ----------

  const { theta, omega } = snap;
  const paused = s.paused;
  const i = current(p, theta, omega, on);
  const f = sideForce(p, i);
  const tq = clockwise(motorTorque(p, theta, i));
  const speed = rpm(omega);
  const eb = backEmf(p, theta, omega);
  const turned = turnedDeg(theta);
  const fmt = (n: number, dp: number) => formatNumber(Math.abs(n) < 10 ** -(dp + 1) ? 0 : n, dp);
  /** A reading with its unit smaller, so it stays on one line; "?" in Question mode. */
  const reading = (v: string, unit: string): ReactNode =>
    q ? (
      "?"
    ) : (
      <>
        {v} <small>{unit}</small>
      </>
    );

  const readoutList: TeacherReadout[] = [
    { id: "current", label: "Current", value: reading(fmt(i, 2), "A") },
    { id: "force", label: "Force on one side", value: reading(fmt(f, 3), "N") },
    { id: "torque", label: "Torque (turning effect)", value: reading(fmt(Math.abs(tq), 4), "N·m") },
    { id: "speed", label: "Speed", value: reading(formatNumber(Math.round(Math.abs(speed)), 0), "rpm") },
    { id: "angle", label: "Angle turned", value: `${Math.round(turned) % 360}°` },
    {
      id: "time",
      label: "Time",
      value: (
        <>
          {formatFixed(snap.t, 3)} <small>s</small>
        </>
      ),
    },
    ...(p.backEmf ? [{ id: "emf", label: "Back emf", value: reading(fmt(Math.abs(eb), 2), "V") }] : []),
  ];

  const dirWord = direction(p) < 0 ? "clockwise" : "anticlockwise";
  const sc = sideCurrent(p, theta, i);
  const fP = forceOnP(p, theta, i);
  let now: string;
  if (!on && omega === 0) now = "The switch is open: no current flows, so there is no force on the coil. Close the switch to start the motor.";
  else if (!on) now = "The switch is open: no current, no force. The coil runs on and slows down as friction stops it.";
  else if (omega === 0 && position(theta) === "perpendicular")
    now = "The coil's plane is perpendicular to the field: the forces on P and Q line up through the axis and can't turn it (the dead spot). Start again puts it back along the field.";
  else if (omega === 0) now = "The load and friction are bigger than the turning effect: the motor stalls. Lower the load or raise the voltage.";
  else {
    now = `The current in side P is ${sc > 0 ? "out of" : "into"} the page, so the force on P is ${fP > 0 ? "up" : "down"} and on Q ${fP > 0 ? "down" : "up"}: the coil turns ${dirWord}. Each half turn the split ring reverses the current, so it keeps turning the same way.`;
    if (p.backEmf) now += " As it speeds up, the turning coil induces a back emf that opposes the battery, so the current falls.";
  }

  if (paused) now += " (Paused: step on or back a millisecond at a time, or Carry on.)";

  const steps = memo(p, theta, omega, on);
  const model = `The motor is a small one, turning a few thousand times a minute, so the picture is slowed down (${o.slow} times now; choose 10 to 250 times); the speeds, times and graphs are the real ones, and so is the time you step through. The coil is square; each side in the field is as long as the coil is wide. The load is a steady turning effect against the motion.${p.backEmf ? " Back emf goes beyond the SAG: it is here to show why a real motor's current falls as it speeds up." : ""}`;

  const switchButton = (
    <button className="primary" onClick={() => s.setOn(!on)}>
      <Icon name={on ? "pause" : "bolt"} size={20} /> {on ? "Open the switch" : "Close the switch"}
    </button>
  );
  const pauseButton = (
    <button
      onClick={() => {
        s.setPaused(!paused);
        snapNow();
      }}
      title={paused ? "Run on from this moment" : "Stop the motor in time, to look or to step through it"}>
      <Icon name={paused ? "play_arrow" : "pause"} size={20} /> {paused ? "Carry on" : "Pause"}
    </button>
  );
  const slowPicker = <Segmented<number> small label="Slowed down" options={SLOW_OPTIONS} value={o.slow} onChange={(v) => s.setOptions({ slow: v })} />;
  const timeStrip = <TimeControls t={snap.t} start={snap.start} end={Math.max(snap.end, snap.t)} step={o.step} onStep={stepBy} onGo={goTo} onStepSize={(v) => s.setOptions({ step: v })} />;
  const reverseButton = (
    <button onClick={() => s.setParams({ reversed: !p.reversed })} title="Turn the battery round">
      <Icon name="swap_horiz" size={20} /> Reverse the battery
    </button>
  );
  const againButton = (
    <button onClick={s.reset} title="Open the switch and put the coil back along the field">
      <Icon name="restart_alt" size={20} /> Start again
    </button>
  );
  const questionButton = (
    <button onClick={() => s.setOptions({ question: !q })}>
      <Icon name={q ? "visibility" : "quiz"} size={20} /> {q ? "Show the answers" : "Question mode"}
    </button>
  );
  const graphPicker = (short: boolean) => (
    <Segmented<GraphKind> small label="The graph" options={GRAPHS.map((g) => ({ value: g.id, label: short ? g.short : g.name }))} value={o.graph} onChange={(v) => s.setOptions({ graph: v })} />
  );
  const check = (label: ReactNode, checked: boolean, onChange: (v: boolean) => void) => (
    <label className="sim-check">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  );
  const handControls = (
    <>
      {check("Show a hand rule", o.hand, (v) => s.setOptions({ hand: v }))}
      {o.hand && <Segmented<HandRule> small label="Which hand rule" options={RULES} value={o.rule} onChange={(v) => s.setOptions({ rule: v })} />}
    </>
  );

  const picture = <canvas ref={sceneRef} className="sim-canvas sim-picture" role="img" aria-label="A DC motor: a coil between the poles of a magnet, a split-ring commutator, brushes, a switch, an ammeter and a battery, and the coil seen along its axis" />;
  const graph = <canvas ref={graphRef} className="sim-canvas" role="img" aria-label={GRAPHS.find((g) => g.id === o.graph)!.name + " graph"} />;

  if (classView) {
    return (
      <TeacherMode
        tool="dc-motor"
        title="DC Motor"
        picture={picture}
        graph={graph}
        graphPicker={graphPicker(true)}
        readouts={readoutList.filter((x) => x.id !== "angle")}
        now={q ? null : now}
        onClose={closeClassView}
        under={timeStrip}
        bar={
          <>
            {switchButton}
            {pauseButton}
            {reverseButton}
            {againButton}
            {questionButton}
          </>
        }
        controls={
          <>
            <div className="dm-slow">
              <span className="sim-field-label">Slowed down</span>
              {slowPicker}
            </div>
            <TeacherSlider label="Voltage" unit="V" value={p.voltage} min={0} max={12} step={0.5} decimals={1} affects={["current", "force", "torque", "speed", "emf"]} onChange={(v) => s.setParams({ voltage: v })} />
            <TeacherSlider label="Magnetic field" unit="T" value={p.field} min={0} max={0.5} step={0.01} decimals={2} affects={["force", "torque", "speed", "emf"]} onChange={(v) => s.setParams({ field: v })} />
            <TeacherSlider label="Turns" unit="" value={p.turns} min={1} max={100} step={1} decimals={0} affects={["force", "torque", "speed", "emf"]} onChange={(v) => s.setParams({ turns: v })} />
            <TeacherSlider label="Load" unit="N·m" value={p.load} min={0} max={0.05} step={0.001} decimals={3} affects={["speed", "current"]} onChange={(v) => s.setParams({ load: v })} />
            <div className="dm-checks">
              {check("Swap the poles", p.swapped, (v) => s.setParams({ swapped: v }))}
              {check("Back emf", p.backEmf, (v) => s.setParams({ backEmf: v }))}
              {check("Forces", o.forces, (v) => s.setOptions({ forces: v }))}
            </div>
            {handControls}
          </>
        }
      />
    );
  }

  return (
    <div className="sim-tool dc-motor">
      <div className="sim-controls">
        <div className="panel">
          <div className="row sim-row">
            {switchButton}
            {againButton}
          </div>
          <div className="row sim-row">
            {pauseButton}
            {reverseButton}
          </div>
          <div className="dm-slow">
            <span className="sim-field-label">Slowed down</span>
            {slowPicker}
          </div>
          <div className="row sim-row">
            {questionButton}
            <button onClick={openClassView} title="Teacher mode: the motor big, with the graph and the controls beside it">
              <Icon name="co_present" size={20} /> Show to class
            </button>
          </div>
          <div className="row sim-row">
            <button className="small" disabled={busy} onClick={() => void save("picture")}>
              <Icon name="save" size={18} /> Save the picture…
            </button>
            <button className="small" disabled={busy} onClick={() => void save("graph")}>
              <Icon name="save" size={18} /> Save the graph…
            </button>
          </div>
          {status && <div className="sim-status muted">{status}</div>}
        </div>

        <div className="panel">
          <h3>The battery</h3>
          <NumberField label="Voltage" unit="V" value={p.voltage} min={0} max={12} step={0.5} decimals={1} slider onChange={(v) => s.setParams({ voltage: v })} />
          <NumberField label="The coil's resistance" unit="Ω" value={p.resistance} min={0.5} max={10} step={0.5} decimals={1} slider onChange={(v) => s.setParams({ resistance: v })} />
          {check("Battery reversed", p.reversed, (v) => s.setParams({ reversed: v }))}
        </div>

        <div className="panel">
          <h3>The magnet</h3>
          <NumberField label="Magnetic field, B" unit="T" value={p.field} min={0} max={0.5} step={0.01} decimals={2} slider onChange={(v) => s.setParams({ field: v })} />
          {check("Swap the poles", p.swapped, (v) => s.setParams({ swapped: v }))}
        </div>

        <div className="panel">
          <h3>The coil</h3>
          <NumberField label="Turns, N" unit="" value={p.turns} min={1} max={100} step={1} decimals={0} slider onChange={(v) => s.setParams({ turns: Math.round(v) })} />
          <NumberField label="Side length, L" unit="cm" value={p.side * 100} min={2} max={10} step={0.5} decimals={1} slider onChange={(v) => s.setParams({ side: v / 100 })} />
        </div>

        <div className="panel">
          <h3>Load and friction</h3>
          <NumberField label="Load" unit="N·m" value={p.load} min={0} max={0.05} step={0.001} decimals={3} slider onChange={(v) => s.setParams({ load: v })} />
          <NumberField label="Friction" unit="N·m" value={p.friction} min={0} max={0.01} step={0.0005} decimals={4} slider onChange={(v) => s.setParams({ friction: v })} />
          {check("Back emf", p.backEmf, (v) => s.setParams({ backEmf: v }))}
          <p className="muted sim-note">The turning coil is also a generator: its emf opposes the battery, so the current falls as the motor speeds up. Beyond the SAG.</p>
          <button className="small" onClick={s.defaults}>
            <Icon name="restart_alt" size={18} /> Back to the first values
          </button>
        </div>

        <div className="panel">
          <h3>Show</h3>
          {check("The current", o.current, (v) => s.setOptions({ current: v }))}
          {check("The forces", o.forces, (v) => s.setOptions({ forces: v }))}
          {handControls}
          {check("Numbers on the graph's axes", o.values, (v) => s.setOptions({ values: v }))}
        </div>
      </div>

      <div className="sim-main">
        <div className="sim-board">
          <div className="sim-canvas-box">{picture}</div>
          {timeStrip}
          <div className="sim-seg dm-graph-picker">{graphPicker(false)}</div>
          <div className="sim-canvas-box">{graph}</div>
          <div className="sim-readouts">
            {readoutList.map((x) => (
              <div className="sim-readout" key={x.id}>
                <span className="sim-readout-label">{x.label}</span>
                <span className="sim-readout-value">{x.value}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="panel sim-notes">
          {q ? (
            <p className="muted sim-hidden">Question mode: the readings, the forces, the working and the explanations are hidden. Switch it off to show them.</p>
          ) : (
            <>
              <h3>What is happening</h3>
              <p className="sim-now">{now}</p>
              <h3>Key points</h3>
              <dl className="sim-steps">
                {POINTS.map(([k, v]) => (
                  <Fragment key={k}>
                    <dt>{k}</dt>
                    <dd>{v}</dd>
                  </Fragment>
                ))}
              </dl>
              <details className="dm-working">
                <summary>The working</summary>
                <Memo steps={steps} />
              </details>
            </>
          )}
          <h3>Ask the class</h3>
          <ul className="dm-ask">
            {ASK.map(([qn, a]) => (
              <li key={qn}>
                {qn}
                {!q && (
                  <details>
                    <summary>The answer</summary>
                    {a}
                  </details>
                )}
              </li>
            ))}
          </ul>
          {!q && <p className="muted sim-note">{model}</p>}
        </div>
      </div>
    </div>
  );
}
