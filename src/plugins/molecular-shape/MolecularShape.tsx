// Molecular Shape: VSEPR and polarity for G11. Pick a molecule, or build one
// from bonding and lone pairs, and turn its ball-and-stick model: the shape's
// name and bond angle, δ⁺ and δ⁻, each bond's dipole and whether they cancel.
// Beside it, the atoms' electronegativities and each bond's ΔEN on the
// polarity scale. The working goes from valence electrons to the verdict.

import { Fragment, PointerEvent, ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { useAppPick } from "../../store/appStore";
import { savePluginFile } from "../host";
import { canvasToPng, mm } from "../png";
import { enterFullscreen, restoreWindow } from "../../lib/teachingWindow";
import Icon from "../../components/Icon";
import Segmented from "../../components/Segmented";
import { isNarrow, printCanvas, sizeCanvas } from "../shared/canvas";
import { Memo, NumberField } from "../shared/SimControls";
import { useRedraw } from "../shared/useRedraw";
import TeacherMode, { TeacherReadout, TeacherSlider } from "../shared/TeacherMode";
import { useTouchDrag } from "../shared/useTouchDrag";
import { MOLECULES, Model, hasGroups, maxLone, memo, modelOf, modelOfBuilt, moleculeById, pairsWords, plainFormula, shapeWords } from "./vsepr";
import { APP_H, APP_W, GRAPH_H, GRAPH_W, Look, ModelView, SMALL_APP_H, SMALL_APP_W, SMALL_CHART_H, SMALL_H, SMALL_W, START_VIEW, drawChart, drawModel, holdsModel } from "./drawing";
import { usePhone } from "../shared/usePhone";
import { ShapeMode, useShape } from "./shapeStore";
import "../shared/sim-controls.css";
import "./molecular-shape.css";

const PRINT_MM_PER_UNIT = 0.15;
/** The slow turn of Spin, radians a second. */
const SPIN = 0.45;

const POINTS: Array<[string, string]> = [
  ["VSEPR", "Valence shell electron pair repulsion: the electron pairs round the central atom repel each other, so they move as far apart as they can."],
  ["Bonding and lone pairs", "Count the bonding pairs (a double or triple bond counts once, as one direction) and the lone pairs. Lone pairs repel more strongly than bonding pairs, so they squeeze the bonds closer together."],
  ["The shapes", "Linear (180°), trigonal planar (120°), tetrahedral (109,5°), trigonal bipyramidal (90° and 120°), octahedral (90°). With lone pairs: trigonal pyramidal (NH₃, 107°) and angular, or bent (H₂O, 104,5°)."],
  ["Polar bonds", "A bond is polar when its atoms' electronegativities differ: the more electronegative atom is δ⁻. A bond is non-polar (pure) only when the difference is 0, so C–H (0,4) is slightly polar. Each atom shows the δ of its most polar bond."],
  ["Polar molecules", "A molecule is polar when its bond dipoles don't cancel. Polar bonds in a symmetrical shape (CO₂, BF₃, CCl₄) cancel, so the molecule is non-polar."],
];

const ASK: Array<[string, string]> = [
  ["Why is water angular and not linear?", "The oxygen atom has two bonding pairs and two lone pairs: four pairs, arranged tetrahedrally. Only two of them hold atoms, so the molecule is angular, and the lone pairs squeeze the angle to 104,5°."],
  ["CO₂ and H₂O both have two polar bonds. Why is only water polar?", "CO₂ is linear, so its two bond dipoles point in opposite directions and cancel. Water is angular, so its bond dipoles add up to a net dipole."],
  ["Why is NH₃'s bond angle smaller than CH₄'s?", "NH₃ has a lone pair, which repels the bonding pairs more strongly than another bond would, pushing them closer: 107° instead of 109,5°."],
  ["Is CH₃Cl polar? And CCl₄?", "CH₃Cl is polar: the atoms round the carbon aren't all the same, so the bond dipoles don't cancel. CCl₄ is non-polar: four equal polar bonds in a tetrahedron cancel."],
];

/** "a" or "an" before a word. */
const anA = (w: string) => `${/^[aeiou]/.test(w) ? "an" : "a"} ${w}`;

export default function MolecularShape() {
  const { showToast } = useAppPick("showToast");
  const st = useShape();
  const { params: p, options: o } = st;
  const q = o.question;

  const [classView, setClassView] = useState(false);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const sceneRef = useRef<HTMLCanvasElement | null>(null);
  const chartRef = useRef<HTMLCanvasElement | null>(null);
  const redraw = useRedraw(sceneRef, chartRef);
  const classViewRef = useRef(classView);
  classViewRef.current = classView;
  // On a phone: the small scenes, with bigger writing.
  const phone = usePhone();
  const phoneRef = useRef(phone);
  phoneRef.current = phone;
  useEffect(() => redraw.mark(), [phone]);
  const view = useRef<ModelView>({ ...START_VIEW });
  const drag = useRef<{ x: number; y: number; yaw: number; pitch: number } | null>(null);

  const def = p.mode === "molecules" ? moleculeById(p.molecule) : null;
  const modelNow = (): Model => {
    const s = useShape.getState().params;
    return s.mode === "molecules" ? modelOf(moleculeById(s.molecule)) : modelOfBuilt(s);
  };
  const m = def ? modelOf(def) : modelOfBuilt(p);

  const lookOf = (screen: boolean): Look => {
    const oo = useShape.getState().options;
    return { screen, question: oo.question, lone: oo.lone, dipoles: oo.dipoles, small: screen && phoneRef.current };
  };

  const draw = () => {
    const fit = classViewRef.current;
    const mm2 = modelNow();
    const look = lookOf(true);
    const scene = sceneRef.current && sizeScene(sceneRef.current);
    if (scene) drawModel(scene, mm2, view.current, look);
    const small = fit || isNarrow(chartRef.current);
    const chart = chartRef.current && (small ? sizeCanvas(chartRef.current, SMALL_W, look.small ? SMALL_CHART_H : SMALL_H, fit) : sizeCanvas(chartRef.current, GRAPH_W, GRAPH_H, false));
    if (chart) drawChart(chart, mm2, look, small);
  };

  const sizeScene = (canvas: HTMLCanvasElement) => (phoneRef.current ? sizeCanvas(canvas, SMALL_APP_W, SMALL_APP_H, classViewRef.current) : sizeCanvas(canvas, APP_W, APP_H, classViewRef.current));

  /** The model without the chart, which stays the same while the model turns. */
  const drawPicture = () => {
    const scene = sceneRef.current && sizeScene(sceneRef.current);
    if (scene) drawModel(scene, modelNow(), view.current, lookOf(true));
  };

  // The model turns while Spin is on (and isn't being dragged).
  useEffect(() => {
    let frame = 0;
    let last = performance.now();
    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const spinning = useShape.getState().options.spin && !drag.current;
      if (spinning) view.current.yaw += SPIN * dt;
      if (redraw.due()) draw();
      else if (spinning) drawPicture();
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, []);

  // ---------- turning the model ----------

  const onDown = (e: PointerEvent<HTMLCanvasElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    if (phoneRef.current && !holdsModel(((e.clientY - box.top) / box.height) * SMALL_APP_H)) return;
    drag.current = { x: e.clientX, y: e.clientY, yaw: view.current.yaw, pitch: view.current.pitch };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onMove = (e: PointerEvent<HTMLCanvasElement>) => {
    const d = drag.current;
    if (!d) return;
    const w = e.currentTarget.getBoundingClientRect().width || 1;
    const k = (Math.PI * 2) / w;
    view.current.yaw = d.yaw + (e.clientX - d.x) * k;
    view.current.pitch = Math.max(-1.5, Math.min(1.5, d.pitch + (e.clientY - d.y) * k));
    redraw.mark();
  };
  const onUp = () => {
    drag.current = null;
  };
  useTouchDrag(sceneRef, () => drag.current !== null, onUp, classView);
  const resetView = () => {
    view.current = { ...START_VIEW };
    redraw.mark();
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
      if (what === "picture") drawModel(ctx, m, view.current, look);
      else drawChart(ctx, m, look);
      const bytes = await canvasToPng(canvas);
      const tag = def ? def.id : m.formula.replace(/_/g, "").toLowerCase();
      const name = what === "picture" ? `molecular_shape_${tag}.png` : `molecular_shape_${tag}_electronegativity.png`;
      const outcome = await savePluginFile({ name, extension: "png", label: "PNG image", bytes });
      setStatus(outcome.message);
      if (outcome.ok) showToast(`Saved ${name}`);
    } catch (e) {
      console.error("Molecular shape picture save failed", e);
      setStatus(`Could not save the picture: ${e}`);
    } finally {
      setBusy(false);
    }
  };

  // ---------- what to show ----------

  const pairs = m.bonding + m.lonePairs;
  const readoutList: TeacherReadout[] = [
    { id: "pairs", label: hasGroups(m) ? "Bonding groups + lone pairs" : "Bonding + lone pairs", value: `${m.bonding} + ${m.lonePairs}` },
    { id: "shape", label: "Shape", value: q ? "?" : shapeWords(m.shape) },
    { id: "angle", label: "Bond angle", value: q ? "?" : m.angleText },
    { id: "polarity", label: "The molecule", value: q ? "?" : m.polar ? "polar" : "non-polar" },
  ];

  const centre = m.atoms[0].element;
  const polarBonds = m.bonds.some((b) => b.polar);
  const now = `${centre} has ${m.bonding} bonding ${hasGroups(m) ? "group" : "pair"}${m.bonding > 1 ? "s" : ""}${hasGroups(m) ? " (a double or triple bond counts as one)" : ""} and ${m.lonePairs} lone pair${m.lonePairs === 1 ? "" : "s"}: ${pairsWords(m)}${pairs > 1 ? ", pushed as far apart as they can go" : ""}. ${
    m.bonding === 1 ? "Two atoms always lie in a line, so the molecule is linear and has no bond angle." : m.lonePairs ? `The lone pairs repel more, so the atoms make ${anA(shapeWords(m.shape))} shape at ${m.angleText}.` : `With no lone pairs the atoms take that ${shapeWords(m.shape)} arrangement themselves, at ${m.angleText}.`
  } ${polarBonds ? (m.bonding === 1 ? "Its one bond is polar, so the molecule is polar." : m.polar ? "The bond dipoles don't cancel, so the molecule is polar." : "The bond dipoles are equal and point symmetrically, so they cancel: the molecule is non-polar.") : "Its bonds are non-polar, so the molecule is too."}`;

  const steps = memo(m, def);
  const model =
    "Bond angles are the measured ones for the listed molecules (PCl₃'s is 100°, OF₂'s 103°), but CH₂O's, CH₃Cl's and CHCl₃'s are VSEPR's 120° and 109,5°: measured, they differ from those by a degree or two. For a made-up molecule they are VSEPR's estimates. Electronegativities are the data sheet's. The net dipole adds the bond dipoles, each as big as its ΔEN; lone pairs' own contribution is left out.";

  const modePicker = (
    <Segmented<ShapeMode>
      label="Choose a molecule or build one"
      options={[
        { value: "molecules", label: "Molecules" },
        { value: "build", label: "Build one" },
      ]}
      value={p.mode}
      onChange={(v) => st.setParams({ mode: v })}
    />
  );
  const moleculeSelect = (
    <select className="sim-select" aria-label="The molecule" value={p.molecule} onChange={(e) => st.setParams({ molecule: e.target.value })}>
      {MOLECULES.map((d) => (
        <option key={d.id} value={d.id}>
          {plainFormula(d.formula)}: {d.name}
        </option>
      ))}
    </select>
  );
  const check = (label: ReactNode, checked: boolean, onChange: (v: boolean) => void) => (
    <label className="sim-check">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  );
  const spinButton = (
    <button onClick={() => st.setOptions({ spin: !o.spin })}>
      <Icon name={o.spin ? "pause" : "play_arrow"} size={20} /> {o.spin ? "Stop turning" : "Spin"}
    </button>
  );
  const resetButton = (
    <button onClick={resetView}>
      <Icon name="restart_alt" size={20} /> Reset the view
    </button>
  );
  const questionButton = (
    <button onClick={() => st.setOptions({ question: !q })}>
      <Icon name={q ? "visibility" : "quiz"} size={20} /> {q ? "Show the answers" : "Question mode"}
    </button>
  );
  const allAffected = ["pairs", "shape", "angle", "polarity"];

  const picture = (
    <canvas
      ref={sceneRef}
      className="sim-canvas sim-picture ms-model"
      role="img"
      aria-label={`A ball-and-stick model of ${m.name}${q ? "" : `: ${shapeWords(m.shape)}, ${m.polar ? "polar" : "non-polar"}`}. Drag to turn it.`}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onUp}
    />
  );
  const chart = <canvas ref={chartRef} className="sim-canvas" role="img" aria-label="The atoms' electronegativities, and each bond's difference on the polarity scale" />;

  if (classView) {
    return (
      <TeacherMode
        tool="molecular-shape"
        title="Molecular Shape"
        picture={picture}
        graph={chart}
        readouts={readoutList}
        now={q ? null : now}
        onClose={closeClassView}
        bar={
          <>
            {spinButton}
            {resetButton}
            {questionButton}
          </>
        }
        controls={
          <>
            {modePicker}
            {p.mode === "molecules" ? (
              moleculeSelect
            ) : (
              <>
                <TeacherSlider label="Bonding pairs" unit="" value={p.bonding} min={1} max={6} step={1} decimals={0} affects={allAffected} onChange={(v) => st.setParams({ bonding: Math.round(v) })} />
                <TeacherSlider label="Lone pairs" unit="" value={p.lone} min={0} max={Math.max(1, maxLone(p.bonding))} step={1} decimals={0} affects={allAffected} onChange={(v) => st.setParams({ lone: Math.round(v) })} />
                {check("Polar bonds (X more electronegative than A)", p.polarBonds, (v) => st.setParams({ polarBonds: v }))}
              </>
            )}
            {check("The lone pairs", o.lone, (v) => st.setOptions({ lone: v }))}
            {check("δ+, δ− and the dipoles", o.dipoles, (v) => st.setOptions({ dipoles: v }))}
          </>
        }
      />
    );
  }

  return (
    <div className="sim-tool molecular-shape">
      <div className="sim-controls">
        <div className="panel">
          <div className="row sim-row">
            {spinButton}
            {resetButton}
          </div>
          <div className="row sim-row">
            {questionButton}
            <button onClick={openClassView} title="Teacher mode: the model big, with the chart and the controls beside it">
              <Icon name="co_present" size={20} /> Show to class
            </button>
          </div>
          <div className="row sim-row">
            <button className="small" disabled={busy} onClick={() => void save("picture")}>
              <Icon name="save" size={18} /> Save the picture…
            </button>
            <button className="small" disabled={busy} onClick={() => void save("graph")}>
              <Icon name="save" size={18} /> Save the chart…
            </button>
          </div>
          {status && <div className="sim-status muted">{status}</div>}
        </div>

        <div className="panel">
          <h3>The molecule</h3>
          {modePicker}
          {p.mode === "molecules" ? (
            <>
              {moleculeSelect}
              <p className="muted sim-note">From linear CO₂ to octahedral SF₆. Drag the model to turn it.</p>
            </>
          ) : (
            <>
              <NumberField label="Bonding pairs" unit="" value={p.bonding} min={1} max={6} step={1} decimals={0} slider onChange={(v) => st.setParams({ bonding: Math.round(v) })} />
              {maxLone(p.bonding) > 0 ? (
                <NumberField label="Lone pairs" unit="" value={p.lone} min={0} max={maxLone(p.bonding)} step={1} decimals={0} slider onChange={(v) => st.setParams({ lone: Math.round(v) })} />
              ) : (
                <p className="muted sim-note">With {p.bonding} bonding pairs there's no room here for lone pairs: this tool keeps lone pairs to molecules with up to four electron pairs.</p>
              )}
              {check("Polar bonds (X more electronegative than A)", p.polarBonds, (v) => st.setParams({ polarBonds: v }))}
              <p className="muted sim-note">A is the central atom, X an atom bonded to it and E a lone pair, so water is AX₂E₂.</p>
            </>
          )}
        </div>

        <div className="panel">
          <h3>Show</h3>
          {check("The lone pairs", o.lone, (v) => st.setOptions({ lone: v }))}
          {check("δ+, δ− and the dipoles", o.dipoles, (v) => st.setOptions({ dipoles: v }))}
          {check("Spin the model", o.spin, (v) => st.setOptions({ spin: v }))}
        </div>
      </div>

      <div className="sim-main">
        <div className="sim-board">
          <div className="sim-canvas-box">{picture}</div>
          <div className="sim-canvas-box">{chart}</div>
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
            <p className="muted sim-hidden">Question mode: the shape, the bond angle, the dipoles, the polarity and the working are hidden. Switch it off to show them.</p>
          ) : (
            <>
              <h3>What is happening</h3>
              <p className="sim-now">{now}</p>
              <h3>Key points</h3>
              <dl className="sim-steps">
                {POINTS.map(([kk, v]) => (
                  <Fragment key={kk}>
                    <dt>{kk}</dt>
                    <dd>{v}</dd>
                  </Fragment>
                ))}
              </dl>
              <details className="ms-working">
                <summary>The working</summary>
                <Memo steps={steps} />
              </details>
            </>
          )}
          <h3>Ask the class</h3>
          <ul className="ms-ask">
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
