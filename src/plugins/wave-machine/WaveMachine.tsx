// The Wave Machine, for G10 waves: a continuous transverse or longitudinal
// wave (v = fλ), two pulses meeting (superposition), a pulse reflected at a
// fixed or a free end, and, as an extension, standing waves. A red particle
// shows that the rope only moves up and down (or back and forth) while the
// wave travels; its displacement is graphed against time.

import { Fragment, ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { useAppPick } from "../../store/appStore";
import { savePluginFile } from "../host";
import { canvasToPng, mm } from "../png";
import { formatFixed, formatNumber } from "../numbers";
import { enterFullscreen, restoreWindow } from "../../lib/teachingWindow";
import Icon from "../../components/Icon";
import Segmented from "../../components/Segmented";
import { isNarrow, printCanvas, sizeCanvas } from "../shared/canvas";
import { Memo, MemoStep, NumberField, Sub } from "../shared/SimControls";
import { usePhone } from "../shared/usePhone";
import { useRedraw } from "../shared/useRedraw";
import TeacherMode, { TeacherReadout, TeacherSlider } from "../shared/TeacherMode";
import TimeControls, { useStepKeys } from "../shared/TimeControls";
import { stepTime } from "../shared/timeSteps";
import { EndKind, LENGTH, MODES, PULSE_WIDTH, WaveKind, WaveMode, WaveParams, WaveState, displacementAt, memo, sendPulse, standingFrequency, standingWavelength, startState, step, wavelength } from "./waveModel";
import { APP_H, APP_W, GRAPH_H, GRAPH_W, Look, SMALL_APP_H, SMALL_APP_W, SMALL_H, SMALL_W, drawGraph, drawScene, graphTitle } from "./drawing";
import { LIMITS, SLOWS, WAVE_STEPS, WaveGraph, useWaves } from "./waveStore";
import "../shared/sim-controls.css";
import "./wave-machine.css";

const PRINT_MM_PER_UNIT = 0.15;
/** How much of the run is kept, s: for the graph against time, and to step back through. */
const KEEP = 20;
/** How often the run is noted down to step back to, s (in between, the waves are worked out from the note before). */
const NOTE_EVERY = 0.05;
/** The longest single step of the model, s, so a fast pulse's reflection is smooth. */
const SUB_STEP = 0.01;
const SLOW_OPTIONS = SLOWS.map((v) => ({ value: v as number, label: v === 1 ? "Real time" : `${v}×` }));

const copyOf = (s: WaveState): WaveState => ({ ...s, pulses: s.pulses.map((q) => ({ ...q })) });
/** Two decimals at most, with a true minus sign. */
const n2 = (x: number) => formatNumber(x, 2).replace(/^-0$/, "0").replace(/^-/, "−");
const metres = (x: number) => `${n2(x)} m`;

const POINTS: Record<WaveMode, Array<[string, string]>> = {
  waves: [
    ["A wave", "A succession of pulses: a disturbance that carries energy from place to place while the medium itself stays put."],
    ["Transverse", "The particles of the medium move at right angles to the direction the wave travels: crests and troughs."],
    ["Longitudinal", "The particles move parallel to the direction the wave travels: compressions and rarefactions. Sound is one."],
    ["Amplitude", "The greatest displacement of a particle from its rest position."],
    ["Wavelength, λ", "The distance between two successive crests (or troughs, or compressions, or rarefactions): two points in phase."],
    ["Frequency and period", "f is the number of waves passing a point each second (Hz); the period T = 1/f is the time for one wave."],
    ["The wave equation", "v = fλ. The speed depends on the medium: a higher frequency makes a shorter wavelength at the same speed."],
  ],
  pulses: [
    ["A pulse", "A single disturbance moving through a medium."],
    ["Superposition", "Where two pulses meet, the resultant displacement is the algebraic sum of their displacements."],
    ["Constructive and destructive", "Pulses on the same side add to a bigger one (constructive interference); pulses on opposite sides partly or fully cancel (destructive)."],
    ["Afterwards", "Each pulse carries on with its own shape and speed, as if the other had never been there."],
  ],
  reflection: [
    ["A fixed end", "The pulse is reflected inverted: a crest comes back as a trough (a phase change of 180°)."],
    ["A free end", "The pulse is reflected the same way up: no phase change."],
    ["Speed", "The reflected pulse travels at the same speed: it is still in the same medium."],
  ],
  standing: [
    ["An extension", "Standing waves go beyond the G10 work. Two identical waves travelling in opposite directions add up to a wave that doesn't travel."],
    ["Nodes and antinodes", "At the nodes (N) the rope never moves; halfway between, at the antinodes (A), it moves most."],
    ["Harmonics", "With both ends fixed, the rope fits a whole number of half-wavelengths: λ = 2L/n, so f = nv/2L."],
  ],
};

const ASK: Record<WaveMode, Array<[string, string]>> = {
  waves: [
    ["The frequency is doubled. What happens to the wavelength?", "It halves: the speed is set by the rope, and v = fλ."],
    ["Does the red particle travel along the rope with the wave?", "No: it only moves up and down (or back and forth) about its rest position. The energy travels, not the rope."],
    ["How far does a wave travel in one period?", "One wavelength: v = λ/T."],
  ],
  pulses: [
    ["A pulse of 0,5 m meets one of −0,5 m. What does the rope look like as they overlap exactly?", "Flat, for an instant: 0,5 + (−0,5) = 0. Then both carry on unchanged."],
    ["Do the pulses bounce off each other?", "No: they pass through each other, each keeping its shape."],
  ],
  reflection: [
    ["Why does a fixed end turn the pulse upside down?", "The pulse pulls up on the wall; by Newton's third law the wall pulls down on the rope, starting an inverted pulse."],
    ["Is the reflected pulse slower?", "No: it travels in the same rope, so at the same speed."],
  ],
  standing: [
    ["How many nodes does the third harmonic have?", "Four: one at each end and two between."],
    ["The rope's length is 10 m. What is λ for two loops?", "Each loop is half a wavelength, so λ = 10 m."],
  ],
};

export default function WaveMachine() {
  const { showToast } = useAppPick("showToast");
  const st = useWaves();
  const { params: p, options: o } = st;
  const q = o.question;

  const [classView, setClassView] = useState(false);
  const [running, setRunning] = useState(true);
  const [, setFrame] = useState(0);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const sceneRef = useRef<HTMLCanvasElement | null>(null);
  const graphRef = useRef<HTMLCanvasElement | null>(null);
  const redraw = useRedraw(sceneRef, graphRef);
  const stateRef = useRef<WaveState>(startState());
  const historyRef = useRef<Array<[number, number]>>([]);
  /** The run noted down every NOTE_EVERY seconds, since the start or the last change of setting, to step back through. */
  const notesRef = useRef<WaveState[]>([startState()]);
  /** How far the run has got (it may have been stepped back from), s. */
  const reachRef = useRef(0);
  const classViewRef = useRef(classView);
  classViewRef.current = classView;
  // By the window, not the box: a box is narrow on a laptop too.
  const phone = usePhone();
  const phoneRef = useRef(phone);
  phoneRef.current = phone;
  const runningRef = useRef(running);
  runningRef.current = running;

  const lookOf = (screen: boolean): Look => {
    const op = useWaves.getState().options;
    return { screen, question: op.question, labels: op.labels, parts: op.parts };
  };

  const draw = useCallback(() => {
    const s = useWaves.getState();
    const fit = classViewRef.current;
    const look: Look = { ...lookOf(true), small: phoneRef.current };
    const [sceneW, sceneH] = look.small ? [SMALL_APP_W, SMALL_APP_H[s.params.mode]] : [APP_W, APP_H];
    const scene = sceneRef.current && sizeCanvas(sceneRef.current, sceneW, sceneH, fit);
    if (scene) drawScene(scene, s.params, stateRef.current, look);
    const small = look.small || fit || isNarrow(graphRef.current);
    const graph = graphRef.current && (small ? sizeCanvas(graphRef.current, SMALL_W, SMALL_H, fit) : sizeCanvas(graphRef.current, GRAPH_W, GRAPH_H, false));
    if (graph) drawGraph(graph, { kind: s.options.graph, p: s.params, s: stateRef.current, history: historyUpToNow() }, { ...look, values: s.options.values }, small);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** The red particle's displacement up to the moment shown (it may have been stepped back). */
  const historyUpToNow = () => {
    const h = historyRef.current;
    const t = stateRef.current.t + 1e-9;
    return h.length && h[h.length - 1][0] > t ? h.filter(([tt]) => tt <= t) : h;
  };

  /** Runs on from the moment shown for `total` seconds, with the settings as they are, noting it down. */
  const advance = (total: number) => {
    const s = useWaves.getState();
    const sim = stateRef.current;
    const h = historyRef.current;
    const notes = notesRef.current;
    const n = Math.max(1, Math.ceil(total / SUB_STEP - 1e-9));
    for (let k = 0; k < n; k++) {
      step(sim, s.params, total / n);
      h.push([sim.t, displacementAt(sim, s.params, s.params.mark)]);
      if (!notes.length || sim.t - notes[notes.length - 1].t >= NOTE_EVERY - 1e-9) notes.push(copyOf(sim));
    }
    while (h.length && h[0][0] < sim.t - KEEP) h.shift();
    while (notes.length > 1 && notes[1].t <= sim.t - KEEP) notes.shift();
    reachRef.current = sim.t;
  };

  /** The run as it was at time t (within what is kept): from the note before it, run on. */
  const stateAt = (t: number): WaveState => {
    const notes = notesRef.current;
    let k = notes.length - 1;
    while (k > 0 && notes[k].t > t + 1e-9) k--;
    const s = copyOf(notes[k]);
    if (t > s.t + 1e-12) step(s, useWaves.getState().params, t - s.t);
    return s;
  };

  /** Stepped back and then changed (a pulse sent, Carry on): the run from here on is the new one. */
  const branch = () => {
    const t = stateRef.current.t;
    if (reachRef.current <= t + 1e-9) return;
    historyRef.current = historyRef.current.filter(([tt]) => tt <= t + 1e-9);
    notesRef.current = notesRef.current.filter((x) => x.t <= t + 1e-9);
    reachRef.current = t;
  };

  /** A note of the moment shown, in place of one already made at that moment. */
  const noteNow = () => {
    const notes = notesRef.current;
    const sim = stateRef.current;
    if (notes.length && Math.abs(notes[notes.length - 1].t - sim.t) < 1e-9) notes[notes.length - 1] = copyOf(sim);
    else notes.push(copyOf(sim));
  };

  // The waves move while running; the readouts follow a few times a second.
  useEffect(() => {
    let frame = 0;
    let last = performance.now();
    let shown = 0;
    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (runningRef.current) {
        // Carrying on from a moment stepped back to: the run from there on is run again.
        branch();
        advance(dt / useWaves.getState().options.slow);
        if (now - shown > 150) {
          shown = now;
          setFrame((f) => f + 1);
        }
        redraw.mark();
      }
      if (redraw.due()) draw();
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draw]);

  // ---------- choosing a moment ----------

  /** To a moment in the run, paused there: one kept, or further on (the waves run on to it). */
  const goTo = (t: number) => {
    runningRef.current = false;
    setRunning(false);
    const start = notesRef.current[0]?.t ?? 0;
    const target = Math.max(start, t);
    if (target <= reachRef.current + 1e-9) stateRef.current = stateAt(target);
    else {
      stateRef.current = stateAt(reachRef.current);
      advance(target - reachRef.current);
    }
    setFrame((f) => f + 1);
  };
  const goToRef = useRef(goTo);
  goToRef.current = goTo;
  /** A step back or on, from wherever the run is: it pauses there. */
  const stepBy = useCallback((dir: 1 | -1) => {
    goToRef.current(stepTime(stateRef.current.t, useWaves.getState().options.step, dir, Number.MAX_SAFE_INTEGER));
  }, []);
  useStepKeys(stepBy);

  useEffect(() => {
    const ro = new ResizeObserver(() => draw());
    if (sceneRef.current?.parentElement) ro.observe(sceneRef.current.parentElement);
    if (graphRef.current?.parentElement) ro.observe(graphRef.current.parentElement);
    return () => ro.disconnect();
  }, [classView, draw]);

  // ---------- actions ----------

  const restart = () => {
    stateRef.current = startState();
    historyRef.current = [];
    notesRef.current = [startState()];
    reachRef.current = 0;
    setFrame((f) => f + 1);
  };
  const set = (patch: Partial<WaveParams>) => {
    const before = useWaves.getState().params;
    st.setParams(patch);
    const after = useWaves.getState().params;
    // A different wave, or a moved red particle, starts its graph again.
    if (after.mode !== before.mode || after.kind !== before.kind || after.end !== before.end) restart();
    else if (after.mark !== before.mark) historyRef.current = [];
    // A new frequency, speed, amplitude or harmonic changes the waves from now on: the run kept to step
    // back through starts again from here (the graph against time keeps what came before).
    if (after.f !== before.f || after.v !== before.v || after.amp !== before.amp || after.harmonic !== before.harmonic) {
      branch();
      notesRef.current = [copyOf(stateRef.current)];
      setFrame((f) => f + 1);
    }
  };
  const send = (from: "left" | "right" | "both") => {
    const s = useWaves.getState().params;
    // Sent from a moment stepped back to: the run from there on is the new one.
    branch();
    const sim = stateRef.current;
    if (from !== "right") sim.pulses.push(sendPulse("left", s.left));
    if (from !== "left" && s.mode === "pulses") sim.pulses.push(sendPulse("right", s.right));
    sim.pulses = sim.pulses.slice(-8);
    noteNow();
    if (!runningRef.current) setRunning(true);
  };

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
      if (what === "picture") drawScene(ctx, p, stateRef.current, look);
      else drawGraph(ctx, { kind: o.graph, p, s: stateRef.current, history: historyUpToNow() }, { ...look, values: o.values });
      const bytes = await canvasToPng(canvas);
      const name = `wave_machine_${p.mode}${what === "graph" ? `_${o.graph}` : ""}.png`;
      const outcome = await savePluginFile({ name, extension: "png", label: "PNG image", bytes });
      setStatus(outcome.message);
      if (outcome.ok) showToast(`Saved ${name}`);
    } catch (e) {
      console.error("Wave Machine picture save failed", e);
      setStatus(`Could not save the picture: ${e}`);
    } finally {
      setBusy(false);
    }
  };

  // ---------- what to show, mode by mode ----------

  const sim = stateRef.current;
  const atMark = displacementAt(sim, p, p.mark);
  let readoutList: TeacherReadout[];
  let now: string;
  if (p.mode === "waves") {
    readoutList = [
      { id: "f", label: "Frequency, f", value: `${n2(p.f)} Hz` },
      { id: "T", label: "Period, T", value: q ? "?" : `${n2(1 / p.f)} s` },
      { id: "lambda", label: "Wavelength, λ", value: q ? "?" : metres(wavelength(p)) },
      { id: "v", label: "Wave speed, v", value: `${n2(p.v)} m·s⁻¹` },
    ];
    now =
      sim.front < p.mark
        ? `The wave sets off from the left end at ${n2(p.v)} m·s⁻¹; it reaches the red particle after ${n2(p.mark / p.v)} s.`
        : `${n2(p.f)} waves leave the source every second, each ${n2(wavelength(p))} m long, so the wave travels ${n2(p.f)} × ${n2(wavelength(p))} = ${n2(p.v)} m every second: v = fλ. The red particle moves ${p.kind === "transverse" ? "up and down" : "back and forth"} but stays where it is.`;
  } else if (p.mode === "pulses") {
    const sum = p.left + p.right;
    const lefts = sim.pulses.filter((x) => x.dir === 1);
    const rights = sim.pulses.filter((x) => x.dir === -1);
    const overlap = lefts.some((a) => rights.some((b) => Math.abs(a.c - b.c) < PULSE_WIDTH));
    readoutList = [
      { id: "left", label: "Pulse from the left", value: metres(p.left) },
      { id: "right", label: "Pulse from the right", value: metres(p.right) },
      { id: "sum", label: "When they overlap exactly", value: q ? "?" : metres(sum) },
      { id: "mark", label: "Displacement of the red particle", value: q ? "?" : metres(atMark) },
    ];
    const kind = p.left * p.right > 0 ? "constructive" : "destructive";
    const coming = lefts.some((a) => rights.some((b) => a.c < b.c));
    now = overlap
      ? `The pulses overlap: the rope's displacement is the sum of theirs. Exactly on top of each other, ${n2(p.left)} + (${n2(p.right)}) = ${n2(sum)} m: ${p.left * p.right === 0 ? "one of them has no height, so the other is unchanged" : `${kind} interference`}.`
      : coming
        ? "The pulses travel towards each other at the same speed, each keeping its shape."
        : lefts.length && rights.length
          ? "The pulses have passed through each other: each carries on unchanged, as if the other hadn't been there."
          : sim.pulses.length > 1
            ? "The pulses travel the same way along the rope at the same speed, so they never meet. Send one from the other end to see them meet."
            : sim.pulses.length
              ? "The pulse travels along the rope at a steady speed, keeping its shape. Send one from the other end to see them meet."
              : "Send a pulse from each end, and watch what happens when they meet.";
  } else if (p.mode === "reflection") {
    const back = sim.pulses.some((x) => x.c > LENGTH);
    readoutList = [
      { id: "pulse", label: "The pulse sent", value: metres(p.left) },
      { id: "reflected", label: "The reflected pulse", value: q ? "?" : p.end === "fixed" ? "inverted" : p.left < 0 ? "the same way up" : "upright" },
      { id: "phase", label: "Phase change", value: q ? "?" : p.end === "fixed" ? "180°" : "none" },
      { id: "mark", label: "Displacement of the red particle", value: q ? "?" : metres(atMark) },
    ];
    now = !sim.pulses.length
      ? "Send a pulse along the rope towards the end."
      : !back
        ? `The pulse travels towards the ${p.end} end at ${n2(p.v)} m·s⁻¹.`
        : p.end === "fixed"
          ? `At the fixed end the pulse pulled ${p.left < 0 ? "down" : "up"} on the wall, and the wall pulled ${p.left < 0 ? "up" : "down"} on the rope: it comes back inverted.`
          : `At the free end the ring flicked ${p.left < 0 ? "down" : "up"} the pole and back: the pulse comes back the same way up.`;
  } else {
    const lambda = standingWavelength(p);
    readoutList = [
      { id: "n", label: "Harmonic, n", value: `${p.harmonic}` },
      { id: "lambda", label: "Wavelength, λ", value: q ? "?" : metres(lambda) },
      { id: "f", label: "Frequency, f", value: q ? "?" : `${n2(standingFrequency(p))} Hz` },
      { id: "nodes", label: "Nodes", value: q ? "?" : `${p.harmonic + 1}` },
    ];
    now = `${p.harmonic} loop${p.harmonic > 1 ? "s" : ""}, each half a wavelength: λ = 2L/n = ${n2(lambda)} m and f = v/λ = ${n2(standingFrequency(p))} Hz. The nodes never move; the antinodes swing up to 2A = ${n2(2 * p.amp)} m.`;
  }
  readoutList.push({ id: "time", label: "Time", value: `${formatFixed(sim.t, 3)} s` });
  const steps: MemoStep[] = memo(p);

  // ---------- controls ----------

  const modePicker = <Segmented<WaveMode> label="The wave machine" options={MODES.map((m) => ({ value: m.id, label: m.name }))} value={p.mode} onChange={(v) => set({ mode: v })} />;
  const kindPicker = (
    <Segmented<WaveKind>
      label="The kind of wave"
      options={[
        { value: "transverse", label: "Transverse" },
        { value: "longitudinal", label: "Longitudinal" },
      ]}
      value={p.kind}
      onChange={(v) => set({ kind: v })}
    />
  );
  const endPicker = (
    <Segmented<EndKind>
      label="The end"
      options={[
        { value: "fixed", label: "A fixed end" },
        { value: "free", label: "A free end" },
      ]}
      value={p.end}
      onChange={(v) => set({ end: v })}
    />
  );
  const runButton = (
    <button className="primary" onClick={() => setRunning((r) => !r)}>
      <Icon name={running ? "pause" : "play_arrow"} size={20} /> {running ? "Pause" : "Carry on"}
    </button>
  );
  const slowPicker = (
    <div className="wm-slow">
      <span className="sim-field-label">Slowed down</span>
      <Segmented<number> small label="Slowed down" options={SLOW_OPTIONS} value={o.slow} onChange={(v) => st.setOptions({ slow: v })} />
    </div>
  );
  const timeStrip = (
    <TimeControls
      t={sim.t}
      start={notesRef.current[0]?.t ?? 0}
      end={Math.max(reachRef.current, sim.t)}
      step={o.step}
      onStep={stepBy}
      onGo={(v) => goTo(v)}
      onStepSize={(v) => st.setOptions({ step: v })}
      steps={WAVE_STEPS}
    />
  );
  const restartButton = (
    <button onClick={restart}>
      <Icon name="restart_alt" size={20} /> Back to the start
    </button>
  );
  const sendButtons =
    p.mode === "pulses" ? (
      <>
        <button onClick={() => send("left")}>
          <Icon name="chevron_right" size={20} /> Send from the left
        </button>
        <button onClick={() => send("right")}>
          <Icon name="chevron_left" size={20} /> Send from the right
        </button>
        <button className="primary" onClick={() => send("both")}>
          <Icon name="compare_arrows" size={20} /> Send both
        </button>
      </>
    ) : p.mode === "reflection" ? (
      <button className="primary" onClick={() => send("left")}>
        <Icon name="chevron_right" size={20} /> Send a pulse
      </button>
    ) : null;
  const questionButton = (
    <button onClick={() => st.setOptions({ question: !q })}>
      <Icon name={q ? "visibility" : "quiz"} size={20} /> {q ? "Show the answers" : "Question mode"}
    </button>
  );
  const check = (label: ReactNode, checked: boolean, onChange: (v: boolean) => void) => (
    <label className="sim-check">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  );
  /** Teacher mode's panel is narrow: there the buttons just say against what. */
  const graphPicker = (short: boolean) => (
    <Segmented<WaveGraph>
      small
      label="The graph"
      options={[
        { value: "position", label: short ? "Against position" : "Displacement–position" },
        { value: "time", label: short ? "Against time" : "Displacement–time" },
      ]}
      value={o.graph}
      onChange={(v) => st.setOptions({ graph: v })}
    />
  );

  /** The mode's settings: big sliders in teacher mode, number fields beside the options. */
  const settings = (teacher: boolean) => {
    const field = (cfg: { label: string; unit: string; value: number; min: number; max: number; step: number; decimals: number; affects: string[]; onChange: (v: number) => void }) =>
      teacher ? <TeacherSlider key={cfg.label} {...cfg} /> : <NumberField key={cfg.label} {...cfg} slider allowNegative={cfg.min < 0} />;
    const speed = field({ label: "Wave speed", unit: "m·s⁻¹", value: p.v, min: LIMITS.v[0], max: LIMITS.v[1], step: 0.1, decimals: 1, affects: p.mode === "waves" ? ["v", "lambda"] : p.mode === "standing" ? ["f"] : [], onChange: (v) => set({ v }) });
    const mark = field({ label: "The red particle at", unit: "m", value: p.mark, min: 0, max: LENGTH, step: 0.1, decimals: 1, affects: ["mark"], onChange: (v) => set({ mark: v }) });
    if (p.mode === "waves")
      return (
        <>
          {kindPicker}
          {field({ label: "Frequency", unit: "Hz", value: p.f, min: LIMITS.f[0], max: LIMITS.f[1], step: 0.05, decimals: 2, affects: ["f", "T", "lambda"], onChange: (v) => set({ f: v }) })}
          {speed}
          {field({ label: "Amplitude", unit: "m", value: p.amp, min: LIMITS.amp[0], max: LIMITS.amp[1], step: 0.05, decimals: 2, affects: [], onChange: (v) => set({ amp: v }) })}
          {mark}
        </>
      );
    if (p.mode === "pulses")
      return (
        <>
          {field({ label: "The left pulse's amplitude", unit: "m", value: p.left, min: LIMITS.left[0], max: LIMITS.left[1], step: 0.05, decimals: 2, affects: ["left", "sum"], onChange: (v) => set({ left: v }) })}
          {field({ label: "The right pulse's amplitude", unit: "m", value: p.right, min: LIMITS.right[0], max: LIMITS.right[1], step: 0.05, decimals: 2, affects: ["right", "sum"], onChange: (v) => set({ right: v }) })}
          {speed}
          {mark}
        </>
      );
    if (p.mode === "reflection")
      return (
        <>
          {endPicker}
          {field({ label: "The pulse's amplitude", unit: "m", value: p.left, min: LIMITS.left[0], max: LIMITS.left[1], step: 0.05, decimals: 2, affects: ["pulse"], onChange: (v) => set({ left: v }) })}
          {speed}
          {mark}
        </>
      );
    return (
      <>
        {field({ label: "Harmonic", unit: "", value: p.harmonic, min: 1, max: 6, step: 1, decimals: 0, affects: ["n", "lambda", "f", "nodes"], onChange: (v) => set({ harmonic: Math.round(v) }) })}
        {speed}
        {field({ label: "Amplitude of each travelling wave", unit: "m", value: p.amp, min: LIMITS.amp[0], max: LIMITS.amp[1], step: 0.05, decimals: 2, affects: [], onChange: (v) => set({ amp: v }) })}
        {mark}
      </>
    );
  };

  const picture = <canvas ref={sceneRef} className={`sim-canvas sim-picture wm-${p.mode}`} role="img" aria-label={`The wave machine: ${MODES.find((m) => m.id === p.mode)!.name.toLowerCase()}`} />;
  const graph = <canvas ref={graphRef} className="sim-canvas" role="img" aria-label={`${graphTitle(o.graph)} graph`} />;
  const shows = (
    <>
      {check(p.mode === "standing" ? "Nodes, antinodes and λ" : p.mode === "waves" ? (p.kind === "transverse" ? "Crests, troughs, λ and A" : "Compressions, rarefactions and λ") : "Which way the pulses go", o.labels, (v) => st.setOptions({ labels: v }))}
      {p.mode !== "waves" && check(p.mode === "standing" ? "The two travelling waves, dashed" : "Each pulse, dashed", o.parts, (v) => st.setOptions({ parts: v }))}
    </>
  );

  if (classView) {
    return (
      <TeacherMode
        tool="wave-machine"
        title="Wave Machine"
        picture={picture}
        graph={graph}
        graphPicker={graphPicker(true)}
        readouts={readoutList}
        now={q ? null : now}
        onClose={closeClassView}
        under={timeStrip}
        bar={
          <>
            {runButton}
            {sendButtons}
            {restartButton}
            {questionButton}
          </>
        }
        controls={
          <>
            {slowPicker}
            <div className="wm-modes">{modePicker}</div>
            {settings(true)}
          </>
        }
      />
    );
  }

  return (
    <div className="sim-tool wave-machine">
      <div className="sim-controls">
        <div className="panel">
          <div className="row sim-row">
            {runButton}
            {restartButton}
          </div>
          {sendButtons && <div className="row sim-row">{sendButtons}</div>}
          {slowPicker}
          <div className="row sim-row">
            {questionButton}
            <button onClick={openClassView} title="Teacher mode: the wave big, with the graph and the controls beside it">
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
          <h3>The wave machine</h3>
          <div className="wm-modes">{modePicker}</div>
          {settings(false)}
        </div>

        <div className="panel">
          <h3>Show</h3>
          {shows}
          {check("Numbers on the graph's axes", o.values, (v) => st.setOptions({ values: v }))}
        </div>
      </div>

      <div className="sim-main">
        <div className="sim-board">
          <div className="sim-canvas-box">{picture}</div>
          {timeStrip}
          <div className="sim-seg wm-graph-picker">{graphPicker(false)}</div>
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
            <p className="muted sim-hidden">Question mode: the labels, the wavelength, the period and the other answers, and the working are hidden. Switch it off to show them.</p>
          ) : (
            <>
              <h3>What is happening</h3>
              <p className="sim-now">{now}</p>
              <h3>Key points</h3>
              <dl className="sim-steps">
                {POINTS[p.mode].map(([k, v]) => (
                  <Fragment key={k}>
                    <dt>{k}</dt>
                    <dd>
                      <Sub text={v} />
                    </dd>
                  </Fragment>
                ))}
              </dl>
              <details className="wm-working">
                <summary>The working</summary>
                <Memo steps={steps} />
              </details>
            </>
          )}
          <h3>Ask the class</h3>
          <ul className="wm-ask">
            {ASK[p.mode].map(([qn, a]) => (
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
          {!q && (
            <p className="muted sim-note">
              The rope is {LENGTH} m long. Pulses are {PULSE_WIDTH} m wide. A longitudinal wave's coils are drawn moving less than the amplitude when they would otherwise cross.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
