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
  COUPLES,
  CHLORIDE_CONCENTRATED,
  Candidate,
  Couple,
  DEFAULT_SETUP,
  ELECTROLYTES,
  F,
  MATERIALS,
  PRESETS,
  Product,
  Progress,
  Setup,
  VM,
  OVERPOTENTIAL,
  advance,
  analyse,
  currentAt,
  decompositionVoltage,
  indicatorReading,
  makesGas,
  meltOf,
  electrolyteById,
  fileNameFor,
  freshProgress,
  netText,
  oxidationText,
  presetFor,
  productsOf,
  reductionText,
  talkingPoints,
  three,
  timeText,
  voltsText,
} from "./electrolysis";
import { CellAnimator, SCENE_H, SCENE_W, SMALL_SCENE_W, buildScene, smallSceneH } from "./drawing";
import "../galvanic-cell/galvanic-cell.css";
import "./electrolytic-cell.css";

type Speed = 1 | 60 | 600;
const SPEEDS: Array<{ value: Speed; label: string }> = [
  { value: 1, label: "×1" },
  { value: 60, label: "×60" },
  { value: 600, label: "×600" },
];

const SAVE_W = 2000;
const MAX_AMPS = 5;
const MAX_VOLTS = 12;
type SupplyMode = "current" | "voltage";

/** "Cu²⁺ / Cu". */
const coupleLabel = (c: Couple) => `${c.ox[0].formula} / ${c.red[0].formula}`;

/** "Cu²⁺ (+0,34 V), H₂O (−0,83 V)". */
const candidateList = (list: Candidate[]) => list.map((c) => `${c.agent} (${voltsText(c.couple.E0)})`).join(", ");

/** One line of Faraday's law for something made or used at an electrode. */
function FaradayLine({ product, shared, molten }: { product: Product; shared: boolean; molten: boolean /* the metal forms as a liquid */ }) {
  const ne = three(product.electrons);
  const n = three(product.moles);
  const f = product.formula;
  const where = product.role === "cathode" ? "Cathode" : "Anode";
  const share = shared ? <> ({ne} mol e⁻ went this way)</> : null;
  if (product.dissolved && product.purity < 1) {
    return (
      <div>
        {where}: the impure anode has lost <strong>{three(product.grams)} g</strong>, about {Math.round(product.purity * 100)} % of it{" "}
        {f}: n({f}) = {n} mol. The rest is the impurities: the more reactive ones oxidised, the others fallen as sludge.
        {share}
      </div>
    );
  }
  if (product.dissolved) {
    return (
      <div>
        {where}: n({f}) = n(e⁻) / {product.ratio} = {n} mol, so the anode loses m = nM = {n} × {formatFixed(product.molarMass, 1)} ={" "}
        <strong>{three(product.moles * product.molarMass)} g</strong>
        {share}
      </div>
    );
  }
  return (
    <div>
      {where}: n({f}) = n(e⁻) / {product.ratio} = {n} mol
      {product.volume !== null ? (
        <>
          , V({f}) = nVm = {n} × {formatFixed(VM, 1)} = <strong>{three(product.volume)} dm³</strong> at STP
        </>
      ) : product.molarMass > 0 ? (
        <>
          , m({f}) = nM = {n} × {formatFixed(product.molarMass, 1)} = <strong>{three(product.grams)} g</strong>
          {f === "Br₂" ? " (a gas in the hot cell, but a liquid at STP)" : molten ? " (liquid)" : ""}
        </>
      ) : null}
      {share}
    </div>
  );
}

/** What universal indicator shows round each electrode, and why. */
function IndicatorMemo({ setup, progress }: { setup: Setup; progress: Progress }) {
  const r = indicatorReading(setup, progress);
  const acid = analyse(setup, progress).cathode.couple.id === "H";
  const el = electrolyteById(setup.electrolyte);
  const saltIsAcidic = r.bulk > 6.5 && el.ions.some((i) => i.formula === "Cu²⁺" || i.formula === "Ni²⁺");
  const word = (pH: number) => (pH < 6.5 ? "acidic" : pH > 7.5 ? "basic" : "neutral");
  const colourWord = (pH: number) => (pH < 4 ? "red" : pH < 6 ? "orange-yellow" : pH < 7.5 ? "green" : pH < 10 ? "blue" : "purple");
  return (
    <>
      <dt>Universal indicator</dt>
      <dd>
        <div>
          Round the cathode: pH about {formatFixed(r.cathode, 1).replace("-", "−")}, {colourWord(r.cathode)} — {word(r.cathode)}
          {r.cathode > (acid ? 6.5 : 7.5)
            ? acid
              ? ": H⁺ is reduced there, 2H⁺ + 2e⁻ → H₂, so the solution there loses its acid."
              : ": water is reduced there, 2H₂O + 2e⁻ → H₂ + 2OH⁻, and the OH⁻ makes it basic."
            : "."}
        </div>
        <div>
          Round the anode: pH about {formatFixed(r.anode, 1).replace("-", "−")}, {r.bleach > 0.6 ? "bleached almost colourless" : colourWord(r.anode)} — {word(r.anode)}
          {r.bleach > 0.02
            ? ": chlorine dissolves to form HCl and HOCl, which is acidic and bleaches the indicator."
            : r.anode < 6.5
              ? ": water is oxidised there, 2H₂O → O₂ + 4H⁺ + 4e⁻, and the H⁺ makes it acidic."
              : "."}
        </div>
        {saltIsAcidic && <div>A solution of {el.formula} is itself slightly acidic (the metal ion reacts with water): that is left out here.</div>}
      </dd>
    </>
  );
}

/**
 * Electrolytic cell. A DC supply drives a non-spontaneous reaction: pick the
 * electrolyte and the two electrodes (or one of the usual set-ups), switch on,
 * and watch the ions move, the gases bubble and the metal plate out — with
 * the memo saying what forms at each electrode and why, and Faraday's law for
 * the charge that has passed.
 */
export default function ElectrolyticCell() {
  const { showToast } = useAppPick("showToast");
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const animator = useRef(new CellAnimator());

  // Kept by the tab, over a reload too; a cell that was on comes back switched off.
  const [setup, setSetup] = useKept<Setup>("electrolytic-cells", "setup", DEFAULT_SETUP);
  const [progress, setProgress] = useKept<Progress>("electrolytic-cells", "progress", freshProgress(setup));
  const [amperes, setAmperes] = useKept("electrolytic-cells", "amperes", 2);
  // The supply: a steady current, or a pd you raise from 0 V to find where electrolysis begins.
  const [supplyMode, setSupplyMode] = useKept<SupplyMode>("electrolytic-cells", "supply", "current");
  const [volts, setVolts] = useKept("electrolytic-cells", "volts", 0);
  const [running, setRunning] = useState(false);
  const [speed, setSpeed] = useKept<Speed>("electrolytic-cells", "speed", 60);
  const [stopOn, setStopOn] = useKept("electrolytic-cells", "stop", true);
  const [stopMinutes, setStopMinutes] = useKept("electrolytic-cells", "minutes", 30);
  const [questionMode, setQuestionMode] = useState(false);
  const [classView, setClassView] = useState(false);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);

  const analysis = useMemo(() => analyse(setup, progress), [setup, progress]);
  // The current that flows: as set, or what the pd drives once it is past the decomposition voltage.
  const amps = supplyMode === "voltage" ? currentAt(analysis, volts, MAX_AMPS) : amperes;
  const stopAt = stopOn ? stopMinutes * 60 : Infinity;
  const finished = progress.stopped !== "" || progress.time >= stopAt - 1e-6;

  // The animation loop reads these, so it never restarts on a change. It
  // moves the progress on itself and shows React a copy now and then, so the
  // progress is only ever changed through commit(). typedAt is when a
  // switch-off time was last typed, until its box is left.
  const phone = usePhone();
  // On a phone the picture is the small scene; its height (smallH) goes by what it has to list, and is set by the loop.
  const live = useRef({ setup, progress, amperes, running, speed, stopAt, questionMode, supplyMode, volts, typedAt: -Infinity, phone, smallH: 826 });
  live.current = { ...live.current, setup, amperes, running, speed, stopAt, questionMode, supplyMode, volts, phone };
  /** The current the loop runs the cell at, from the supply as it is set. */
  const ampsNow = (cur: typeof live.current, p: Progress) =>
    cur.supplyMode === "voltage" ? currentAt(analyse(cur.setup, p), cur.volts, MAX_AMPS) : cur.amperes;
  const commit = (next: Progress) => {
    live.current.progress = next;
    setProgress(next);
  };

  const startAgain = (next: Setup) => {
    // Straight into the loop's copy too, so no frame runs the old cell on the new set-up.
    live.current = { ...live.current, setup: next, running: false };
    setRunning(false);
    setSetup(next);
    commit(freshProgress(next));
    animator.current.reset();
  };
  const change = (patch: Partial<Setup>) => startAgain({ ...setup, ...patch });
  const chooseElectrolyte = (id: string) => {
    const el = electrolyteById(id);
    change({ electrolyte: id, concentration: el.defaultConcentration, membrane: id === "nacl" ? setup.membrane : false, collectGas: el.molten ? false : setup.collectGas });
  };
  const choosePreset = (id: string) => {
    const preset = PRESETS.find((p) => p.id === id);
    if (!preset) return;
    if (preset.byVoltage) {
      setSupplyMode("voltage");
      setVolts(0);
      live.current = { ...live.current, supplyMode: "voltage", volts: 0 };
    }
    startAgain(preset.setup);
  };
  const changeVolts = (value: number) => {
    const next = Math.min(MAX_VOLTS, Math.max(0, value));
    setVolts(next);
    if (live.current.progress.time > 0 && next !== volts) commit({ ...live.current.progress, currentChanged: true });
  };
  const reset = () => startAgain(setup);
  const typeStopMinutes = (value: number) => {
    live.current.typedAt = performance.now();
    setStopMinutes(value);
  };
  const stopMinutesTyped = () => {
    live.current.typedAt = -Infinity;
  };
  const changeCurrent = (value: number) => {
    const next = Math.min(MAX_AMPS, Math.max(0.1, value));
    setAmperes(next);
    if (live.current.progress.time > 0 && next !== amperes) commit({ ...live.current.progress, currentChanged: true });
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

  // Set when the box changes size: the loop below then fits the canvas just before it draws.
  const refit = useRef(false);

  useEffect(() => {
    fit();
    const stage = stageRef.current;
    if (!stage || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      refit.current = true;
    });
    observer.observe(stage);
    return () => observer.disconnect();
  }, [fit, classView, phone]);

  // The loop: run the cell on, move the particles, draw. Everything moves on
  // every computer, even one set to show fewer animations: the movement is
  // what the class is watching.
  useEffect(() => {
    let frame = 0;
    let last = performance.now();
    let lastPublished = last;
    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      if (refit.current) {
        refit.current = false;
        fit();
      }
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const current = live.current;
      let p = current.progress;
      let on = current.running;
      if (on) {
        // A half-typed switch-off time doesn't stop the cell: one that the clock has already passed, such as the 4 of
        // 45, waits until the box is left, and when the clock reaches one it stands still for 2 s, for another digit.
        const stopAt = current.typedAt > 0 && p.time > current.stopAt + 1e-6 ? Infinity : current.stopAt;
        const seconds = Math.min(dt * current.speed, stopAt - p.time);
        if (seconds > 0) {
          const flowing = ampsNow(current, p);
          // Below the decomposition voltage the clock runs but nothing happens.
          p = flowing > 0 ? advance(current.setup, p, flowing, seconds) : { ...p, time: p.time + seconds };
        }
        const done = p.stopped !== "" || (p.time >= stopAt - 1e-6 && now - current.typedAt > 2000);
        if (done) on = false;
        if (p !== current.progress) live.current.progress = p;
        if (now - lastPublished > 100 || done) {
          lastPublished = now;
          setProgress(p);
        }
        if (done) setRunning(false);
      }
      const a = analyse(current.setup, p);
      const scene = buildScene(current.setup, p, a, {
        showAnswers: !current.questionMode,
        running: on,
        amperes: ampsNow(current, p),
        volts: current.supplyMode === "voltage" ? current.volts : undefined,
      });
      animator.current.update(dt, scene);
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext("2d");
      if (canvas && ctx) {
        const small = live.current.phone;
        const h = small ? smallSceneH(scene) : SCENE_H;
        if (small && h !== live.current.smallH) {
          live.current.smallH = h;
          fit();
        }
        ctx.setTransform(canvas.width / (small ? SMALL_SCENE_W : SCENE_W), 0, 0, canvas.height / h, 0, 0);
        animator.current.draw(ctx, scene, small);
      }
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [fit]);

  // The class view owns the screen; Escape (or Close) hands it back.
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
      const a = analyse(current.setup, current.progress);
      // Drawn with the supply on, so the ammeter shows the current a question gives.
      animator.current.draw(
        ctx,
        buildScene(current.setup, current.progress, a, {
          showAnswers: !current.questionMode,
          running: true,
          amperes: ampsNow(current, current.progress),
          volts: current.supplyMode === "voltage" ? current.volts : undefined,
        }),
      );
      const bytes = await canvasToPng(canvas);
      const name = fileNameFor(current.setup);
      const outcome = await savePluginFile({ name, extension: "png", label: "PNG image", bytes });
      setStatus(outcome.message);
      if (outcome.ok) showToast(`Saved ${name}`);
    } catch (e) {
      console.error("Electrolytic cell save failed", e);
      setStatus(`Could not save the file: ${e}`);
    } finally {
      setBusy(false);
    }
  };

  const a = analysis;
  const anodeGone = progress.stopped === "anode-gone";
  const el = a.electrolyte;
  const molten = el.molten;
  const products = productsOf(setup, progress);
  const preset = presetFor(setup);
  const shared = (role: "anode" | "cathode") => products.filter((p) => p.role === role).length > 1;
  const sludge = Object.entries(progress.sludge).filter(([, g]) => g > 0);
  const inUse = new Set([...a.cathodeList, ...a.anodeList].map((c) => c.couple.id));
  const chosen = new Set([a.cathode.couple.id, a.anode.couple.id]);
  const tableCouples = Object.values(COUPLES).sort((x, y) => x.E0 - y.E0);

  const runButton = (
    <button className={running ? "" : "primary"} onClick={() => setRunning((r) => !r)} disabled={!running && finished}>
      <Icon name={running ? "pause" : "play_arrow"} size={20} /> {running ? "Switch off" : "Switch on"}
    </button>
  );

  const finishedNote =
    progress.stopped === "anode-gone"
      ? "The anode has dissolved away: Reset to start again."
      : !running && progress.time >= stopAt - 1e-6
        ? `Switched off at ${timeText(stopAt)}. Reset, or switch off later, to run on.`
        : "";

  if (classView) {
    const q = questionMode;
    const big = (text: string, unit: string): ReactNode => (
      <>
        {text} <small>{unit}</small>
      </>
    );
    // What has formed (or, for an anode that dissolves, been lost) at an electrode: the product with the most electrons through it.
    const made = (role: "anode" | "cathode"): ReactNode => {
      const list = products.filter((x) => x.role === role).sort((x, y) => y.electrons - x.electrons);
      const x = list[0];
      if (!x) return "—";
      if (x.volume !== null) return big(formatSigFigs(x.volume, 3), `dm³ ${x.formula}`);
      return big(formatSigFigs(x.grams, 3), x.dissolved ? `g ${x.formula} dissolved` : `g ${x.formula}`);
    };
    const readoutList: TeacherReadout[] = [
      { id: "t", label: "Time", value: timeText(progress.time) },
      ...(supplyMode === "voltage" ? [{ id: "V", label: "Supply pd", value: big(formatFixed(volts, 2), "V") }] : []),
      { id: "I", label: "Current", value: big(formatFixed(amps, 2), "A") },
      { id: "Q", label: "Charge passed", value: big(formatNumber(progress.charge, 0), "C") },
      { id: "cathode", label: "At the cathode (−)", value: q ? "?" : made("cathode") },
      { id: "anode", label: "At the anode (+)", value: q ? "?" : made("anode") },
    ];
    const line =
      progress.stopped === "anode-gone"
        ? "The anode has dissolved away: there is nothing left to oxidise, so the cell has stopped."
        : supplyMode === "voltage" && amps <= 0
          ? `No current yet: the pd is less than electrolysis needs. Raise it slowly and watch for ${makesGas(a) ? "the first bubbles" : "the current to start"}.`
          : `At the cathode (−) ${a.cathode.agent} is reduced${a.cathodeList.length > 1 ? ": the strongest oxidising agent there" : ""}. At the anode (+) ${a.anode.agent} is oxidised${
              a.chlorideException
                ? ": from a concentrated chloride solution chlorine forms, although water has the lower E°"
                : a.chlorideDilute
                  ? ": the chloride solution is dilute, so oxygen forms"
                  : a.anodeList.length > 1
                    ? ": the strongest reducing agent there"
                    : ""
            }.`;
    const supply = ["I", "Q", "cathode", "anode"];
    return (
      <TeacherMode
        tool="electrolytic-cells"
        title="Electrolytic Cells"
        picture={
          <div className="gc-tm" ref={stageRef}>
            <canvas ref={canvasRef} className="gc-canvas" role="img" aria-label={`Electrolytic cell: ${el.name}, ${a.anodeMaterial.name} anode, ${a.cathodeMaterial.name} cathode`} />
          </div>
        }
        readouts={readoutList}
        now={q ? null : line}
        onClose={closeClassView}
        bar={
          <>
            {runButton}
            <button onClick={reset}>
              <Icon name="restart_alt" size={20} /> Reset
            </button>
            <button onClick={() => setQuestionMode((x) => !x)}>
              <Icon name={q ? "visibility" : "quiz"} size={20} /> {q ? "Show the answers" : "Question mode"}
            </button>
          </>
        }
        controls={
          <>
            {finishedNote && <div className="ec-tm-note">{finishedNote}</div>}
            <label className="gc-tm-label" htmlFor="ec-tm-setup">
              Set-up
            </label>
            <select id="ec-tm-setup" className="sim-select" value={preset?.id ?? ""} onChange={(e) => choosePreset(e.target.value)}>
              {!preset && <option value="">Your own</option>}
              {PRESETS.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </select>
            <label className="gc-tm-label" htmlFor="ec-tm-electrolyte">
              Electrolyte
            </label>
            <select id="ec-tm-electrolyte" className="sim-select" value={setup.electrolyte} onChange={(e) => chooseElectrolyte(e.target.value)}>
              {ELECTROLYTES.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.formula}
                  {x.molten ? "(l), molten" : "(aq)"}
                </option>
              ))}
            </select>
            {!molten && (
              <TeacherSlider
                label={`[${el.formula}]`}
                unit="mol·dm⁻³"
                value={setup.concentration}
                min={0.01}
                max={el.maxConcentration}
                step={0.01}
                log
                format={(v) => formatSigFigs(v, 2)}
                affects={["cathode", "anode"]}
                onChange={(v) => change({ concentration: Number(v.toPrecision(2)) })}
              />
            )}
            <div className="ec-tm-pair">
              <label className="gc-tm-label" htmlFor="ec-tm-anode">
                Anode (+)
              </label>
              <select id="ec-tm-anode" className="sim-select" value={setup.anode} onChange={(e) => change({ anode: e.target.value })}>
                {MATERIALS.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
              <label className="gc-tm-label" htmlFor="ec-tm-cathode">
                Cathode (−)
              </label>
              <select id="ec-tm-cathode" className="sim-select" value={setup.cathode} onChange={(e) => change({ cathode: e.target.value })}>
                {MATERIALS.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>
            {setup.electrolyte === "nacl" && (
              <label className="sim-check">
                <input type="checkbox" checked={setup.membrane} onChange={(e) => change({ membrane: e.target.checked })} />
                Membrane between the electrodes
              </label>
            )}
            {!molten && (
              <label className="sim-check">
                <input type="checkbox" checked={setup.collectGas} onChange={(e) => change({ collectGas: e.target.checked })} />
                Collect the gases in tubes
              </label>
            )}
            {!molten && (
              <label className="sim-check">
                <input type="checkbox" checked={setup.indicator} onChange={(e) => change({ indicator: e.target.checked })} />
                Universal indicator in the solution
              </label>
            )}
            <div className="gc-tm-label">The supply</div>
            <Segmented<SupplyMode>
              small
              label="How the supply is set"
              options={[
                { value: "current", label: "Set the current" },
                { value: "voltage", label: "Set the voltage" },
              ]}
              value={supplyMode}
              onChange={(v) => {
                setSupplyMode(v);
                if (live.current.progress.time > 0) commit({ ...live.current.progress, currentChanged: true });
              }}
            />
            {supplyMode === "voltage" ? (
              <TeacherSlider label="Supply pd" unit="V" value={volts} min={0} max={MAX_VOLTS} step={0.1} decimals={1} affects={["V", "I"]} onChange={changeVolts} />
            ) : (
              <TeacherSlider label="Current" unit="A" value={amperes} min={0.1} max={MAX_AMPS} step={0.1} decimals={1} affects={supply} onChange={changeCurrent} />
            )}
            <label className="sim-check">
              <input type="checkbox" checked={stopOn} onChange={(e) => setStopOn(e.target.checked)} />
              Switch off by itself
            </label>
            {stopOn && (
              <TeacherSlider label="Switch off after" unit="min" value={stopMinutes} min={1} max={Math.max(120, stopMinutes)} step={1} decimals={2} affects={[]} onChange={(v) => setStopMinutes(Math.round(v))} />
            )}
            <div className="gc-tm-label">Speed</div>
            <Segmented small label="Running speed" options={SPEEDS} value={speed} onChange={setSpeed} />
          </>
        }
      />
    );
  }

  return (
    <div className="galvanic-cell electrolytic-cell">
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
          <div className="row gc-row ec-stop" onBlur={stopMinutesTyped} onKeyDown={(e) => e.key === "Enter" && stopMinutesTyped()}>
            <label className="gc-check">
              <input type="checkbox" checked={stopOn} onChange={(e) => setStopOn(e.target.checked)} />
              Switch off after
            </label>
            <DecimalInput label="Switch off after, in minutes" min={1} max={600} decimals={2} value={stopMinutes} disabled={!stopOn} onChange={typeStopMinutes} />
            <span className="muted">min</span>
          </div>
          <div className="ec-clock">
            <span>t = {timeText(progress.time)}</span>
            {finishedNote && <span className="muted">{finishedNote}</span>}
          </div>
          <label className="gc-check">
            <input type="checkbox" checked={questionMode} onChange={(e) => setQuestionMode(e.target.checked)} />
            Question mode: hide the products, the labels and the working
          </label>
          <div className="row gc-row">
            <button onClick={openClassView} title="Teacher mode: the cell fills the screen, with big readings and the set-up beside it">
              <Icon name="co_present" size={20} /> Show to class
            </button>
            <button disabled={busy} onClick={() => void save()}>
              <Icon name="save" size={20} /> {busy ? "Saving…" : "Save PNG…"}
            </button>
          </div>
          {status && <div className="gc-status muted">{status}</div>}
        </div>

        <div className="panel">
          <h3>The cell</h3>
          <label className="gc-field">
            <span className="gc-field-label">Set-up</span>
            <select aria-label="Set-up" value={preset?.id ?? ""} onChange={(e) => choosePreset(e.target.value)}>
              {!preset && <option value="">Your own</option>}
              {PRESETS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <p className="muted gc-note">Or build your own: change anything below and the tool works out what happens.</p>
          <label className="gc-field">
            <span className="gc-field-label">Electrolyte</span>
            <select aria-label="Electrolyte" value={setup.electrolyte} onChange={(e) => chooseElectrolyte(e.target.value)}>
              {ELECTROLYTES.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.formula}
                  {e.molten ? "(l), molten" : "(aq)"}
                </option>
              ))}
            </select>
          </label>
          {molten ? (
            <p className="muted gc-note">
              {el.name}, heated to {el.temperature}. There is no water to compete.
            </p>
          ) : (
            <div className="gc-amount">
              <div className="gc-amount-head">
                <span className="gc-amount-label">[{el.formula}]</span>
                <span className="gc-amount-value">
                  <DecimalInput
                    label={`Concentration of ${el.formula} in mol·dm⁻³`}
                    value={setup.concentration}
                    min={0.01}
                    max={el.maxConcentration}
                    onChange={(n) => change({ concentration: n })}
                  />
                  <span className="muted">mol·dm⁻³</span>
                </span>
              </div>
              <input
                type="range"
                aria-label="Concentration slider"
                min={-2}
                max={Math.log10(el.maxConcentration)}
                step={0.01}
                value={Math.log10(setup.concentration)}
                onChange={(e) => change({ concentration: Number((10 ** parseFloat(e.target.value)).toPrecision(2)) })}
              />
            </div>
          )}
          <label className="gc-field">
            <span className="gc-field-label">Anode (+)</span>
            <select aria-label="Anode" value={setup.anode} onChange={(e) => change({ anode: e.target.value })}>
              {MATERIALS.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </label>
          <label className="gc-field">
            <span className="gc-field-label">Cathode (−)</span>
            <select aria-label="Cathode" value={setup.cathode} onChange={(e) => change({ cathode: e.target.value })}>
              {MATERIALS.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </label>
          {setup.electrolyte === "nacl" && (
            <label className="gc-check">
              <input type="checkbox" checked={setup.membrane} onChange={(e) => change({ membrane: e.target.checked })} />
              Membrane between the electrodes
            </label>
          )}
          {!molten && (
            <label className="gc-check">
              <input type="checkbox" checked={setup.collectGas} onChange={(e) => change({ collectGas: e.target.checked })} />
              Collect the gases in tubes
            </label>
          )}
          {!molten && (
            <label className="gc-check">
              <input type="checkbox" checked={setup.indicator} onChange={(e) => change({ indicator: e.target.checked })} />
              Universal indicator in the solution
            </label>
          )}
        </div>

        <div className="panel">
          <h3>The supply</h3>
          <div className="row gc-row" style={{ marginTop: 0, marginBottom: 8 }}>
            <Segmented<SupplyMode>
              small
              label="How the supply is set"
              options={[
                { value: "current", label: "Set the current" },
                { value: "voltage", label: "Set the voltage" },
              ]}
              value={supplyMode}
              onChange={(v) => {
                setSupplyMode(v);
                if (live.current.progress.time > 0) commit({ ...live.current.progress, currentChanged: true });
              }}
            />
          </div>
          {supplyMode === "voltage" ? (
            <>
              <div className="gc-amount">
                <div className="gc-amount-head">
                  <span className="gc-amount-label">Supply pd</span>
                  <span className="gc-amount-value">
                    <DecimalInput label="Supply pd in volts" value={volts} min={0} max={MAX_VOLTS} decimals={2} onChange={changeVolts} />
                    <span className="muted">V</span>
                  </span>
                </div>
                <input type="range" aria-label="Supply pd slider" min={0} max={MAX_VOLTS} step={0.1} value={volts} onChange={(e) => changeVolts(parseFloat(e.target.value))} />
              </div>
              <p className="ec-clock">
                <span>Current: {formatFixed(amps, 2)} A</span>
                <span className="muted">
                  {amps > 0
                    ? makesGas(analysis)
                      ? "Bubbles are forming: the pd is past the voltage electrolysis needs."
                      : "The current flows: metal is deposited at the cathode."
                    : `No current yet: raise the pd slowly and watch for ${makesGas(analysis) ? "the first bubbles" : "the current to start"}.`}
                </span>
              </p>
              <p className="muted gc-note">
                Switch on at 0 V and raise the pd slowly. Electrolysis begins only once the pd is more than the cell's least voltage and the extra the gases need to
                form at the electrodes; past that the current grows as the pd does.
              </p>
            </>
          ) : (
          <>
          <div className="gc-amount">
            <div className="gc-amount-head">
              <span className="gc-amount-label">Current</span>
              <span className="gc-amount-value">
                <DecimalInput label="Current in amperes" value={amperes} min={0.1} max={MAX_AMPS} decimals={2} onChange={changeCurrent} />
                <span className="muted">A</span>
              </span>
            </div>
            <input
              type="range"
              aria-label="Current slider"
              min={0.1}
              max={MAX_AMPS}
              step={0.1}
              value={amperes}
              onChange={(e) => changeCurrent(parseFloat(e.target.value))}
            />
          </div>
          <p className="muted gc-note">
            A steady current, whatever the voltage it takes. q = It, so the current and the time decide how much is
            made.
          </p>
          </>
          )}
        </div>

        <div className="panel">
          <h3>Standard electrode potentials</h3>
          <p className="muted gc-note">The half-reactions these cells can use, as on the data sheet. Those that could happen in this cell are shaded; the two that do are in bold.</p>
          <p className="muted gc-note">
            In this model no current flows with the supply at 0 V. A real cell whose E°cell is positive would deliver a current by itself.
          </p>
          <table className="data gc-table">
            <thead>
              <tr>
                <th>Half-reaction</th>
                <th className="gc-right">E° (V)</th>
              </tr>
            </thead>
            <tbody>
              {tableCouples.map((c) => (
                <tr key={c.id} className={chosen.has(c.id) ? "gc-in-use" : inUse.has(c.id) ? "ec-candidate" : ""}>
                  <td>{reductionText(c)}</td>
                  <td className="gc-right">{voltsText(c.E0)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="gc-main" tabIndex={0} role="region" aria-label="Pictures and results">
        <div className="gc-stage ec-stage" ref={stageRef}>
          <canvas ref={canvasRef} className="gc-canvas" role="img" aria-label={`Electrolytic cell: ${el.name}, ${a.anodeMaterial.name} anode, ${a.cathodeMaterial.name} cathode`} />
        </div>

        <div className="panel gc-analysis">
          {questionMode ? (
            <p className="muted gc-hidden">
              Question mode: the products, the anode and cathode labels, the electron and ion directions and the working
              are hidden. Bubbles and plating still show, for the class to observe. Switch it off to show the memo.
            </p>
          ) : (
            <>
              <h3>The memo</h3>
              <dl className="gc-memo ec-memo">
                <dt>In the cell</dt>
                <dd>
                  {el.name} ({el.ions.map((i) => (molten ? i.formula : `${i.formula}(aq)`)).join(", ")}
                  {molten ? "" : " and water"}). Anode (+): {a.anodeMaterial.name.toLowerCase()}
                  {a.anodeMaterial.inert ? ", inert" : ""}. Cathode (−): {a.cathodeMaterial.name.toLowerCase()}.
                </dd>
                <dt>At the cathode (−)</dt>
                <dd>
                  <div>
                    {a.cathodeList.length > 1 ? (
                      <>
                        Could be reduced: {candidateList(a.cathodeList)}. The strongest oxidising agent (highest E°) is
                        reduced: <strong>{a.cathode.agent}</strong>.
                      </>
                    ) : (
                      <>
                        Only {a.cathode.agent} can be reduced{molten ? ": there is no water" : ""}.
                      </>
                    )}
                  </div>
                  <div>
                    <span className="gc-role gc-cathode">Reduction:</span> {reductionText(a.cathode.couple, meltOf(el))}
                  </div>
                </dd>
                <dt>At the anode (+)</dt>
                <dd>
                  {anodeGone ? (
                    <div>The {a.anodeMaterial.symbol} anode has dissolved away, so nothing is oxidised: the circuit is broken and the cell has stopped.</div>
                  ) : (
                  <>
                  <div>
                    {a.anodeList.length > 1 ? (
                      <>
                        Could be oxidised: {candidateList([...a.anodeList].sort((x, y) => x.couple.E0 - y.couple.E0))}.{" "}
                        {a.chlorideException ? (
                          <>
                            By E° alone H₂O would be oxidised, but from a concentrated chloride solution (at least{" "}
                            {formatFixed(CHLORIDE_CONCENTRATED, 1)} mol·dm⁻³ Cl⁻) chlorine forms instead: oxygen is slow to
                            form at the electrode. So <strong>Cl⁻</strong> is oxidised.
                          </>
                        ) : (
                          <>
                            The strongest reducing agent (lowest E°) is oxidised: <strong>{a.anode.agent}</strong>.
                            {a.chlorideDilute && " The chloride solution is dilute, so O₂ forms, not Cl₂."}
                          </>
                        )}
                      </>
                    ) : (
                      <>
                        Only {a.anode.agent} can be oxidised{molten ? ": there is no water" : ""}.
                      </>
                    )}
                    {a.anodeMaterial.inert && ` The ${a.anodeMaterial.symbol} anode is inert.`}
                  </div>
                  <div>
                    <span className="gc-role gc-anode">Oxidation:</span> {oxidationText(a.anode.couple, meltOf(el))}
                  </div>
                  </>
                  )}
                </dd>
                {!anodeGone && (
                <>
                <dt>Net reaction</dt>
                <dd>{netText(a)}</dd>
                <dt>E°cell</dt>
                <dd>
                  E°cell = E°cathode − E°anode = E°({coupleLabel(a.cathode.couple)}) − E°({coupleLabel(a.anode.couple)}) = (
                  {voltsText(a.cathode.couple.E0)}) − ({voltsText(a.anode.couple.E0)}) ={" "}
                  <strong>{voltsText(a.cathode.couple.E0 - a.anode.couple.E0)}</strong>
                  {a.minVoltage > 0.005
                    ? `: negative, so the reaction is not spontaneous. The supply must give more than ${voltsText(a.minVoltage).replace("+", "")} to drive it.`
                    : a.cathode.couple.E0 - a.anode.couple.E0 > 0.005
                      ? ": positive, so the reaction is spontaneous: it would run by itself, and the supply only makes it faster."
                      : ": the same half-reaction runs forwards at one electrode and backwards at the other, so a small voltage drives it."}
                </dd>
                {supplyMode === "voltage" && (
                  <>
                    <dt>Where it begins</dt>
                    <dd>
                      {!makesGas(a) ? (
                        `No gas forms, so there is no overpotential to overcome: a current flows as soon as ${a.minVoltage > 0.005 ? `the pd is more than ${voltsText(a.minVoltage).replace("+", "")}` : "there is a pd"}.`
                      ) : (
                        <>
                      Bubbles first appear at about <strong>{formatFixed(decompositionVoltage(a), 1)} V</strong>,{" "}
                      {a.minVoltage > 0.005 ? `more than the ${voltsText(a.minVoltage).replace("+", "")} that E° predicts` : "although E° predicts that no pd is needed"}. Gases need an extra voltage to form at the electrodes (their overpotential: here{" "}
                      {[...new Set([...a.cathode.couple.red, ...a.anode.couple.ox].map((t) => t.formula))]
                        .filter((f) => OVERPOTENTIAL[f])
                        .map((f) => `${f} about ${formatFixed(OVERPOTENTIAL[f], 1)} V`)
                        .join(", ")}
                      ), and the solution's resistance takes some of the pd as soon as a current flows.
                        </>
                      )}
                    </dd>
                  </>
                )}
                </>
                )}
                {setup.indicator && !molten && <IndicatorMemo setup={setup} progress={progress} />}
                <dt>Faraday's law</dt>
                <dd>
                  {progress.charge <= 0 ? (
                    <span className="muted">Switch on, and the charge that passes is worked through here.</span>
                  ) : (
                    <>
                      <div>
                        {progress.currentChanged || Math.abs(amps * progress.time - progress.charge) > 0.005 * progress.charge ? (
                          <>
                            q = <strong>{three(progress.charge)} C</strong> (the total that has passed: the current changed
                            during the run)
                          </>
                        ) : (
                          <>
                            q = It = {formatFixed(amps, 2)} A × {three(progress.time)} s = <strong>{three(progress.charge)} C</strong>
                          </>
                        )}
                      </div>
                      <div>
                        n(e⁻) = q / F = {three(progress.charge)} / {formatFixed(F, 0)} ={" "}
                        <strong>{three(progress.charge / F)} mol</strong>
                      </div>
                      {products.map((p) => (
                        <FaradayLine key={`${p.role}:${p.formula}:${p.dissolved}`} product={p} shared={shared(p.role)} molten={molten && !el.metalSolid} />
                      ))}
                      {sludge.length > 0 && (
                        <div>
                          Anode sludge: {sludge.map(([m, g]) => `${three(g)} g ${m}`).join(" and ")} — not oxidised, so it takes no
                          charge.
                        </div>
                      )}
                      <div className="muted gc-small">
                        F = 96 500 C·mol⁻¹; Vm = {formatFixed(VM, 1)} dm³·mol⁻¹ at STP; M from the periodic table.
                      </div>
                    </>
                  )}
                </dd>
                <dt>Points to make</dt>
                <dd>
                  <ul className="gc-points">
                    {talkingPoints(setup, progress, a).map((p, i) => (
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
