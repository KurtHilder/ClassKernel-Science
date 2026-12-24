import { ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { useAppPick } from "../../store/appStore";
import { savePluginFile } from "../host";
import { canvasToPng, mm } from "../png";
import { formatFixed, formatNumber, formatSigFigs } from "../numbers";
import { enterFullscreen, restoreWindow } from "../../lib/teachingWindow";
import Icon from "../../components/Icon";
import Segmented from "../../components/Segmented";
import { printCanvas, sizeCanvas } from "../shared/canvas";
import { usePhone } from "../shared/usePhone";
import { NumberField, Sub } from "../shared/SimControls";
import TeacherMode, { TeacherButton, TeacherReadout } from "../shared/TeacherMode";
import { NARROW_BELOW, NARROW_GRAPHS, SCENE_H, SCENE_W, SMALL_SCENE_H, SMALL_SCENE_W, WIDE_GRAPHS, drawGraphs, drawScene, phoneRoomOf, pressure, roomOf } from "./drawing";
import { COBALT, Change, ChangeMark, REACTIONS, REACTION_IDS, ReactionData, ReactionId, canApply, kc, qc, stepSim } from "./equilibrium";
import { describeChange, verdict } from "./explain";
import { KcMemo, Factor, kcMemo, memoNumber } from "./memo";
import { stepBox } from "./particles";
import { Speed, useEquilibrium } from "./equilibriumStore";
import "../shared/sim-controls.css";
import "./chemical-equilibrium.css";

const PRINT_MM_PER_UNIT = 0.15;

const sig = (x: number) => (Number.isFinite(x) ? formatSigFigs(x, 3).replace(/^-/, "−") : "—");

/** "+57,2 kJ·mol⁻¹" */
const enthalpy = (r: ReactionData) => `ΔH = ${r.dH > 0 ? "+" : "−"}${formatNumber(Math.abs(r.dH), 1)} kJ·mol⁻¹`;

/** The readouts a change moves at once (the rest follow as the reaction runs). */
function affectsOf(r: ReactionData, change: Change): string[] {
  const all = r.species.map((_, i) => `c${i}`);
  switch (change.kind) {
    case "add":
    case "remove":
      return [`c${change.species}`, "qc"];
    case "heat":
    case "cool":
      return ["T", "kc"];
    case "compress":
    case "expand":
      return [...all, "qc", "p"];
    case "catalyst":
      return [];
    default:
      return [...all, "qc"];
  }
}

/** A fraction, numerator over denominator. */
function Frac({ top, bottom }: { top: ReactNode; bottom: ReactNode }) {
  return (
    <span className="ce-frac">
      <span>{top}</span>
      <span>{bottom}</span>
    </span>
  );
}

const sup = (p: number) => (p > 1 ? <sup>{p}</sup> : null);
const symbols = (fs: Factor[]) =>
  fs.map((f, i) => (
    <span key={i}>
      [{f.formula}]{sup(f.power)}
    </span>
  ));
const values = (fs: Factor[]) =>
  fs.map((f, i) => (
    <span key={i}>
      ({memoNumber(f.c)}){sup(f.power)}
    </span>
  ));

/** The K_c calculation, as a memo sets it out. */
function Memo({ r, memo, from }: { r: ReactionData; memo: KcMemo; from: string }) {
  const g = memo.given;
  const gFormula = r.species[g].formula;
  const vText = formatNumber(memo.V, 3);
  // The answer its own working gives: the concentrations as shown, to three significant figures.
  const k = memo.kcShown;
  return (
    <div className="ce-memo">
      <h3>
        Calculating <Sub text="K_c" />
      </h3>
      <p className="ce-memo-text">
        From {from} to equilibrium at {formatNumber(memo.T, 0)} °C, V = {vText} dm³. At equilibrium [{gFormula}] = {memoNumber(memo.concentration[g])} mol·dm⁻³ (read from the
        graph), so n({gFormula}) = cV = {memoNumber(memo.concentration[g])} × {vText} = {memoNumber(memo.equilibrium[g])} mol.
      </p>
      <div className="ce-table-box">
        <table className="ce-rice">
          <thead>
            <tr>
              <th>
                <span className="sr-only">Amounts</span>
              </th>
              {memo.formulas.map((f) => (
                <th key={f}>{f}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr>
              <th>Mole ratio</th>
              {memo.ratio.map((x, i) => (
                <td key={i}>{x}</td>
              ))}
            </tr>
            <tr>
              <th>Initial (mol)</th>
              {memo.initial.map((x, i) => (
                <td key={i}>{memoNumber(x)}</td>
              ))}
            </tr>
            <tr>
              <th>Change (mol)</th>
              {memo.change.map((x, i) => (
                <td key={i}>{memoNumber(x, true)}</td>
              ))}
            </tr>
            <tr>
              <th>Equilibrium (mol)</th>
              {memo.equilibrium.map((x, i) => (
                <td key={i}>{memoNumber(x)}</td>
              ))}
            </tr>
            <tr>
              <th>
                Concentration (mol·dm⁻³)
                <span className="ce-row-note">c = n/V</span>
              </th>
              {memo.concentration.map((x, i) => (
                <td key={i}>{memoNumber(x)}</td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
      <p className="ce-kc">
        <span>
          <Sub text="K_c" />
        </span>{" "}
        = <Frac top={symbols(memo.top)} bottom={symbols(memo.bottom)} /> = <Frac top={values(memo.top)} bottom={values(memo.bottom)} /> ={" "}
        <strong>{sig(k)}</strong>
      </p>
      <p className="ce-memo-text">
        <Sub
          text={
            Number.isNaN(k)
              ? "Nothing can react, so there is no equilibrium to work out K_c for."
              : `${k > 1 ? "K_c > 1: the equilibrium lies to the right, a high yield of products." : "K_c < 1: the equilibrium lies to the left, a low yield of products."}${
                  r.id === "cobalt" ? " Water, the solvent, is left out of K_c." : ""
                } K_c is given without units.`
          }
        />
      </p>
    </div>
  );
}

/** What one change did, explained. */
function ChangeNotes({ r, mark, index }: { r: ReactionData; mark: ChangeMark; index: number }) {
  const e = describeChange(r, mark.change, mark.before, mark.after);
  return (
    <>
      <h3>
        Change {index + 1}: {mark.label} (at {formatFixed(mark.t, 1)} s)
      </h3>
      <dl className="sim-steps ce-change">
        <dt>Le Chatelier</dt>
        <dd>
          <Sub text={e.principle} />
        </dd>
        <dt>
          <Sub text="K_c" />
        </dt>
        <dd>
          <Sub text={e.kc} />
        </dd>
        <dt>Concentration–time</dt>
        <dd>
          <Sub text={e.concentrations} />
        </dd>
        <dt>Rate–time</dt>
        <dd>
          <Sub text={e.rates} />
        </dd>
        {e.colour && (
          <>
            <dt>What you see</dt>
            <dd>
              <Sub text={e.colour} />
            </dd>
          </>
        )}
      </dl>
    </>
  );
}

/**
 * Chemical equilibrium: a reversible reaction in a closed system, as
 * particles and as the concentration–time and rate–time graphs, disturbed
 * and explained by Le Chatelier's principle.
 */
export default function ChemicalEquilibrium() {
  const { showToast } = useAppPick("showToast");
  const s = useEquilibrium();
  const { params: p, options: o, sim, running } = s;
  const r = REACTIONS[sim.reaction];
  const q = o.question;
  const [classView, setClassView] = useState(false);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const sceneRef = useRef<HTMLCanvasElement | null>(null);
  const graphRef = useRef<HTMLCanvasElement | null>(null);
  const classViewRef = useRef(classView);
  classViewRef.current = classView;
  const phone = usePhone();
  const phoneRef = useRef(phone);
  phoneRef.current = phone;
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
    let sinceBump = 0;
    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const st = useEquilibrium.getState();
      const enter = REACTIONS[st.sim.reaction].gas ? "left" : "top";
      const onPhone = phoneRef.current ? phoneRoomOf(st.sim) : undefined;
      if (st.running) {
        const dtSim = dt * st.options.speed;
        stepSim(st.sim, dtSim);
        stepBox(st.box, st.sim, dt, dtSim, roomOf(st.sim), enter, onPhone);
        dirty.current = true;
        sinceBump += dt;
        if (sinceBump > 0.25) {
          sinceBump = 0;
          st.bump();
        }
      } else if (dirty.current) {
        // Paused: a change still adds or takes away particles, without moving them on.
        stepBox(st.box, st.sim, 0, 0, roomOf(st.sim), enter, onPhone);
      }
      if (!dirty.current) return;
      dirty.current = false;
      draw();
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, []);

  const draw = () => {
    const st = useEquilibrium.getState();
    const fit = classViewRef.current;
    // On a phone: a narrower, taller scene, with bigger writing.
    const small = phoneRef.current;
    const scene = sceneRef.current && (small ? sizeCanvas(sceneRef.current, SMALL_SCENE_W, SMALL_SCENE_H, fit) : sizeCanvas(sceneRef.current, SCENE_W, SCENE_H, fit));
    if (scene) drawScene(scene, st.sim, st.box, { screen: true, small });
    // On a narrow board (a phone), the two graphs go one above the other, big enough to read.
    const board = graphRef.current?.closest(".sim-board, .ce-tm")?.getBoundingClientRect().width ?? 1000;
    const layout = board < NARROW_BELOW ? NARROW_GRAPHS : WIDE_GRAPHS;
    const graph = graphRef.current && sizeCanvas(graphRef.current, layout.w, layout.h, fit);
    if (graph) drawGraphs(graph, st.sim, { screen: true, values: st.options.values, question: st.options.question, small }, layout);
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

  const save = async (what: "picture" | "graphs") => {
    setBusy(true);
    setStatus("Saving…");
    try {
      const [W, H] = what === "picture" ? [SCENE_W, SCENE_H] : [WIDE_GRAPHS.w, WIDE_GRAPHS.h];
      const { canvas, ctx } = printCanvas(W, H, mm(PRINT_MM_PER_UNIT));
      if (what === "picture") drawScene(ctx, sim, s.box, { screen: false });
      else drawGraphs(ctx, sim, { screen: false, values: o.values, question: q });
      const bytes = await canvasToPng(canvas);
      const name = what === "picture" ? "chemical_equilibrium_particles.png" : "chemical_equilibrium_graphs.png";
      const outcome = await savePluginFile({ name, extension: "png", label: "PNG image", bytes });
      setStatus(outcome.message);
      if (outcome.ok) showToast(`Saved ${name}`);
    } catch (e) {
      console.error("Chemical equilibrium picture save failed", e);
      setStatus(`Could not save the picture: ${e}`);
    } finally {
      setBusy(false);
    }
  };

  // ---------- what to show ----------

  const st = sim.state;
  const kNow = kc(r, st.T);
  const qNow = qc(r, st.n, st.V);
  const settled = sim.settledAt !== null;
  const button = (c: { change: Change; label: string }, label = c.label) => (
    <button key={label} className="small" disabled={!canApply(sim, c.change)} onClick={() => s.change(c.change)}>
      {label}
    </button>
  );

  const readouts = (
    <div className="sim-readouts">
      {r.species.map((sp, i) => (
        <div className="sim-readout" key={sp.formula}>
          <span className="sim-readout-label">[{sp.formula}]</span>
          <span className="sim-readout-value">{sig(st.n[i] / st.V)} mol·dm⁻³</span>
          <span className="sim-readout-label">{sig(st.n[i])} mol</span>
        </div>
      ))}
      <div className="sim-readout">
        <span className="sim-readout-label">
          <Sub text={`K_c at ${formatNumber(st.T, 0)} °C`} />
        </span>
        <span className="sim-readout-value">{q ? "?" : sig(kNow)}</span>
      </div>
      <div className="sim-readout">
        <span className="sim-readout-label">
          <Sub text="Q_c now" />
        </span>
        <span className="sim-readout-value">{q ? "?" : sig(qNow)}</span>
      </div>
      {r.gas && (
        <div className="sim-readout">
          <span className="sim-readout-label">Pressure</span>
          <span className="sim-readout-value">{formatNumber(pressure(sim), 0)} kPa</span>
        </div>
      )}
      <div className="sim-readout">
        <span className="sim-readout-label">Equilibrium</span>
        <span className="sim-readout-value">{q ? "?" : settled ? (sim.settledAt! > sim.stretch.t || sim.changes.length ? `at ${formatFixed(sim.settledAt!, 1)} s` : "from the start") : "not yet"}</span>
      </div>
    </div>
  );

  const runButton = (
    <button className={running ? "" : "primary"} onClick={() => s.setRunning(!running)}>
      <Icon name={running ? "pause" : "play_arrow"} size={20} /> {running ? "Pause" : sim.t > 0 ? "Carry on" : "Run"}
    </button>
  );
  const resetButton = (
    <button onClick={s.reset}>
      <Icon name="restart_alt" size={20} /> Start again
    </button>
  );
  const skipButton = (
    <button onClick={s.skip} disabled={settled} title="Run on at once until it reaches equilibrium">
      <Icon name="fast_forward" size={20} /> Skip to equilibrium
    </button>
  );
  const questionButton = (
    <button onClick={() => s.setOptions({ question: !q })}>
      <Icon name={q ? "visibility" : "quiz"} size={20} /> {q ? "Show the answers" : "Question mode"}
    </button>
  );

  const nowText =
    sim.t === 0 && !sim.changes.length
      ? `Press Run. ${verdict(qNow, kNow, settled)}`
      : verdict(qNow, kNow, settled);
  const latest = sim.changes.length ? sim.changes[sim.changes.length - 1] : null;
  const earlier = sim.changes.slice(0, -1);
  const memo = settled ? kcMemo(r, sim.stretch.state, sim.target) : null;
  const memoFrom = sim.changes.length ? `straight after change ${sim.changes.length} (t = ${formatFixed(sim.stretch.t, 1)} s)` : "the start";

  if (classView) {
    const big = (text: string, unit: string): ReactNode => (
      <>
        {text} <small>{unit}</small>
      </>
    );
    const hidden = "?";
    const readoutList: TeacherReadout[] = [
      ...r.species.map((sp, i) => ({ id: `c${i}`, label: `[${sp.formula}] (mol·dm⁻³)`, value: sig(st.n[i] / st.V) })),
      { id: "T", label: "Temperature", value: big(formatNumber(st.T, 0), "°C") },
      ...(r.gas ? [{ id: "p", label: "Pressure", value: big(formatNumber(pressure(sim), 0), "kPa") }] : []),
      { id: "kc", label: <Sub text={`K_c at ${formatNumber(st.T, 0)} °C`} />, value: q ? hidden : <span className="ce-tm-k">{sig(kNow)}</span> },
      { id: "qc", label: <Sub text="Q_c now" />, value: q ? hidden : <span className="ce-tm-k">{sig(qNow)}</span> },
    ];
    // After a change, until it settles again: why the system shifts. Otherwise, where it stands.
    const line = latest && !settled ? describeChange(r, latest.change, latest.before, latest.after).principle : nowText;
    const change = (c: Change, label: string, name?: string) => (
      <TeacherButton key={label} className="small" aria-label={name} title={name} affects={affectsOf(r, c)} disabled={!canApply(sim, c)} onClick={() => s.change(c)}>
        {label}
      </TeacherButton>
    );
    return (
      <TeacherMode
        tool="chemical-equilibrium"
        title="Chemical Equilibrium"
        picture={
          <div className="ce-tm">
            <div className="ce-tm-box ce-tm-scene">
              <canvas
                ref={sceneRef}
                className="sim-canvas sim-picture"
                role="img"
                aria-label={r.gas ? `The gases in a closed syringe: ${r.equation}` : "Cobalt chloride solution in a beaker in a water bath"}
              />
            </div>
            <div className="ce-tm-box ce-tm-graphs">
              <canvas ref={graphRef} className="sim-canvas" role="img" aria-label="Concentration against time, and the forward and reverse rates against time" />
            </div>
          </div>
        }
        readouts={readoutList}
        now={q ? null : <Sub text={line} />}
        onClose={closeClassView}
        bar={
          <>
            {runButton}
            {skipButton}
            {resetButton}
            {questionButton}
          </>
        }
        controls={
          <>
            <div className="ce-tm-label">Change it</div>
            {r.species.map((sp, i) =>
              sp.portion ? (
                <div className="row ce-tm-row" key={sp.formula}>
                  <span className="ce-species">{sp.formula}</span>
                  {change({ kind: "add", species: i }, `+ ${formatNumber(sp.portion, 2)} mol`, `Add ${formatNumber(sp.portion, 2)} mol ${sp.formula}`)}
                  {change({ kind: "remove", species: i }, `− ${formatNumber(sp.portion, 2)} mol`, `Remove ${formatNumber(sp.portion, 2)} mol ${sp.formula}`)}
                </div>
              ) : null,
            )}
            <div className="row ce-tm-row">
              {change({ kind: "heat" }, `Heat by ${r.tStep} °C`)}
              {change({ kind: "cool" }, `Cool by ${r.tStep} °C`)}
            </div>
            {r.gas ? (
              <>
                <div className="row ce-tm-row">
                  {change({ kind: "compress" }, "Halve the volume")}
                  {change({ kind: "expand" }, "Double the volume")}
                </div>
                <div className="row ce-tm-row">
                  {st.catalyst ? change({ kind: "catalyst", on: false }, "Remove the catalyst") : change({ kind: "catalyst", on: true }, "Add a catalyst")}
                </div>
              </>
            ) : (
              <div className="ce-cobalt-changes">
                {change({ kind: "hcl" }, `Add ${formatNumber(COBALT.hcl.volume * 1000, 0)} cm³ concentrated HCl`)}
                {change({ kind: "water" }, `Add ${formatNumber(COBALT.water * 1000, 0)} cm³ water`)}
                {change({ kind: "agno3" }, "Add silver nitrate (AgNO₃)")}
              </div>
            )}
            <div className="ce-tm-label">The reaction</div>
            <select className="sim-select" aria-label="The reaction" value={p.reaction} onChange={(e) => s.setReaction(e.target.value as ReactionId)}>
              {REACTION_IDS.map((id) => (
                <option key={id} value={id}>
                  {REACTIONS[id].short}
                </option>
              ))}
            </select>
            <div className="ce-tm-label">Speed</div>
            <Segmented<Speed>
              small
              label="Speed"
              options={[1, 2, 4, 8].map((v) => ({ value: v as Speed, label: `×${v}` }))}
              value={o.speed}
              onChange={(v) => s.setOptions({ speed: v })}
            />
            <label className="sim-check">
              <input type="checkbox" checked={o.values} onChange={(e) => s.setOptions({ values: e.target.checked })} />
              Numbers on the graphs' axes
            </label>
          </>
        }
      />
    );
  }

  return (
    <div className="sim-tool chemical-equilibrium">
      <div className="sim-controls">
        <div className="panel">
          <div className="row sim-row">
            {runButton}
            {resetButton}
          </div>
          <div className="row sim-row">{skipButton}</div>
          <div className="row sim-row">
            <span className="sim-field-label">Speed</span>
            <Segmented<Speed>
              small
              label="Speed"
              options={[1, 2, 4, 8].map((v) => ({ value: v as Speed, label: `×${v}` }))}
              value={o.speed}
              onChange={(v) => s.setOptions({ speed: v })}
            />
          </div>
          <div className="row sim-row">
            {questionButton}
            <button onClick={openClassView} title="Teacher mode: the particles and graphs fill the screen, with big readouts and the changes beside them">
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
        </div>

        <div className="panel">
          <h3>Change it</h3>
          {r.species.map((sp, i) =>
            sp.portion ? (
              <div className="row sim-row ce-change-row" key={sp.formula}>
                <span className="ce-species">{sp.formula}</span>
                {button({ change: { kind: "add", species: i }, label: "" }, `Add ${formatNumber(sp.portion, 2)} mol`)}
                {button({ change: { kind: "remove", species: i }, label: "" }, `Remove ${formatNumber(sp.portion, 2)} mol`)}
              </div>
            ) : null,
          )}
          <div className="row sim-row">
            {button({ change: { kind: "heat" }, label: `Heat by ${r.tStep} °C` })}
            {button({ change: { kind: "cool" }, label: `Cool by ${r.tStep} °C` })}
          </div>
          {r.gas ? (
            <>
              <div className="row sim-row">
                {button({ change: { kind: "compress" }, label: "Halve the volume" })}
                {button({ change: { kind: "expand" }, label: "Double the volume" })}
              </div>
              <div className="row sim-row">
                {st.catalyst ? button({ change: { kind: "catalyst", on: false }, label: "Remove the catalyst" }) : button({ change: { kind: "catalyst", on: true }, label: "Add a catalyst" })}
              </div>
            </>
          ) : (
            <div className="ce-cobalt-changes">
              {button({ change: { kind: "hcl" }, label: `Add ${formatNumber(COBALT.hcl.volume * 1000, 0)} cm³ concentrated HCl` })}
              {button({ change: { kind: "water" }, label: `Add ${formatNumber(COBALT.water * 1000, 0)} cm³ water` })}
              {button({ change: { kind: "agno3" }, label: "Add silver nitrate (AgNO₃)" })}
            </div>
          )}
          <p className="muted sim-note">
            Each change is marked on the graphs with a numbered dashed line. Let it reach equilibrium first (Skip to equilibrium does it at once), then change one thing
            at a time.
          </p>
        </div>

        <div className="panel">
          <h3>The reaction</h3>
          <select className="sim-select" aria-label="The reaction" value={p.reaction} onChange={(e) => s.setReaction(e.target.value as ReactionId)}>
            {REACTION_IDS.map((id) => (
              <option key={id} value={id}>
                {REACTIONS[id].short}
              </option>
            ))}
          </select>
          <p className="ce-equation">
            {r.equation} <span className="ce-dh">{enthalpy(r)}</span>
          </p>
          <div className="sim-field-label ce-start">Start with</div>
          {r.species.map((sp, i) => (
            <NumberField
              key={sp.formula}
              label={sp.formula}
              unit="mol"
              value={p.n[i]}
              min={0}
              max={sp.max}
              step={sp.portion || 0.01}
              decimals={4}
              onChange={(v) => s.setStart({ n: p.n.map((x, j) => (j === i ? v : x)) })}
            />
          ))}
          {r.gas ? (
            <NumberField label="Volume" unit="dm³" value={p.V} min={r.vMin} max={r.vMax} step={0.5} decimals={2} onChange={(v) => s.setStart({ V: v })} />
          ) : (
            <NumberField label="Volume" unit="cm³" value={p.V * 1000} min={r.vMin * 1000} max={r.vMax * 1000} step={10} decimals={0} onChange={(v) => s.setStart({ V: v / 1000 })} />
          )}
          <NumberField label="Temperature" unit="°C" value={p.T} min={r.tMin} max={r.tMax} step={5} decimals={0} slider onChange={(v) => s.setStart({ T: Math.round(v) })} />
          <p className="muted sim-note">A new reaction or starting condition starts a new run. Values: <Sub text={r.source} />.</p>
        </div>

        <div className="panel">
          <h3>Display</h3>
          <label className="sim-check">
            <input type="checkbox" checked={o.values} onChange={(e) => s.setOptions({ values: e.target.checked })} />
            Numbers on the graphs' axes
          </label>
        </div>
      </div>

      <div className="sim-main" tabIndex={0} role="region" aria-label="Pictures and results">
        <div className="sim-board">
          <div className="sim-canvas-box">
            <canvas
              ref={sceneRef}
              className="sim-canvas sim-picture"
              role="img"
              aria-label={r.gas ? `The gases in a closed syringe: ${r.equation}` : "Cobalt chloride solution in a beaker in a water bath"}
            />
          </div>
          <div className="sim-canvas-box">
            <canvas ref={graphRef} className="sim-canvas" role="img" aria-label="Concentration against time, and the forward and reverse rates against time" />
          </div>
          {readouts}
        </div>

        <div className="panel sim-notes">
          {q ? (
            <p className="muted sim-hidden">
              <Sub text="Question mode: the explanations, K_c and Q_c, and what each change was are hidden. Switch it off to show them." />
            </p>
          ) : (
            <>
              <h3>What is happening</h3>
              <p className="sim-now">
                <Sub text={nowText} />
              </p>
              {latest && <ChangeNotes r={r} mark={latest} index={sim.changes.length - 1} />}
              {earlier.length > 0 && (
                <details className="ce-earlier">
                  <summary>
                    The earlier change{earlier.length > 1 ? "s" : ""} ({earlier.length})
                  </summary>
                  {earlier.map((m, i) => (
                    <ChangeNotes key={i} r={r} mark={m} index={i} />
                  ))}
                </details>
              )}
              {memo ? (
                <Memo r={r} memo={memo} from={memoFrom} />
              ) : (
                <p className="muted ce-memo-wait">
                  <Sub text="The K_c calculation appears here once it reaches equilibrium." />
                </p>
              )}
            </>
          )}
          <h3>Exam points</h3>
          <dl className="sim-steps">
            <dt>Dynamic equilibrium</dt>
            <dd>
              In a closed system, a reversible reaction is at equilibrium when the rate of the forward reaction equals the rate of the reverse reaction. Both reactions carry
              on, so the concentrations stay constant: constant, not equal to each other.
            </dd>
            <dt>A closed system</dt>
            <dd>Nothing enters or leaves it. A reaction that gives off a gas in an open beaker never reaches equilibrium.</dd>
            <dt>Le Chatelier</dt>
            <dd>
              When a system at equilibrium is disturbed (a change in concentration, pressure or temperature), it changes in the way that opposes the disturbance, until a
              new equilibrium is reached.
            </dd>
            <dt>
              <Sub text="K_c" />
            </dt>
            <dd>
              <Sub text="Products over reactants: each equilibrium concentration (mol·dm⁻³) to the power of its coefficient. Solids and pure liquids, such as water as the solvent, are left out. K_c changes only with temperature." />
            </dd>
            <dt>
              <Sub text="The size of K_c" />
            </dt>
            <dd>
              <Sub text="K_c > 1: the equilibrium lies to the right (a high yield). K_c < 1: it lies to the left (a low yield)." />
            </dd>
            <dt>Pressure</dt>
            <dd>
              A smaller volume (a higher pressure) favours the side with fewer moles of gas; with the same number of moles of gas on both sides, it has no effect. An inert
              gas added at constant volume changes nothing.
            </dd>
            <dt>Temperature</dt>
            <dd>
              <Sub text="Heating favours the endothermic reaction, cooling the exothermic one. It is the only change that changes K_c. Both rates rise on heating, the endothermic one more." />
            </dd>
            <dt>A catalyst</dt>
            <dd>
              <Sub text="It increases the forward and reverse rates equally: equilibrium is reached sooner, but the position of equilibrium and K_c don't change." />
            </dd>
            <dt>Reading the graphs</dt>
            <dd>
              One concentration jumps: that substance was added or removed. Every concentration jumps at once: the volume (the pressure) changed. No jumps, but the
              curves bend: the temperature changed. Both rates jump equally and stay equal: a catalyst, or a pressure change with the same moles of gas on both sides.
            </dd>
            {r.id === "haber" && (
              <>
                <dt>The Haber process</dt>
                <dd>
                  A high pressure and a low temperature favour ammonia, but at a low temperature it is too slow (try 350 °C). The compromise: about 450 °C and 200 atm with
                  an iron catalyst, the ammonia removed as it forms.
                </dd>
              </>
            )}
          </dl>
          <p className="muted sim-note">
            <Sub
              text={
                "The model: the reaction's own rate laws, with k_f/k_r = K_c. Heating speeds up both reactions, the endothermic one more (the Arrhenius equation, with " +
                "activation energies smaller than the real ones, so the rates stay on the graph). The time scale is illustrative: each run settles in seconds, while a real " +
                "reaction takes its own time. The rate axis has no numbers for that reason. Each particle stands for a fixed amount, and the particles react both ways at the " +
                "model's rates."
              }
            />
          </p>
        </div>
      </div>
    </div>
  );
}

