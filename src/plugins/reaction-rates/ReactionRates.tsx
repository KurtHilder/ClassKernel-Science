import { ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { useAppPick } from "../../store/appStore";
import { savePluginFile } from "../host";
import { canvasToPng, mm } from "../png";
import { formatFixed, formatNumber } from "../numbers";
import { enterFullscreen, restoreWindow } from "../../lib/teachingWindow";
import Icon from "../../components/Icon";
import Segmented from "../../components/Segmented";
import { isNarrow, printCanvas, sizeCanvas } from "../shared/canvas";
import { NumberField, Sub } from "../shared/SimControls";
import TeacherMode, { TeacherReadout, TeacherSlider } from "../shared/TeacherMode";
import { usePhone } from "../shared/usePhone";
import { GRAPHS_H, GRAPHS_W, SCENE_H, SCENE_W, SMALL_GRAPHS_H, SMALL_GRAPHS_W, SMALL_SCENE_H, SMALL_SCENE_W, drawGraphs, drawScene } from "./drawing";
import { conditionsLabel, explainChange } from "./explain";
import { INITIAL_SPAN, Reaction, SOLIDS, Solid, Surface, activationEnergy, initialRate, limiting, metalLeft, recentRate, stepSim } from "./rates";
import { Speed, useRates } from "./rateStore";
import "../shared/sim-controls.css";
import "./reaction-rates.css";

const PRINT_MM_PER_UNIT = 0.15;
const SURFACES: Array<{ value: Surface; label: string }> = [
  { value: "lump", label: "One lump" },
  { value: "pieces", label: "Six pieces" },
  { value: "powder", label: "Powder" },
];

/**
 * Reaction rates: collision theory in a beaker of acid with a metal at the
 * bottom, with the Maxwell–Boltzmann distribution and the gas formed against
 * time.
 */
export default function ReactionRates() {
  const { showToast } = useAppPick("showToast");
  const s = useRates();
  const { params: p, options: o, sim, running } = s;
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
      const st = useRates.getState();
      if (st.running && !st.sim.done) {
        stepSim(st.sim, dt * st.options.speed);
        dirty.current = true;
        sinceBump += dt;
        if (st.sim.done) {
          st.setRunning(false);
          sinceBump = 1;
        }
        if (sinceBump > 0.25) {
          sinceBump = 0;
          st.bump();
        }
      }
      if (!dirty.current) return;
      dirty.current = false;
      draw();
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, []);

  const draw = () => {
    const st = useRates.getState();
    const fit = classViewRef.current;
    // On a phone: narrower scenes, with bigger writing. On the page so does a narrow box on a laptop, but in "Show to
    // class" it is short as well, and there they would come out smaller than the wide ones.
    const small = phoneRef.current || (!fit && isNarrow(sceneRef.current));
    const scene = sceneRef.current && (small ? sizeCanvas(sceneRef.current, SMALL_SCENE_W, SMALL_SCENE_H, fit) : sizeCanvas(sceneRef.current, SCENE_W, SCENE_H, fit));
    if (scene) drawScene(scene, st.sim, { screen: true, small });
    const graph = graphRef.current && (small ? sizeCanvas(graphRef.current, SMALL_GRAPHS_W, SMALL_GRAPHS_H, fit) : sizeCanvas(graphRef.current, GRAPHS_W, GRAPHS_H, fit));
    if (graph) drawGraphs(graph, st.sim, st.held, { screen: true, values: st.options.values, histogram: st.options.histogram, question: st.options.question, small });
  };

  // ---------- actions ----------

  const run = () => {
    if (sim.done) s.reset();
    s.setRunning(!running);
  };
  const keep = () => {
    s.hold(conditionsLabel(p));
    s.reset();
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

  const save = async (what: "beaker" | "graphs") => {
    setBusy(true);
    setStatus("Saving…");
    try {
      const [W, H] = what === "beaker" ? [SCENE_W, SCENE_H] : [GRAPHS_W, GRAPHS_H];
      const { canvas, ctx } = printCanvas(W, H, mm(PRINT_MM_PER_UNIT));
      if (what === "beaker") drawScene(ctx, sim, { screen: false });
      else drawGraphs(ctx, sim, s.held, { screen: false, values: o.values, histogram: false, question: q });
      const bytes = await canvasToPng(canvas);
      const name = what === "beaker" ? "reaction_rate_particles.png" : "reaction_rate_graphs.png";
      const outcome = await savePluginFile({ name, extension: "png", label: "PNG image", bytes });
      setStatus(outcome.message);
      if (outcome.ok) showToast(`Saved ${name}`);
    } catch (e) {
      console.error("Reaction rate picture save failed", e);
      setStatus(`Could not save the picture: ${e}`);
    } finally {
      setBusy(false);
    }
  };

  // ---------- panels ----------

  const ea = activationEnergy(sim.params);
  const hot = sim.particles.filter((x) => x.ke >= ea).length;
  const lim = limiting(sim.params);
  const peroxide = sim.params.reaction === "peroxide";
  const solidNow = SOLIDS[sim.params.solid];
  const startRate = initialRate(sim.gas, INITIAL_SPAN);
  const heldRate = s.held ? initialRate(s.held.gas, INITIAL_SPAN) : null;
  const readouts = (
    <div className="sim-readouts">
      <div className="sim-readout">
        <span className="sim-readout-label">{peroxide ? (solidNow.dissolves || sim.params.solid === "none" ? "Molecules decomposed" : "Collisions with the catalyst") : "Collisions with the metal"}</span>
        <span className="sim-readout-value">{formatNumber(peroxide && (solidNow.dissolves || sim.params.solid === "none") ? sim.effective : sim.collisions, 0)}</span>
      </div>
      <div className="sim-readout">
        <span className="sim-readout-label">Effective</span>
        <span className="sim-readout-value">
          {formatNumber(sim.effective, 0)}
          {sim.collisions ? ` (${formatFixed((100 * sim.effective) / sim.collisions, 1)} %)` : ""}
        </span>
      </div>
      <div className="sim-readout">
        <span className="sim-readout-label">Particles with Eₖ ≥ Eₐ now</span>
        <span className="sim-readout-value">
          {hot} of {sim.particles.length}
        </span>
      </div>
      <div className="sim-readout">
        <span className="sim-readout-label">Initial rate (first {INITIAL_SPAN} s)</span>
        <span className="sim-readout-value">{q ? "?" : startRate === null ? "…" : `${formatFixed(startRate, 1)} bubbles·s⁻¹`}</span>
      </div>
      <div className="sim-readout">
        <span className="sim-readout-label">Rate (last 5 s)</span>
        <span className="sim-readout-value">{formatFixed(recentRate(sim), 1)} bubbles·s⁻¹</span>
      </div>
      <div className="sim-readout">
        <span className="sim-readout-label">Left</span>
        <span className="sim-readout-value">
          {peroxide
            ? `${sim.particles.length} H₂O₂${sim.atoms.length ? ` · ${sim.atoms.length} catalyst (unchanged)` : ""}`
            : `${sim.particles.length} acid · ${metalLeft(sim)} metal`}
        </span>
      </div>
    </div>
  );

  const runButton = (
    <button className={running ? "" : "primary"} onClick={run}>
      <Icon name={running ? "pause" : "play_arrow"} size={20} /> {running ? "Pause" : sim.done ? "Run again" : "Run"}
    </button>
  );
  const resetButton = (
    <button onClick={s.reset}>
      <Icon name="restart_alt" size={20} /> Reset
    </button>
  );
  const questionButton = (
    <button onClick={() => s.setOptions({ question: !q })}>
      <Icon name={q ? "visibility" : "quiz"} size={20} /> {q ? "Show the answers" : "Question mode"}
    </button>
  );

  const changes = s.held ? explainChange(s.held, p) : [];
  const nowText =
    peroxide
      ? sim.done
        ? `The hydrogen peroxide has all decomposed, so the graph is flat. The ${solidNow.formula || "test tube"} ${sim.atoms.length ? "is still there, unchanged: a catalyst is not used up" : "made no difference to how much oxygen formed, only to how fast"}.`
        : sim.t === 0
          ? "Press Run. A molecule with enough energy that meets the catalyst the right way round decomposes; every two give a bubble of oxygen."
          : sim.params.solid === "none"
            ? "With nothing added, only the rare molecule with E_k above the high activation energy decomposes: hardly any bubbles. This is the control."
            : `${solidNow.name} gives a pathway with a lower activation energy, so more molecules have E_k ≥ E_a. ${sim.atoms.length ? "The grains are not used up." : "Its dissolved Cu²⁺ ions catalyse throughout the solution."}`
      : sim.done
        ? `The ${lim.reagent} has all reacted: no more effective collisions are possible, so the graph is flat. The amount of gas is set by the limiting reagent, not by how fast it formed.`
        : sim.t === 0
          ? "Press Run. Watch for the glowing particles — the ones with enough energy — and whether they hit the metal the right way round."
          : `Only ${sim.collisions ? formatFixed((100 * sim.effective) / sim.collisions, 1) : "0"} % of the collisions so far were effective. As the acid is used up there are fewer particles to collide, so the rate falls and the gas graph levels off.`;

  if (classView) {
    const big = (text: string, unit: string): ReactNode => (
      <>
        {text} <small>{unit}</small>
      </>
    );
    const decomposing = peroxide && (solidNow.dissolves || sim.params.solid === "none");
    const readoutList: TeacherReadout[] = [
      { id: "coll", label: decomposing ? "Molecules decomposed" : peroxide ? "Collisions with the catalyst" : "Collisions with the metal", value: formatNumber(decomposing ? sim.effective : sim.collisions, 0) },
      {
        id: "eff",
        label: "Effective",
        value: (
          <>
            {formatNumber(sim.effective, 0)}
            {sim.collisions ? <small> ({formatFixed((100 * sim.effective) / sim.collisions, 1)} %)</small> : null}
          </>
        ),
      },
      { id: "hot", label: "Eₖ ≥ Eₐ now", value: big(`${hot}`, `of ${sim.particles.length}`) },
      // The unit in the label, as in Chemical Equilibrium: beside a big value, "bubbles·s⁻¹" breaks onto a line of its own in a half-width cell.
      { id: "r0", label: `Initial rate, first ${INITIAL_SPAN} s (bubbles·s⁻¹)`, value: q ? "?" : startRate === null ? "…" : formatFixed(startRate, 1) },
      { id: "rate", label: "Rate, last 5 s (bubbles·s⁻¹)", value: formatFixed(recentRate(sim), 1) },
      {
        id: "left",
        label: "Left",
        value: peroxide ? (
          big(`${sim.particles.length}`, "H₂O₂")
        ) : (
          <>
            {sim.particles.length} <small>acid</small>{"\u2003"}{metalLeft(sim)} <small>metal</small>
          </>
        ),
      },
    ];
    // With a dashed run to compare with, the line says why this run differs; with two conditions changed, that the test isn't fair.
    const line =
      changes.length === 1 && sim.t > 0
        ? changes[0]
        : changes.length > 1
          ? "More than one condition differs from the dashed run, so the comparison isn't fair: change one condition at a time."
          : nowText;
    const conditions = ["hot", "rate"];
    return (
      <TeacherMode
        tool="collision-theory"
        title="Collision Theory"
        picture={
          <div className="rr-tm">
            <div className="rr-tm-box rr-tm-scene">
              <canvas
                ref={sceneRef}
                className="sim-canvas sim-picture"
                role="img"
                aria-label={peroxide ? "Hydrogen peroxide molecules decomposing on a catalyst" : "Acid particles colliding with a metal at the bottom of a beaker"}
              />
            </div>
            <div className="rr-tm-box rr-tm-graphs">
              <canvas ref={graphRef} className="sim-canvas" role="img" aria-label="The Maxwell–Boltzmann distribution, and the gas formed against time" />
            </div>
          </div>
        }
        readouts={readoutList}
        now={q ? null : <Sub text={line} />}
        onClose={closeClassView}
        bar={
          <>
            {runButton}
            {resetButton}
            <button onClick={keep} disabled={sim.gas.length < 3} title="Keep this run's graphs dashed and start a fresh run">
              <Icon name="content_copy" size={20} /> Keep this run
            </button>
            {questionButton}
          </>
        }
        controls={
          <>
            <Segmented<Reaction>
              small
              label="The reaction"
              options={[
                { value: "acid", label: "A metal in acid" },
                { value: "peroxide", label: "H₂O₂ and a catalyst" },
              ]}
              value={p.reaction}
              onChange={(v) => s.setParams({ reaction: v })}
            />
            <TeacherSlider label="Temperature" unit="°C" value={p.temperature} min={0} max={100} step={1} affects={conditions} onChange={(v) => s.setParams({ temperature: Math.round(v) })} />
            <TeacherSlider
              label={peroxide ? "H₂O₂ concentration" : "Acid concentration"}
              unit="mol·dm⁻³"
              value={p.concentration}
              min={0.5}
              max={2}
              step={0.25}
              decimals={2}
              affects={["left"]}
              onChange={(v) => s.setParams({ concentration: Math.round(v * 4) / 4 })}
            />
            {peroxide ? (
              <>
                <div className="rr-tm-label">Added to the hydrogen peroxide</div>
                <select className="sim-select" aria-label="Added to the hydrogen peroxide" value={p.solid} onChange={(e) => s.setParams({ solid: e.target.value as Solid })}>
                  {(Object.keys(SOLIDS) as Solid[]).map((k) => (
                    <option key={k} value={k}>
                      {SOLIDS[k].formula ? `${SOLIDS[k].name}, ${SOLIDS[k].formula}` : SOLIDS[k].name}
                    </option>
                  ))}
                </select>
              </>
            ) : (
              <>
                <div className="rr-tm-label">The metal (the same mass each way)</div>
                <Segmented<Surface> small label="Surface area of the metal" options={SURFACES} value={p.surface} onChange={(v) => s.setParams({ surface: v })} />
                <label className="sim-check">
                  <input type="checkbox" checked={p.catalyst} onChange={(e) => s.setParams({ catalyst: e.target.checked })} />
                  Add a catalyst
                </label>
              </>
            )}
            {s.held && (
              <div className="rr-tm-held">
                <span>
                  Dashed: {s.held.label}
                  {heldRate !== null ? `, initial rate ${formatFixed(heldRate, 1)} bubbles·s⁻¹` : ""}.
                </span>
                <button className="small" onClick={s.clearHeld}>
                  Clear the dashed run
                </button>
              </div>
            )}
            <div className="rr-tm-label">Speed</div>
            <Segmented<Speed>
              small
              label="Speed"
              options={[1, 2, 4, 8].map((v) => ({ value: v as Speed, label: `×${v}` }))}
              value={o.speed}
              onChange={(v) => s.setOptions({ speed: v })}
            />
            <label className="sim-check">
              <input type="checkbox" checked={o.histogram} onChange={(e) => s.setOptions({ histogram: e.target.checked })} />
              Show the beaker's particles under the curve
            </label>
            <label className="sim-check">
              <input type="checkbox" checked={o.values} onChange={(e) => s.setOptions({ values: e.target.checked })} />
              Numbers on the gas graph's axes
            </label>
          </>
        }
      />
    );
  }

  return (
    <div className="sim-tool reaction-rates">
      <div className="sim-controls">
        <div className="panel">
          <div className="row sim-row">
            {runButton}
            {resetButton}
          </div>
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
            <button onClick={openClassView} title="Teacher mode: the beaker and graphs fill the screen, with big readouts and the conditions beside them">
              <Icon name="co_present" size={20} /> Show to class
            </button>
          </div>
          <div className="row sim-row">
            <button className="small" disabled={busy} onClick={() => void save("beaker")}>
              <Icon name="save" size={18} /> Save the particles…
            </button>
            <button className="small" disabled={busy} onClick={() => void save("graphs")}>
              <Icon name="save" size={18} /> Save the graphs…
            </button>
          </div>
          {status && <div className="sim-status muted">{status}</div>}
          {sim.done && <p className="sim-banner">Finished: the {lim.reagent} has all {peroxide ? "decomposed" : "reacted"}.</p>}
        </div>

        <div className="panel">
          <h3>The conditions</h3>
          <div className="sim-seg">
            <Segmented<Reaction>
              small
              label="The reaction"
              options={[
                { value: "acid", label: "A metal in acid" },
                { value: "peroxide", label: "H₂O₂ and a catalyst" },
              ]}
              value={p.reaction}
              onChange={(v) => s.setParams({ reaction: v })}
            />
          </div>
          <NumberField label="Temperature" unit="°C" value={p.temperature} min={0} max={100} step={1} decimals={0} slider onChange={(v) => s.setParams({ temperature: Math.round(v) })} />
          <NumberField
            label={p.reaction === "peroxide" ? "H₂O₂ concentration" : "Acid concentration"}
            unit="mol·dm⁻³"
            value={p.concentration}
            min={0.5}
            max={2}
            step={0.25}
            decimals={2}
            slider
            onChange={(v) => s.setParams({ concentration: Math.round(v * 4) / 4 })}
          />
          {p.reaction === "peroxide" ? (
            <>
              <label className="sim-field-label" htmlFor="rr-solid" style={{ display: "block", margin: "6px 0" }}>
                Added to the hydrogen peroxide (a spatula tip)
              </label>
              <select id="rr-solid" className="sim-select" value={p.solid} onChange={(e) => s.setParams({ solid: e.target.value as Solid })}>
                {(Object.keys(SOLIDS) as Solid[]).map((k) => (
                  <option key={k} value={k}>
                    {SOLIDS[k].formula ? `${SOLIDS[k].name}, ${SOLIDS[k].formula}` : SOLIDS[k].name}
                  </option>
                ))}
              </select>
              <p className="muted sim-note">
                2H₂O₂ → 2H₂O + O₂. Run each one, keep it, and try the next: the steepest start is the best catalyst. The order here is this model's, so compare it
                with what the class sees in the test tubes.
              </p>
            </>
          ) : (
            <>
              <div className="sim-field-label" style={{ margin: "6px 0" }}>
                The metal (the same mass each way)
              </div>
              <div className="sim-seg">
                <Segmented<Surface> small label="Surface area of the metal" options={SURFACES} value={p.surface} onChange={(v) => s.setParams({ surface: v })} />
              </div>
              <label className="sim-check">
                <input type="checkbox" checked={p.catalyst} onChange={(e) => s.setParams({ catalyst: e.target.checked })} />
                Add a catalyst
              </label>
              <p className="muted sim-note">Temperature and the catalyst change the run as it goes; a new concentration or surface starts a new run.</p>
            </>
          )}
        </div>

        <div className="panel">
          <h3>Compare two experiments</h3>
          <div className="row sim-row">
            <button onClick={keep} disabled={sim.gas.length < 3} title="Keep this run's graphs dashed and start a fresh run">
              Keep this run and start again
            </button>
          </div>
          {s.held && (
            <div className="row sim-row">
              <span className="muted sim-note">
                Dashed: {s.held.label}
                {heldRate !== null ? `, initial rate ${formatFixed(heldRate, 1)} bubbles·s⁻¹` : ""}.
              </span>
              <button className="small" onClick={s.clearHeld}>
                Clear the dashed run
              </button>
            </div>
          )}
          <p className="muted sim-note">Run one experiment, keep it, change one condition and run again: the two curves on each graph show the difference.</p>
        </div>

        <div className="panel">
          <h3>Display</h3>
          <label className="sim-check">
            <input type="checkbox" checked={o.histogram} onChange={(e) => s.setOptions({ histogram: e.target.checked })} />
            Show the beaker's particles under the curve
          </label>
          <label className="sim-check">
            <input type="checkbox" checked={o.values} onChange={(e) => s.setOptions({ values: e.target.checked })} />
            Numbers on the gas graph's axes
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
              aria-label={peroxide ? "Hydrogen peroxide molecules decomposing on a catalyst" : "Acid particles colliding with a metal at the bottom of a beaker"}
            />
          </div>
          <div className="sim-canvas-box">
            <canvas ref={graphRef} className="sim-canvas" role="img" aria-label="The Maxwell–Boltzmann distribution, and the gas formed against time" />
          </div>
          {readouts}
        </div>

        <div className="panel sim-notes">
          {q ? (
            <p className="muted sim-hidden">Question mode: the explanations are hidden. Switch it off to show them.</p>
          ) : (
            <>
              <h3>What is happening</h3>
              <p className="sim-now">
                <Sub text={nowText} />
              </p>
              {changes.length > 0 && (
                <dl className="sim-steps" style={{ marginBottom: 14 }}>
                  <dt>Compared with the dashed run</dt>
                  <dd>
                    {changes.map((c, i) => (
                      <div key={i}>
                        <Sub text={c} />
                      </div>
                    ))}
                  </dd>
                </dl>
              )}
            </>
          )}
          <h3>Exam points</h3>
          <dl className="sim-steps">
            <dt>Collision theory</dt>
            <dd>
              <Sub text="A reaction happens only when particles collide effectively: with the correct orientation and with kinetic energy equal to or greater than the activation energy, E_k ≥ E_a." />
            </dd>
            <dt>Rate</dt>
            <dd>The reaction rate is directly proportional to the number of effective collisions per unit time — say "per unit time", not just "more collisions".</dd>
            <dt>Initial rate</dt>
            <dd>
              The gradient of the straight part of the gas–time graph at the start (here a line fitted to the first {INITIAL_SPAN} s). Compare initial rates: the time to
              finish also depends on how much there is to react.
            </dd>
            <dt>Testing the gas</dt>
            <dd>Oxygen relights a glowing splint; hydrogen burns with a squeaky pop; carbon dioxide turns limewater milky.</dd>
            <dt>The distribution</dt>
            <dd>
              <Sub text="Hotter: the curve flattens and its peak moves to higher energy, with the same area (the same number of particles); more of it lies beyond E_a. A catalyst leaves the curve alone and moves E_a to the left." />
            </dd>
            <dt>Concentration</dt>
            <dd>
              <Sub text="More particles: the whole curve is taller, so more of them lie beyond E_a — though the same fraction." />
            </dd>
            <dt>Catalyst</dt>
            <dd>A substance that increases the rate of the reaction but remains unchanged at the end of the reaction: an alternative pathway of lower activation energy.</dd>
            <dt>Measuring</dt>
            <dd>Gas volume (a syringe or an upturned cylinder), loss of mass of the flask, a colour change, or a precipitate hiding a cross (turbidity).</dd>
            <dt>The final amount</dt>
            <dd>Set by the limiting reagent: changing the rate changes how soon the graph levels off, not where.</dd>
          </dl>
          <p className="muted sim-note">
            The model: one effective collision stands for one metal atom reacting (magnesium really needs two H⁺ for each atom), and the activation energy is scaled so the
            shaded tail is big enough to see. Real activation energies are many times larger compared with the particles' energies, so a real reaction is far more
            sensitive to temperature than this beaker is.
          </p>
        </div>
      </div>
    </div>
  );
}
