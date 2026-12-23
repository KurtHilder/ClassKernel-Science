// Limiting Reactants: choose a reaction (or the rowing warm-up) and the
// amounts, predict which runs out first, then React and watch the particles
// meet in the equation's ratio. What is left over stays, outlined; a bar chart
// shows each amount before and after; the working is laid out memo style.

import { Fragment, ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { useAppPick } from "../../store/appStore";
import { savePluginFile } from "../host";
import { canvasToPng, mm } from "../png";
import { formatNumber } from "../numbers";
import { enterFullscreen, restoreWindow } from "../../lib/teachingWindow";
import Icon from "../../components/Icon";
import Segmented from "../../components/Segmented";
import { isNarrow, printCanvas, sizeCanvas } from "../shared/canvas";
import { usePhone } from "../shared/usePhone";
import { Memo, NumberField, Sub } from "../shared/SimControls";
import TeacherMode, { TeacherReadout, TeacherSlider } from "../shared/TeacherMode";
import { Mode, Outcome, REACTIONS, Reaction, SPECIES, drawnFor, drawnParticles, equationText, memo, molarMass, nothing, num, percentYield, react, yieldTooBig, YIELD_TOO_BIG } from "./limiting";
import { PIC_H, PIC_W, SMALL_SCENE_W, duration, frameAt } from "./scene";
import { Bars, GRAPH_H, GRAPH_W, SMALL_H, SMALL_W, drawBars, drawScene } from "./drawing";
import { MAX_COUNT, MAX_MOLES, MODES, TABS, Tab, amountsNow, current, useLimiting, wholeCounts } from "./limitingStore";
import "../shared/sim-controls.css";
import "./limiting.css";

const PRINT_MM_PER_UNIT = 0.15;

/** A part's name, plural or not: "boat", "oars". */
const partName = (id: string, n = 2) => `${SPECIES[id].name}${n === 1 ? "" : "s"}`;
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** "H_2" as "H₂", for a select's options and the fields' names (which can't hold markup). */
const subs = (s: string) => s.replace(/_(\d)/g, (_, d: string) => "₀₁₂₃₄₅₆₇₈₉"[Number(d)]);

/** A reactant's name: its formula, or the rowing part. */
function nameOf(r: Reaction, id: string): string {
  return r.id === "rowing" ? cap(partName(id)) : SPECIES[id].formula;
}

/** "H_2", or "H_2 and O_2". */
function names(r: Reaction, idx: number[]): string {
  return idx.map((i) => (r.id === "rowing" ? `the ${partName(r.reactants[i].species)}` : SPECIES[r.reactants[i].species].formula)).join(" and ");
}

const ROWING_POINTS: Array<[string, string]> = [
  ["The recipe", "1 boat, 2 rowers and 4 oars make 1 crewed double. The recipe is like a balanced equation: the numbers in front say how many of each you need."],
  ["Runs out first", "The part that runs out first decides how many crews you can make. The other parts are left over."],
  ["Not the fewest", "The part you have fewest of isn't always the one that runs out: 12 oars sounds like a lot, but it is only enough for 3 crews."],
];

const REACTION_POINTS: Array<[string, string]> = [
  ["Limiting reactant", "The reactant that is used up first. It decides how much product can form."],
  ["Excess reactant", "The reactant that is left over when the reaction stops."],
  ["Mole ratio", "The balanced equation gives the ratio in which the reactants react and the products form, in moles (or particles)."],
  ["Theoretical yield", "The most product that can form: worked out from the limiting reactant."],
  ["Percentage yield", "% yield = actual yield ÷ theoretical yield × 100. It is less than 100 % when some product is lost or the reaction is incomplete."],
];

const ROWING_ASK: Array<[string, string]> = [
  ["You have 5 boats, 8 rowers and 24 oars. How many crews can you make, and what runs out first?", "4 crews: the 8 rowers are enough for only 4 boats. 1 boat and 8 oars are left over."],
  ["Why isn't the part you have least of always the one that runs out?", "Because each crew needs different numbers of each part: you have to divide by the recipe's numbers first."],
];

const REACTION_ASK: Array<[string, string]> = [
  ["3 mol H₂ reacts with 1 mol O₂. Which is the limiting reactant?", "O₂: 1 mol O₂ needs only 2 mol H₂, so 1 mol H₂ is left over."],
  ["How do you find the limiting reactant from masses?", "Work out the moles of each (n = m/M), then use the mole ratio to see which would run out first."],
  ["Why is the actual yield usually less than the theoretical yield?", "Some product is lost (when filtering or transferring), side reactions happen, or the reaction doesn't go to completion."],
];

function Ask({ items, question }: { items: Array<[string, string]>; question: boolean }) {
  return (
    <>
      <h3>Ask the class</h3>
      <ul className="lr-ask">
        {items.map(([qn, a]) => (
          <li key={qn}>
            {qn}
            {!question && (
              <details>
                <summary>The answer</summary>
                {a}
              </details>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}

/** The amount of reactant i in the units on screen: "6", "4 mol" or "8 g". */
function amountText(r: Reaction, mode: Mode, whole: boolean, i: number, a: number): string {
  if (whole) return `${a}`;
  if (mode === "grams") return `${num(a * molarMass(r.reactants[i].species))} g`;
  return `${num(a)} mol`;
}

/** The bars: every reactant and product, before, and after as far as the reaction has got. */
function barsFor(r: Reaction, whole: boolean, amounts: number[], o: Outcome, progress: number | null): Bars {
  const nR = r.reactants.length;
  return {
    labels: [...r.reactants, ...r.products].map((t) => (t.species === "crew" ? "Crews" : nameOf(r, t.species))),
    before: [...amounts, ...r.products.map(() => 0)],
    after:
      progress === null
        ? null
        : [...r.reactants.map((t, i) => Math.max(0, amounts[i] - t.coef * o.extent * progress)), ...o.made.map((m) => m * progress)],
    reactants: nR,
    limiting: o.limiting,
    unit: r.id === "rowing" ? "number of parts and crews" : whole ? "number of particles" : "amount (mol)",
  };
}

export default function LimitingReactants() {
  const { showToast } = useAppPick("showToast");
  const s = useLimiting();
  const { settings, options: o, prediction, reactT } = s;
  const q = o.question;
  const r = current(settings);
  const whole = wholeCounts(settings);
  const amounts = amountsNow(settings);
  const out = react(r, amounts, whole);
  const drawn = whole ? drawnParticles(amounts, out) : drawnFor(r, out);
  const T = duration(drawn);
  const reacted = reactT !== null;
  const finished = reacted && reactT >= T;
  const rowing = r.id === "rowing";
  const mode = settings.mode;

  const [classView, setClassView] = useState(false);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const sceneRef = useRef<HTMLCanvasElement | null>(null);
  const graphRef = useRef<HTMLCanvasElement | null>(null);
  const classViewRef = useRef(classView);
  classViewRef.current = classView;
  const phone = useRef(false);
  phone.current = usePhone();
  const clock = useRef(0);

  // The run loop: the reaction's clock, and the picture redrawn (it jiggles).
  useEffect(() => {
    let frame = 0;
    let last = performance.now();
    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      clock.current += dt;
      const st = useLimiting.getState();
      if (st.reactT !== null) {
        const rr = current(st.settings);
        const w = wholeCounts(st.settings);
        const am = amountsNow(st.settings);
        const oo = react(rr, am, w);
        st.tick(dt, duration(w ? drawnParticles(am, oo) : drawnFor(rr, oo)) + 0.05);
      }
      draw();
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, []);

  const draw = () => {
    const st = useLimiting.getState();
    const fit = classViewRef.current;
    const rr = current(st.settings);
    const w = wholeCounts(st.settings);
    const am = amountsNow(st.settings);
    const oo = react(rr, am, w);
    const d = w ? drawnParticles(am, oo) : drawnFor(rr, oo);
    const fr = frameAt(rr, d, st.reactT, phone.current);
    const look = { screen: true, question: st.options.question, clock: clock.current };
    // A phone's scene is taller than the room teacher mode gives a picture: it is as wide as the screen there too.
    const [sw, sh] = fr.stage ? [SMALL_SCENE_W, fr.stage.h] : [PIC_W, PIC_H];
    const scene = sceneRef.current && sizeCanvas(sceneRef.current, sw, sh, fit && !fr.stage);
    if (scene) drawScene(scene, rr, d, fr, oo, st.settings.mode, st.reactT !== null, look);
    const small = fit || isNarrow(graphRef.current);
    const graph = graphRef.current && (small ? sizeCanvas(graphRef.current, SMALL_W, SMALL_H, fit) : sizeCanvas(graphRef.current, GRAPH_W, GRAPH_H, false));
    if (graph) {
      const done = st.reactT !== null && st.reactT >= duration(d);
      const progress = st.reactT === null ? null : done ? 1 : d.sets ? fr.done / d.sets : 1;
      drawBars(graph, barsFor(rr, w, am, oo, progress), { ...look, values: st.options.values }, small);
    }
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
      const [W, H] = what === "picture" ? [PIC_W, PIC_H] : [GRAPH_W, GRAPH_H];
      const { canvas, ctx } = printCanvas(W, H, mm(PRINT_MM_PER_UNIT));
      const look = { screen: false, question: q, clock: 0 };
      // Saved as it ends: after the reaction if it has been run, before it if not.
      const t = reacted ? T : null;
      if (what === "picture") drawScene(ctx, r, drawn, frameAt(r, drawn, t), out, mode, reacted, look);
      else drawBars(ctx, barsFor(r, whole, amounts, out, reacted ? 1 : null), { ...look, values: o.values });
      const bytes = await canvasToPng(canvas);
      const name = `limiting_reactants_${r.id}${what === "graph" ? "_graph" : ""}.png`;
      const outcome = await savePluginFile({ name, extension: "png", label: "PNG image", bytes });
      setStatus(outcome.message);
      if (outcome.ok) showToast(`Saved ${name}`);
    } catch (e) {
      console.error("Limiting reactants picture save failed", e);
      setStatus(`Could not save the picture: ${e}`);
    } finally {
      setBusy(false);
    }
  };

  // ---------- what to show ----------

  const hidden = (v: string) => (q ? "?" : v);
  const reactLabel = rowing ? "Build the crews" : "React";
  const reactButton = (
    <button className="primary" disabled={reacted} onClick={s.react}>
      <Icon name="play_arrow" size={20} /> {reactLabel}
    </button>
  );
  const againButton = (
    <button disabled={!reacted} onClick={s.again} title="Back to before the reaction">
      <Icon name="restart_alt" size={20} /> Start again
    </button>
  );
  const questionButton = (
    <button onClick={() => s.setOptions({ question: !q })}>
      <Icon name={q ? "visibility" : "quiz"} size={20} /> {q ? "Show the answers" : "Question mode"}
    </button>
  );
  const tabs = (
    <div className="sim-seg">
      <Segmented<Tab> label="What to show" options={TABS.map((t) => ({ value: t.id, label: t.name }))} value={settings.tab} onChange={(v) => s.setTab(v)} />
    </div>
  );
  const reactionSelect = (
    <select className="sim-select" aria-label="The reaction" value={settings.reaction} onChange={(e) => s.setReaction(e.target.value)}>
      {["Simple gases", "Metals and acids", "Precipitation and salts"].map((g) => (
        <optgroup key={g} label={g}>
          {REACTIONS.filter((x) => x.group === g).map((x) => (
            <option key={x.id} value={x.id}>
              {subs(equationText(x, false))}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  );
  const modeSwitch = (
    <Segmented<Mode> small label="Amounts as" options={MODES.map((m) => ({ value: m.id, label: m.name }))} value={mode} onChange={(v) => s.setMode(v)} />
  );
  const equationLine = (
    <p className="lr-equation">
      {rowing ? (
        "1 boat + 2 rowers + 4 oars → 1 crewed double"
      ) : (
        <Sub text={equationText(r)} />
      )}
    </p>
  );

  /** One amount: its field range in the units on screen. */
  const field = (i: number) => {
    const id = r.reactants[i].species;
    const M = rowing ? 1 : molarMass(id);
    if (whole) return { value: amounts[i], min: 0, max: MAX_COUNT, step: 1, decimals: 0, unit: "", set: (v: number) => s.setAmount(i, v) };
    if (mode === "grams") {
      const max = Math.ceil((MAX_MOLES * M) / 10) * 10;
      return { value: amounts[i] * M, min: 0, max, step: max > 200 ? 1 : 0.5, decimals: 2, unit: "g", set: (v: number) => s.setAmount(i, v / M) };
    }
    return { value: amounts[i], min: 0, max: MAX_MOLES, step: 0.05, decimals: 2, unit: "mol", set: (v: number) => s.setAmount(i, v) };
  };
  const amountFields = r.reactants.map((t, i) => {
    const fd = field(i);
    return (
      <NumberField
        key={`${r.id}-${mode}-${i}`}
        label={subs(nameOf(r, t.species))}
        unit={fd.unit}
        value={fd.value}
        min={fd.min}
        max={fd.max}
        step={fd.step}
        decimals={fd.decimals}
        slider
        onChange={fd.set}
      />
    );
  });

  const predictOptions: Array<{ value: string; label: ReactNode }> = [
    // One span, so the button's flex gap doesn't split the formula from its subscripts.
    ...r.reactants.map((t, i) => ({ value: String(i), label: rowing ? cap(partName(t.species)) : <span><Sub text={SPECIES[t.species].formula} /></span> })),
    { value: "exact", label: "Neither" },
  ];
  const predict = (
    <Segmented<string>
      small
      label="Which runs out first?"
      options={predictOptions}
      value={prediction === null ? "" : String(prediction)}
      onChange={(v) => !reacted && s.predict(v === "exact" ? "exact" : Number(v))}
    />
  );
  const predictionRight = prediction === null ? null : prediction === "exact" ? out.exact : !out.exact && out.limiting.includes(prediction);
  const verdict =
    finished && prediction !== null && !q ? (
      <p className={predictionRight ? "sim-banner" : "sim-warn"}>
        {predictionRight ? "Right: " : "Not quite: "}
        {nothing(amounts) ? "neither, there was nothing to react." : out.exact ? "neither, the amounts were exactly in the ratio." : <><Sub text={names(r, out.limiting)} /> ran out first.</>}
      </p>
    ) : null;

  // The results, once it has reacted.
  const yi = r.products.findIndex((t) => t.species === r.yieldOf);
  const theoretical = out.made[yi] * (rowing ? 1 : molarMass(r.yieldOf));
  const actual = rowing ? null : settings.actual[r.id];
  const pct = actual === null || whole ? null : percentYield(actual, theoretical);
  const excessIdx = r.reactants.map((_, i) => i).filter((i) => out.left[i] > 0);
  const result = (v: string) => (finished ? hidden(v) : "—");
  const limitingText = out.exact ? "neither" : names(r, out.limiting);
  const productText = rowing
    ? `${out.made[0]}`
    : whole
      ? `${out.made[yi]}`
      : `${num(out.made[yi])} mol (${num(theoretical)} g)`;
  const excessText = excessIdx.length
    ? excessIdx.map((i) => (rowing ? `${out.left[i]} ${partName(r.reactants[i].species, out.left[i])}` : `${amountText(r, mode === "grams" ? "grams" : mode, whole, i, out.left[i])} ${SPECIES[r.reactants[i].species].formula}`)).join(", ")
    : "none";

  const readoutList: TeacherReadout[] = [
    ...r.reactants.map((t, i) => ({
      id: `amount-${i}`,
      label: rowing ? cap(partName(t.species)) : <Sub text={SPECIES[t.species].formula} />,
      value: amountText(r, mode, whole, i, amounts[i]),
    })),
    { id: "limiting", label: rowing ? "Runs out first" : "Limiting reactant", value: finished && !q ? <Sub text={cap(limitingText)} /> : result("") },
    {
      id: "product",
      label: rowing ? "Crews made" : <>Product: <Sub text={SPECIES[r.yieldOf].formula} /></>,
      // The mass smaller, after the moles, so the readout stays on one line.
      value: finished && !q && !rowing && !whole ? <>{num(out.made[yi])} mol <small>({num(theoretical)} g)</small></> : result(productText),
    },
    { id: "excess", label: "Left over", value: finished && !q ? <Sub text={excessText} /> : result("") },
    ...(pct !== null ? [{ id: "yield", label: "% yield", value: result(`${formatNumber(pct, 1)} %`) }] : []),
  ];

  let now: string;
  if (!reacted) now = rowing ? "Which part runs out first? Predict, then press Build the crews." : "Which reactant runs out first? Predict, then press React.";
  else if (!finished)
    now = rowing
      ? "Each crewed double takes 1 boat, 2 rowers and 4 oars."
      : `The particles react in the equation's ratio: ${r.reactants.map((t) => `${t.coef} ${SPECIES[t.species].formula}`).join(" for every ")}.`;
  else if (nothing(amounts)) now = rowing ? "There are no parts, so no crews can be made." : "There is nothing to react: give an amount of each reactant.";
  else if (out.exact) now = rowing ? "Every part was used: the numbers were exactly right for the recipe." : "Both reactants were used up: the amounts were exactly in the mole ratio.";
  else if (rowing)
    now = `The ${partName(r.reactants[out.limiting[0]].species)} ran out first, so only ${out.extent} ${out.extent === 1 ? "crew" : "crews"} could be made. The other parts are left over.`;
  else {
    // In whole particles some of the limiting reactant can be left as well: it isn't an excess.
    const formula = (i: number) => SPECIES[r.reactants[i].species].formula;
    const excess = excessIdx.filter((i) => !out.limiting.includes(i)).map(formula).join(" and ");
    const spare = excessIdx.filter((i) => out.limiting.includes(i)).map((i) => ` ${out.left[i]} ${formula(i)} ${out.left[i] === 1 ? "is" : "are"} left too: too few to react.`);
    now = `${formula(out.limiting[0])} ran out first: it is the limiting reactant, and it decides how much product forms. ${excess} is left over: the excess reactant.${spare.join("")}`;
  }

  const points = rowing ? ROWING_POINTS : REACTION_POINTS;
  const ask = rowing ? ROWING_ASK : REACTION_ASK;
  const steps = memo(r, mode, amounts, pct === null ? null : actual);
  const model = rowing
    ? "A crewed double scull: two rowers, each with a pair of oars. The arithmetic is the same as for particles."
    : "The relative atomic masses are those on the IEB data sheet (Mg 24,3; Cl 35,5; Zn 65,4; the rest whole numbers). Hydrochloric acid is drawn as HCl units to keep the counting simple: in water it is really H₃O⁺ and Cl⁻ ions. Ionic compounds (NaCl, AgNO₃, MgCl₂ and the rest) are drawn as formula units, not as the lattices they really are. " +
      (r.reversible ? "This reaction is an equilibrium (⇌), so in practice less product forms than the most worked out here. " : "") +
      (whole ? "Each drawn particle is one particle." : `Each drawn particle stands for ${num(drawn.unit)} mol, rounded; the numbers and the working use the exact amounts.`);

  const pictureLabel = rowing ? "Boats, rowers and oars, and the crews made from them" : `The particles in ${equationText(r, false).replace(/_/g, "")}`;
  const picture = <canvas ref={sceneRef} className="sim-canvas sim-picture lr-picture" role="img" aria-label={pictureLabel} />;
  const graph = <canvas ref={graphRef} className="sim-canvas" role="img" aria-label="A bar chart of each amount before and after" />;

  if (classView) {
    return (
      <TeacherMode
        tool="limiting-reactants"
        title="Limiting Reactants"
        picture={picture}
        graph={graph}
        readouts={readoutList.filter((x) => !x.id.startsWith("amount-"))}
        now={q ? null : <Sub text={now} />}
        onClose={closeClassView}
        bar={
          <>
            {reactButton}
            {againButton}
            {questionButton}
          </>
        }
        controls={
          <TeacherControls tabs={tabs} rowing={rowing} reactionSelect={reactionSelect} modeSwitch={modeSwitch} equation={equationLine} predict={predict} verdict={verdict}>
            {r.reactants.map((t, i) => {
              const fd = field(i);
              return (
                <TeacherSlider
                  key={`${r.id}-${mode}-${i}`}
                  label={subs(nameOf(r, t.species))}
                  unit={fd.unit}
                  value={fd.value}
                  min={fd.min}
                  max={fd.max}
                  step={fd.step}
                  decimals={fd.decimals}
                  affects={["limiting", "product", "excess", "yield"]}
                  onChange={fd.set}
                />
              );
            })}
          </TeacherControls>
        }
      />
    );
  }

  return (
    <div className="sim-tool limiting-reactants">
      <div className="sim-controls">
        <div className="panel">
          {tabs}
          <div className="row sim-row">
            {reactButton}
            {againButton}
          </div>
          <div className="row sim-row">
            {questionButton}
            <button onClick={openClassView} title="Teacher mode: the animation big, with the graph and the controls beside it">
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
          <h3>{rowing ? "The parts" : "The reaction"}</h3>
          {!rowing && reactionSelect}
          {equationLine}
          {!rowing && <div className="sim-seg">{modeSwitch}</div>}
          {amountFields}
          {!rowing && mode !== "particles" && <p className="muted sim-note">Each drawn particle stands for {num(drawn.unit)} mol.</p>}
        </div>

        <div className="panel">
          <h3>Predict</h3>
          <p className="lr-predict-q">{rowing ? "Which part runs out first?" : "Which reactant runs out first?"}</p>
          {predict}
          {verdict}
        </div>

        {!rowing && !whole && (
          <div className="panel">
            <h3>Percentage yield</h3>
            <label className="sim-check">
              <input type="checkbox" checked={actual !== null} onChange={(e) => s.setActual(e.target.checked ? Math.round(theoretical * 0.8 * 10) / 10 : null)} />
              Give the actual yield
            </label>
            {actual !== null && (
              <NumberField
                label={`Actual mass of ${subs(SPECIES[r.yieldOf].formula)}`}
                unit="g"
                value={actual}
                min={0}
                max={1000}
                step={0.1}
                decimals={1}
                onChange={(v) => s.setActual(v)}
              />
            )}
            {yieldTooBig(pct) && !q && finished && <p className="sim-warn">{YIELD_TOO_BIG}</p>}
          </div>
        )}

        <div className="panel">
          <h3>Display</h3>
          <label className="sim-check">
            <input type="checkbox" checked={o.values} onChange={(e) => s.setOptions({ values: e.target.checked })} />
            Numbers on the graph's axes
          </label>
        </div>
      </div>

      <div className="sim-main">
        <div className="sim-board">
          <div className="sim-canvas-box">{picture}</div>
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
            <p className="muted sim-hidden">Question mode: the results, the working and the explanations are hidden. Switch it off to show them.</p>
          ) : (
            <>
              <h3>What is happening</h3>
              <p className="sim-now">
                <Sub text={now} />
              </p>
              <h3>Key points</h3>
              <dl className="sim-steps">
                {points.map(([k, v]) => (
                  <Fragment key={k}>
                    <dt>{k}</dt>
                    <dd>{v}</dd>
                  </Fragment>
                ))}
              </dl>
              <details className="lr-working">
                <summary>The working</summary>
                <Memo steps={steps} />
              </details>
            </>
          )}
          <Ask items={ask} question={q} />
          {!q && <p className="muted sim-note">{model}</p>}
        </div>
      </div>
    </div>
  );
}

/** Teacher mode's controls: the tab, the reaction and the amounts, then the prediction. */
function TeacherControls({
  tabs,
  rowing,
  reactionSelect,
  modeSwitch,
  equation,
  predict,
  verdict,
  children,
}: {
  tabs: ReactNode;
  rowing: boolean;
  reactionSelect: ReactNode;
  modeSwitch: ReactNode;
  equation: ReactNode;
  predict: ReactNode;
  verdict: ReactNode;
  children: ReactNode;
}) {
  return (
    <>
      {tabs}
      {!rowing && reactionSelect}
      {equation}
      {!rowing && modeSwitch}
      {children}
      <div className="lr-predict">
        <span className="lr-predict-q">{rowing ? "Which part runs out first?" : "Which reactant runs out first?"}</span>
        {predict}
      </div>
      {verdict}
    </>
  );
}
