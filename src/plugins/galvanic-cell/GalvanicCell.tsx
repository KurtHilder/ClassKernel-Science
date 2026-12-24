import { ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAppPick } from "../../store/appStore";
import { savePluginFile } from "../host";
import { canvasToPng } from "../png";
import { formatFixed, formatNumber, formatSigFigs } from "../numbers";
import DecimalInput from "../shared/DecimalInput";
import { useKept } from "../shared/useKept";
import { usePhone } from "../shared/usePhone";
import { enterFullscreen, restoreWindow } from "../../lib/teachingWindow";
import Icon from "../../components/Icon";
import Segmented from "../../components/Segmented";
import TeacherMode, { TeacherReadout, TeacherSlider } from "../shared/TeacherMode";
import {
  Analysis,
  Area,
  BridgeStrength,
  CellState,
  DEFAULT_STATE,
  ELECTROLYTES,
  F,
  HALF_CELLS,
  HalfCell,
  R,
  STANDARD_T,
  Side,
  Term,
  analyse,
  cellNotation,
  concentrationReason,
  emfChangers,
  fileNameFor,
  fitsCell,
  halfCellById,
  hydrogenSide,
  logCoefficient,
  overallText,
  oxidationText,
  quotientText,
  reductionText,
  sideFor,
  step,
  talkingPoints,
  variableTerms,
  voltsText,
} from "./cell";
import { CellAnimator, SCENE_H, SCENE_W, SMALL_SCENE_W, buildScene, smallSceneH } from "./drawing";
import "./galvanic-cell.css";

type Speed = 1 | 5 | 20;
const SPEEDS: Array<{ value: Speed; label: string }> = [
  { value: 1, label: "×1" },
  { value: 5, label: "×5" },
  { value: 20, label: "×20" },
];

const SAVE_W = 2000;

/** The data-sheet line for a half-cell in the pickers: "Zn²⁺ / Zn   −0,76 V". */
const cellOption = (c: HalfCell) => `${c.label}   ${voltsText(c.E0)}`;

/**
 * A concentration (log slider plus a number) or a gas pressure (linear), for
 * one species in one beaker. Big enough for a touch panel.
 */
function AmountField({
  term,
  value,
  onChange,
}: {
  term: Term;
  value: number;
  onChange: (v: number) => void;
}) {
  const gas = term.phase === "g";
  const label = gas ? `p(${term.formula})` : `[${term.formula}]`;
  const unit = gas ? "kPa" : "mol·dm⁻³";
  const sliderValue = gas ? value : Math.log10(Math.max(1e-4, value));
  const fromSlider = (v: number) => (gas ? v : Number((10 ** v).toPrecision(3)));
  return (
    <div className="gc-amount">
      <div className="gc-amount-head">
        <span className="gc-amount-label">{label}</span>
        <span className="gc-amount-value">
          <DecimalInput label={`${label} in ${unit}`} value={value} min={gas ? 1 : 0.0001} max={gas ? 300 : 2} decimals={6} onChange={onChange} />
          <span className="muted">{unit}</span>
        </span>
      </div>
      <input
        type="range"
        aria-label={`${label} slider`}
        min={gas ? 1 : -4}
        max={gas ? 300 : Math.log10(2)}
        step={gas ? 1 : 0.01}
        value={sliderValue}
        onChange={(e) => onChange(fromSlider(parseFloat(e.target.value)))}
      />
    </div>
  );
}

/** In teacher mode, a concentration (on a log scale) or a gas pressure, big and to three figures. */
function TeacherAmount({ term, value, onChange }: { term: Term; value: number; onChange: (v: number) => void }) {
  const gas = term.phase === "g";
  return gas ? (
    <TeacherSlider label={`p(${term.formula})`} unit="kPa" value={value} min={1} max={300} step={1} affects={["reading", "emf"]} onChange={onChange} />
  ) : (
    <TeacherSlider
      label={`[${term.formula}]`}
      unit="mol·dm⁻³"
      value={value}
      min={0.0001}
      max={2}
      step={0.01}
      log
      format={(v) => formatSigFigs(v, 3)}
      affects={["reading", "emf"]}
      onChange={onChange}
    />
  );
}

/** Teacher mode's line: what the cell is doing now, in the exam's words. */
function cellLine(a: Analysis, state: CellState, running: boolean): string {
  if (!state.saltBridge) return "Without the salt bridge the circuit is not complete: charge builds up in each beaker, no current flows and the voltmeter reads 0 V.";
  if (a.measuredOnly)
    return `Hydrogen is the reference, so it is taken as the anode: the voltmeter reads ${voltsText(a.reading)}. Negative means that the reaction as written isn't spontaneous, and nothing flows here.`;
  if (a.flat) return "The EMF has fallen to 0 V: the reaction has reached equilibrium (Q = K) and the cell is flat.";
  if (a.polarityReversed)
    return `At these concentrations the cell runs the other way round from standard conditions: the Nernst correction is bigger than E°cell, so the ${a.cathode.electrode} electrode is now the cathode.`;
  const cathodeIon = a.cathode.ox.map((t) => t.formula).join(" / ");
  const anodeRed = a.anode.red.map((t) => t.formula).join(" / ");
  if (!running)
    return a.concentrationCell
      ? `Both half-cells are ${a.cathode.label}, so E°cell = 0 V: ${concentrationReason(a, state)?.replace("The EMF", "the EMF") ?? "the EMF comes only from the difference in concentration."}`
      : `${a.cathode.label} has the higher E°, so ${cathodeIon} is reduced at the cathode (+); ${anodeRed} is oxidised at the anode (−).`;
  const load = state.load ? " With the resistor connected, the voltmeter reads the terminal pd: less than the EMF by the lost volts, Ir." : "";
  return `Electrons flow through the wire from the ${a.anode.electrode} anode (−) to the ${a.cathode.electrode} cathode (+). As the cell runs Q grows, so the EMF drops.${load}`;
}

/**
 * Galvanic cell animator. Two half-cells from the standard electrode
 * potentials table, drawn as the cell on the board with the electrons, ions
 * and voltmeter reading following the chemistry — and the Nernst equation
 * when the concentrations or the temperature are changed.
 */
export default function GalvanicCell() {
  const { showToast } = useAppPick("showToast");
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const animator = useRef(new CellAnimator());

  // Kept by the tab, over a reload too; a cell that was running comes back paused.
  const [state, setState] = useKept<CellState>("galvanic-cells", "cell", DEFAULT_STATE, fitsCell);
  const [discharged, setDischarged] = useKept("galvanic-cells", "discharged", 0);
  const [speed, setSpeed] = useKept<Speed>("galvanic-cells", "speed", 1);
  const [running, setRunning] = useState(false);
  const [questionMode, setQuestionMode] = useState(false);
  const [classView, setClassView] = useState(false);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);

  const analysis = useMemo(() => analyse(state), [state]);

  // On a phone: the small scene, as tall as the species under its beakers need.
  const phone = usePhone();
  const species = Math.max(variableTerms(halfCellById(state.left.cell)).length, variableTerms(halfCellById(state.right.cell)).length);
  const smallH = smallSceneH(species);
  // The animation loop reads these, so it never restarts on a change.
  const live = useRef({ state, analysis, running, speed, questionMode, discharged, phone, smallH });
  live.current = { state, analysis, running, speed, questionMode, discharged, phone, smallH };

  const patch = (change: Partial<CellState>) => setState((prev) => ({ ...prev, ...change }));
  const setAmount = (side: Side, formula: string, value: number) =>
    setState((prev) => ({ ...prev, [side]: { ...prev[side], amounts: { ...prev[side].amounts, [formula]: value } } }));
  const chooseCell = (side: Side, id: string) => {
    setState((prev) => ({ ...prev, [side]: sideFor(id) }));
    setDischarged(0);
    animator.current.reset();
  };
  const swapSides = () => {
    setState((prev) => ({ ...prev, left: prev.right, right: prev.left }));
    animator.current.reset();
  };
  const reset = () => {
    setRunning(false);
    setState((prev) => ({ ...prev, left: sideFor(prev.left.cell), right: sideFor(prev.right.cell), temperature: STANDARD_T, saltBridge: true }));
    setDischarged(0);
    animator.current.reset();
  };

  // Size the canvas to its box, at the screen's pixel density.
  const fit = useCallback(() => {
    const canvas = canvasRef.current;
    const stage = stageRef.current;
    if (!canvas || !stage) return;
    // The room inside the stage's padding, so that the picture keeps its shape.
    const style = getComputedStyle(stage);
    const boxW = stage.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    const boxH = stage.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
    let width = Math.max(200, Math.min(boxW, (boxH * SCENE_W) / SCENE_H || Infinity));
    let height = (width * SCENE_H) / SCENE_W;
    if (live.current.phone) {
      // Across the stage, as tall as that makes it: the page scrolls.
      width = Math.max(200, boxW);
      height = (width * live.current.smallH) / SMALL_SCENE_W;
    }
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
  }, []);

  useEffect(() => {
    fit();
    const stage = stageRef.current;
    if (!stage || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(fit);
    observer.observe(stage);
    return () => observer.disconnect();
  }, [fit, classView, phone, smallH]);

  // The loop: move the cell on, move the particles, draw.
  // The electrons, ions and bubbles keep moving even when the computer asks
  // for fewer animations (Windows' "Animation effects" off, common on school
  // machines): here the movement is the lesson, not decoration.
  useEffect(() => {
    let frame = 0;
    let last = performance.now();
    let lastPublished = last;
    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const current = live.current;
      let { state: s, analysis: a, discharged: d } = current;
      if (current.running) {
        const result = step(s, a, dt, current.speed);
        if (result.extent > 0) {
          s = result.state;
          a = analyse(s);
          d += result.extent;
          live.current = { ...current, state: s, analysis: a, discharged: d };
          if (now - lastPublished > 100 || !a.running) {
            lastPublished = now;
            setState(s);
            setDischarged(d);
          }
        }
        if (!a.running) setRunning(false);
      }
      const scene = buildScene(s, a, { showAnswers: !current.questionMode, discharged: d });
      animator.current.update(dt, scene);
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext("2d");
      if (canvas && ctx) {
        const { phone: small, smallH: h } = live.current;
        ctx.setTransform(canvas.width / (small ? SMALL_SCENE_W : SCENE_W), 0, 0, canvas.height / (small ? h : SCENE_H), 0, 0);
        animator.current.draw(ctx, scene, small);
      }
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, []);

  // Teacher mode owns the screen; Escape (or Close) hands it back.
  const openClassView = () => {
    setClassView(true);
    void enterFullscreen();
  };
  const closeClassView = useCallback(() => {
    setClassView(false);
    void restoreWindow();
  }, []);
  const classViewRef = useRef(classView);
  classViewRef.current = classView;
  useEffect(() => () => void (classViewRef.current && restoreWindow()), []);

  const save = async () => {
    setBusy(true);
    setStatus("Saving…");
    try {
      const canvas = document.createElement("canvas");
      canvas.width = SAVE_W;
      canvas.height = Math.round((SAVE_W * SCENE_H) / SCENE_W);
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("No 2D canvas");
      ctx.setTransform(canvas.width / SCENE_W, 0, 0, canvas.height / SCENE_H, 0, 0);
      const current = live.current;
      animator.current.draw(ctx, buildScene(current.state, current.analysis, { showAnswers: !current.questionMode, discharged: current.discharged }));
      const bytes = await canvasToPng(canvas);
      const name = fileNameFor(current.analysis);
      const outcome = await savePluginFile({ name, extension: "png", label: "PNG image", bytes });
      setStatus(outcome.message);
      if (outcome.ok) showToast(`Saved ${name}`);
    } catch (e) {
      console.error("Galvanic cell save failed", e);
      setStatus(`Could not save the file: ${e}`);
    } finally {
      setBusy(false);
    }
  };

  const left = halfCellById(state.left.cell);
  const right = halfCellById(state.right.cell);
  const a = analysis;
  const nernstK = (R * state.temperature) / (a.n * F);
  const logK = logCoefficient(state.temperature, a.n);

  const runButton = (
    <button className={running ? "" : "primary"} onClick={() => setRunning((r) => !r)} disabled={!a.running && !running}>
      <Icon name={running ? "pause" : "play_arrow"} size={20} /> {running ? "Pause" : a.flat ? "Flat" : "Run the cell"}
    </button>
  );
  const questionButton = (
    <button onClick={() => setQuestionMode((q) => !q)}>
      <Icon name={questionMode ? "visibility" : "quiz"} size={20} /> {questionMode ? "Show the answers" : "Question mode"}
    </button>
  );

  if (classView) {
    const big = (text: string, unit: string): ReactNode => (
      <>
        {text} <small>{unit}</small>
      </>
    );
    const q = questionMode;
    const volts = (v: number, d = 2) => big(voltsText(v, d).replace(" V", ""), "V");
    const readoutList: TeacherReadout[] = [
      { id: "reading", label: state.load && state.saltBridge && !a.measuredOnly ? "Voltmeter: terminal pd" : "Voltmeter", value: q ? "?" : big(a.measuredOnly ? voltsText(a.reading).replace(" V", "") : formatFixed(Math.max(0, a.reading), 2), "V") },
      ...(state.load && state.saltBridge && !a.measuredOnly ? [{ id: "emf", label: "EMF (no load)", value: q ? "?" : big(formatFixed(Math.max(0, a.E), 2), "V") }] : []),
      { id: "e0", label: "E°cell", value: q ? "?" : volts(a.E0cell) },
      { id: "anode", label: a.measuredOnly ? "Anode" : "Anode (−)", value: q ? "?" : a.anode.electrode },
      { id: "cathode", label: a.measuredOnly ? "Cathode" : "Cathode (+)", value: q ? "?" : a.cathode.electrode },
      ...(state.load ? [{ id: "I", label: "Current", value: q ? "?" : big(formatSigFigs(a.current * 1000, 3), "mA") }] : []),
      { id: "T", label: "Temperature", value: big(formatNumber(state.temperature, 2), "K") },
    ];
    return (
      <TeacherMode
        tool="galvanic-cells"
        title="Galvanic Cells"
        picture={
          <div className="gc-tm" ref={stageRef}>
            <canvas ref={canvasRef} className="gc-canvas" role="img" aria-label={`Galvanic cell: ${cellNotation(a, state, false)}`} />
          </div>
        }
        readouts={readoutList}
        now={q ? null : cellLine(a, state, running)}
        onClose={closeClassView}
        bar={
          <>
            {runButton}
            <button onClick={reset}>
              <Icon name="restart_alt" size={20} /> Reset
            </button>
            {questionButton}
          </>
        }
        controls={
          <>
            {(["left", "right"] as Side[]).map((side) => {
              const cell = side === "left" ? left : right;
              return (
                <div className="gc-tm-side" key={side}>
                  <label className="gc-tm-label" htmlFor={`gc-tm-${side}`}>
                    {side === "left" ? "Left beaker" : "Right beaker"}
                  </label>
                  <select id={`gc-tm-${side}`} className="sim-select" value={cell.id} onChange={(e) => chooseCell(side, e.target.value)}>
                    {HALF_CELLS.map((c) => (
                      <option key={c.id} value={c.id}>
                        {cellOption(c)}
                      </option>
                    ))}
                  </select>
                  {variableTerms(cell).map((t) => (
                    <TeacherAmount key={t.formula} term={t} value={state[side].amounts[t.formula]} onChange={(v) => setAmount(side, t.formula, v)} />
                  ))}
                </div>
              );
            })}
            <div className="row">
              <button className="small" onClick={swapSides}>
                <Icon name="swap_horiz" size={18} /> Swap sides
              </button>
            </div>
            {hydrogenSide(state) && (
              <label className="sim-check">
                <input type="checkbox" checked={state.reference} onChange={(e) => patch({ reference: e.target.checked })} />
                Hydrogen electrode as the reference (IEB)
              </label>
            )}
            <TeacherSlider label="Temperature" unit="K" value={state.temperature} min={273} max={373} step={1} decimals={2} affects={["reading", "emf", "T"]} onChange={(v) => patch({ temperature: v })} />
            <label className="sim-check">
              <input type="checkbox" checked={state.saltBridge} onChange={(e) => patch({ saltBridge: e.target.checked })} />
              Salt bridge in place
            </label>
            <label className="sim-check">
              <input type="checkbox" checked={state.load} onChange={(e) => patch({ load: e.target.checked })} />
              Connect a resistor and an ammeter
            </label>
            {state.load && (
              <TeacherSlider
                label="Resistor"
                unit="Ω"
                value={state.loadOhms}
                min={1}
                max={Math.max(1000, state.loadOhms)}
                step={1}
                affects={["reading", "I"]}
                onChange={(v) => patch({ loadOhms: v })}
              />
            )}
            <div className="gc-tm-label">Electrodes</div>
            <Segmented<Area>
              small
              label="Electrode area"
              options={[
                { value: "strip", label: "Strip" },
                { value: "foil", label: "Foil" },
                { value: "mesh", label: "Mesh" },
              ]}
              value={state.area}
              onChange={(v) => patch({ area: v })}
            />
            <div className="gc-tm-label">Salt bridge</div>
            <Segmented<BridgeStrength>
              small
              label="Salt bridge strength"
              options={[
                { value: "saturated", label: "Saturated" },
                { value: "dilute", label: "Diluted ×20" },
              ]}
              value={state.bridgeStrength}
              onChange={(v) => patch({ bridgeStrength: v })}
            />
            <div className="gc-tm-label">Speed</div>
            <Segmented small label="Running speed" options={SPEEDS} value={speed} onChange={setSpeed} />
          </>
        }
      />
    );
  }

  return (
    <div className="galvanic-cell">
      <div className="gc-controls">
        <div className="panel">
          <div className="row">
            {runButton}
            <button onClick={reset}>Reset</button>
          </div>
          <div className="row gc-row">
            <span className="gc-field-label">Speed</span>
            <Segmented small label="Running speed" options={SPEEDS} value={speed} onChange={setSpeed} />
          </div>
          <label className="gc-check">
            <input type="checkbox" checked={questionMode} onChange={(e) => setQuestionMode(e.target.checked)} />
            Question mode: hide the reading, the labels and the working
          </label>
          <div className="row gc-row">
            <button onClick={openClassView} title="Teacher mode: the cell fills the screen, with big readings and the half-cells beside it">
              <Icon name="co_present" size={20} /> Show to class
            </button>
            <button disabled={busy} onClick={() => void save()}>
              <Icon name="save" size={20} /> {busy ? "Saving…" : "Save PNG…"}
            </button>
          </div>
          {status && <div className="gc-status muted">{status}</div>}
        </div>

        <div className="panel">
          <h3>The half-cells</h3>
          <p className="muted gc-note">
            Pick what goes in each beaker. The one with the higher electrode potential becomes the cathode — the
            tool works that out, so either can go on either side.
          </p>
          {(["left", "right"] as Side[]).map((side) => {
            const cell = side === "left" ? left : right;
            return (
              <div className="gc-side" key={side}>
                <label className="gc-field">
                  <span className="gc-field-label">{side === "left" ? "Left beaker" : "Right beaker"}</span>
                  <select value={cell.id} onChange={(e) => chooseCell(side, e.target.value)}>
                    {HALF_CELLS.map((c) => (
                      <option key={c.id} value={c.id}>
                        {cellOption(c)}
                      </option>
                    ))}
                  </select>
                </label>
                {variableTerms(cell).map((t) => (
                  <AmountField key={t.formula} term={t} value={state[side].amounts[t.formula]} onChange={(v) => setAmount(side, t.formula, v)} />
                ))}
              </div>
            );
          })}
          <div className="row">
            <button className="small" onClick={swapSides}>
              <Icon name="swap_horiz" size={18} /> Swap sides
            </button>
          </div>
          {hydrogenSide(state) && (
            <>
              <label className="gc-check">
                <input type="checkbox" checked={state.reference} onChange={(e) => patch({ reference: e.target.checked })} />
                Hydrogen electrode as the reference (IEB)
              </label>
              <p className="muted gc-note">
                The hydrogen electrode is then always the anode, as when a standard electrode potential is measured: the reading is the other half-cell's E°, sign and all.
              </p>
            </>
          )}
        </div>

        <div className="panel">
          <h3>Conditions</h3>
          <div className="gc-amount">
            <div className="gc-amount-head">
              <span className="gc-amount-label">Temperature</span>
              <span className="gc-amount-value">
                <DecimalInput label="Temperature in kelvin" min={273} max={373} decimals={2} value={state.temperature} onChange={(temperature) => patch({ temperature })} />
                <span className="muted">K</span>
              </span>
            </div>
            <input
              type="range"
              aria-label="Temperature slider"
              min={273}
              max={373}
              step={1}
              value={state.temperature}
              onChange={(e) => patch({ temperature: parseFloat(e.target.value) })}
            />
          </div>
          <label className="gc-check">
            <input type="checkbox" checked={state.saltBridge} onChange={(e) => patch({ saltBridge: e.target.checked })} />
            Salt bridge in place
          </label>
          <label className="gc-field">
            <span className="gc-field-label">Electrolyte in the bridge</span>
            <select value={state.electrolyte} onChange={(e) => patch({ electrolyte: e.target.value })}>
              {ELECTROLYTES.map((el) => (
                <option key={el.id} value={el.id}>
                  {el.formula}
                </option>
              ))}
            </select>
          </label>
          <div className="row gc-row">
            <span className="gc-field-label">Salt bridge</span>
            <Segmented<BridgeStrength>
              small
              label="Salt bridge strength"
              options={[
                { value: "saturated", label: "Saturated" },
                { value: "dilute", label: "Diluted ×20" },
              ]}
              value={state.bridgeStrength}
              onChange={(v) => patch({ bridgeStrength: v })}
            />
          </div>
          <div className="row gc-row">
            <span className="gc-field-label">Electrodes</span>
            <Segmented<Area>
              small
              label="Electrode area"
              options={[
                { value: "strip", label: "Strip" },
                { value: "foil", label: "Foil" },
                { value: "mesh", label: "Mesh" },
              ]}
              value={state.area}
              onChange={(v) => patch({ area: v })}
            />
          </div>
          <p className="muted gc-note">
            Bigger electrodes and a weaker salt bridge don't change the EMF — a favourite exam question. Only {emfChangers(a)} do. They
            change the internal resistance, and so the current the cell can deliver: connect a resistor to see it.
          </p>
        </div>

        <div className="panel">
          <h3>Delivering a current</h3>
          <label className="gc-check">
            <input type="checkbox" checked={state.load} onChange={(e) => patch({ load: e.target.checked })} />
            Connect a resistor and an ammeter across the cell
          </label>
          {state.load && (
            <div className="gc-amount">
              <div className="gc-amount-head">
                <span className="gc-amount-label">Resistor</span>
                <span className="gc-amount-value">
                  <DecimalInput label="Resistor in ohms" value={state.loadOhms} min={0} max={100000} decimals={2} onChange={(v) => patch({ loadOhms: v })} />
                  <span className="muted">Ω</span>
                </span>
              </div>
            </div>
          )}
          <p className="muted gc-note">
            With nothing but the voltmeter across it, the cell reads its EMF. With a resistor, a current flows and the voltmeter reads the terminal pd, less than
            the EMF by the "lost volts" Ir inside the cell.
          </p>
        </div>

        <div className="panel">
          <h3>Standard electrode potentials</h3>
          <p className="muted gc-note">At 298 K and 1 mol·dm⁻³ (gases at 101,3 kPa), as on the data sheet.</p>
          <p className="muted gc-note">
            The model is simplified: a hydrogen electrode has only the gas it starts with, while a real one is supplied with H₂ all the time. In practice a
            KCl salt bridge isn't used with silver, because Ag⁺ and Cl⁻ form solid AgCl: use KNO₃.
          </p>
          <table className="data gc-table">
            <thead>
              <tr>
                <th>Half-reaction</th>
                <th className="gc-right">E° (V)</th>
              </tr>
            </thead>
            <tbody>
              {HALF_CELLS.map((c) => (
                <tr key={c.id} className={c.id === left.id || c.id === right.id ? "gc-in-use" : ""}>
                  <td>{reductionText(c)}</td>
                  <td className="gc-right">{voltsText(c.E0)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="gc-main" tabIndex={0} role="region" aria-label="Pictures and results">
        <div className="gc-stage" ref={stageRef}>
          <canvas ref={canvasRef} className="gc-canvas" role="img" aria-label={`Galvanic cell: ${cellNotation(a, state, false)}`} />
        </div>

        <div className="panel gc-analysis">
          {questionMode ? (
            <p className="muted gc-hidden">
              Question mode: the reading, the labels and the working are hidden. Switch it off to show the memo.
            </p>
          ) : (
            <>
              <h3>The memo</h3>
              <dl className="gc-memo">
                <dt>Electrode potentials</dt>
                <dd>
                  {a.concentrationCell ? (
                    <>Both half-cells are {a.cathode.label}: E° = {voltsText(a.cathode.E0)}. A concentration cell.</>
                  ) : (
                    <>
                      {a.cathode.label}: E° = {voltsText(a.cathode.E0)} ({a.reference ? "taken as the cathode, because hydrogen is the reference" : a.polarityReversed ? "lower, but reduced at the cathode at these concentrations" : "higher — reduced at the cathode"}).{" "}
                      {a.anode.label}: E° = {voltsText(a.anode.E0)} ({a.reference ? "the reference: taken as the anode" : a.polarityReversed ? "higher, but oxidised at the anode" : "lower — oxidised at the anode"}).
                    </>
                  )}
                </dd>
                <dt>Half-reactions</dt>
                <dd>
                  <div>
                    <span className="gc-role gc-anode">Anode{a.measuredOnly ? "" : " (−)"}, oxidation:</span> {oxidationText(a.anode, a.anodeFactor)}
                  </div>
                  <div>
                    <span className="gc-role gc-cathode">Cathode{a.measuredOnly ? "" : " (+)"}, reduction:</span> {reductionText(a.cathode, a.cathodeFactor)}
                  </div>
                </dd>
                <dt>Net reaction</dt>
                <dd>{overallText(a, state)}</dd>
                <dt>E°cell</dt>
                <dd>
                  E°cell = E°cathode − E°anode = ({voltsText(a.cathode.E0)}) − ({voltsText(a.anode.E0)}) ={" "}
                  <strong>{voltsText(a.E0cell)}</strong>
                  {a.reference && a.E0cell < 0 && <span className="gc-warn"> — negative: the reaction as written isn't spontaneous.</span>}
                  {a.polarityReversed && (
                    <span className="gc-warn">
                      {" "}
                      — negative, because these concentrations have turned the cell round: under standard conditions{" "}
                      {a.standardCathodeSide === "left" ? left.label : right.label} would be the cathode.
                    </span>
                  )}
                </dd>
                <dt>Cell notation</dt>
                <dd>
                  {cellNotation(a, state, false)}
                  <div className="muted gc-small">With the conditions: {cellNotation(a, state, true)}</div>
                </dd>
                <dt>Nernst equation</dt>
                <dd>
                  <div>
                    E = E°cell − (RT / nF) ln Q, with n = {a.n}, R = {formatNumber(R, 2)} J·K⁻¹·mol⁻¹, F ={" "}
                    {formatNumber(F, 0)} C·mol⁻¹, T = {formatNumber(state.temperature, 2)} K
                  </div>
                  <div>
                    Q = {quotientText(a)} = {formatSigFigs(a.Q, 3)}
                  </div>
                  <div>
                    RT / nF = {formatSigFigs(nernstK, 3)} V, so (RT / nF) ln Q = {voltsText(a.correction, 3)}
                  </div>
                  <div>
                    E = {voltsText(a.E0cell, 2)} − ({voltsText(a.correction, 3)}) = <strong>{voltsText(a.E, 3)}</strong>
                    {!state.saltBridge && <span className="gc-warn"> — but the voltmeter reads 0 V: no salt bridge, no circuit.</span>}
                  </div>
                  <div className="muted gc-small">
                    In base-10 form at this temperature: E = E° − ({formatSigFigs(logK * a.n, 3)} / n) log Q
                    {state.temperature === STANDARD_T ? " — the familiar 0,059 / n at 25 °C." : "."}
                  </div>
                </dd>
                {state.load && (
                  <>
                    <dt>Internal resistance</dt>
                    <dd>
                      {!state.saltBridge ? (
                        <span className="muted">No salt bridge: no current flows, whatever the resistor.</span>
                      ) : a.measuredOnly ? (
                        <span className="muted">Measured against hydrogen, no current is drawn here: switch the reference off to connect the resistor.</span>
                      ) : (
                        <>
                          <div>
                            EMF (no load) ε = {voltsText(Math.max(0, a.E), 3).replace("+", "")}; with {formatNumber(state.loadOhms, 2)} Ω connected the terminal pd V ={" "}
                            {voltsText(a.terminal, 3).replace("+", "")} and I = {formatSigFigs(a.current, 3)} A
                          </div>
                          <div>
                            r = (ε − V) / I = ({formatFixed(Math.max(0, a.E), 3)} − {formatFixed(a.terminal, 3)}) / {formatSigFigs(a.current, 3)} ={" "}
                            <strong>{formatNumber(a.internalR, 1)} Ω</strong> ({state.area === "strip" ? "strips" : state.area} for electrodes,{" "}
                            {state.bridgeStrength === "saturated" ? "a saturated" : "a diluted"} salt bridge)
                          </div>
                        </>
                      )}
                    </dd>
                  </>
                )}
                <dt>Points to make</dt>
                <dd>
                  <ul className="gc-points">
                    {talkingPoints(a, state).map((p, i) => (
                      <li key={i}>{p}</li>
                    ))}
                  </ul>
                </dd>
              </dl>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
