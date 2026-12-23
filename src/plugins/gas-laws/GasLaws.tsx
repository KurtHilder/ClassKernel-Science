// Gas Laws: a virtual practical for Boyle's law, Charles' law and the pressure
// law. A syringe of gas stands in a water bath, sealed to a pressure sensor:
// move the plunger or heat the bath, record readings into a table, and plot
// them — p against V and 1/V, V and p against θ and T — with a line of best
// fit extended back to absolute zero. The working applies the law from the
// first reading to now, and finds the amount of gas from pV = nRT.

import { Fragment, ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { useAppPick } from "../../store/appStore";
import { savePluginFile } from "../host";
import { canvasToPng, mm } from "../png";
import { formatFixed, formatNumber } from "../numbers";
import { enterFullscreen, restoreWindow } from "../../lib/teachingWindow";
import Icon from "../../components/Icon";
import Segmented from "../../components/Segmented";
import { isNarrow, printCanvas, seededRandom, sizeCanvas } from "../shared/canvas";
import { Memo, NumberField } from "../shared/SimControls";
import { usePhone } from "../shared/usePhone";
import { useRedraw } from "../shared/useRedraw";
import TeacherMode, { TeacherReadout, TeacherSlider } from "../shared/TeacherMode";
import { keep } from "../shared/useKept";
import { CONSTANT_NAME, GraphKind, KELVIN, LAWS, LIMITS, Law, constantOf, graphAxes, heldSame, memo, stateOf, unfair } from "./gasModel";
import { APP_H, APP_W, GRAPH_H, GRAPH_W, GraphData, Look, Particle, SMALL_APP_H, SMALL_APP_W, SMALL_H, SMALL_W, drawApparatus, drawGraph, stepParticles } from "./drawing";
import { MAX_READINGS, useGas } from "./gasStore";
import "../shared/sim-controls.css";
import "./gas-laws.css";

const PRINT_MM_PER_UNIT = 0.15;
const PARTICLES = 46;

const POINTS: Array<[string, string]> = [
  ["Boyle's law", "The pressure of a fixed amount of gas is inversely proportional to its volume, at constant temperature: pV = constant, so p₁V₁ = p₂V₂."],
  ["Charles' law", "The volume of a fixed amount of gas is directly proportional to its temperature in kelvin, at constant pressure: V/T = constant."],
  ["Pressure law", "The pressure of a fixed amount of gas is directly proportional to its temperature in kelvin, at constant volume: p/T = constant."],
  ["Kelvin", "T = θ + 273. A V–θ or p–θ graph is a straight line that, extended, meets the temperature axis at −273 °C: absolute zero, 0 K."],
  ["Ideal gas", "pV = nRT, with p in Pa, V in m³, T in K and R = 8,31 J·K⁻¹·mol⁻¹. Real gases behave like this at low pressures and high temperatures."],
];

const ASK: Record<Law, Array<[string, string]>> = {
  boyle: [
    ["Why does the pressure rise when the gas is squeezed?", "The same particles, moving at the same average speed, are in a smaller space, so they hit the walls more often: more force on each square metre."],
    ["Why plot p against 1/V?", "A straight line through the origin shows that p is directly proportional to 1/V: p is inversely proportional to V."],
    ["Why should you wait between readings?", "Pushing the plunger quickly warms the gas a little. Waiting lets it settle back to the bath's temperature, so the temperature stays constant."],
  ],
  charles: [
    ["Why does the gas expand when it is heated?", "Its particles move faster and hit the plunger harder and more often, so the plunger moves out until the pressure inside is back to atmospheric."],
    ["Where does the V–θ line meet the temperature axis, and what does it mean?", "At about −273 °C: absolute zero, where the volume of an ideal gas would be zero and its particles would stop."],
    ["Why must the plunger move freely?", "So the pressure stays the same (atmospheric): the law needs constant pressure."],
  ],
  pressure: [
    ["Why does the pressure rise when the gas is heated?", "The particles move faster, so they hit the walls more often and harder; the volume can't change, so the pressure rises."],
    ["Why is the volume clamped?", "So it stays constant: the pressure law holds for a fixed volume."],
    ["Why do sealed aerosol cans warn you not to heat them?", "Heating raises the gas's pressure at constant volume, and the can could burst."],
  ],
};

/** The particles' starting places, the same every time. */
function startParticles(): Particle[] {
  const rand = seededRandom(31);
  return Array.from({ length: PARTICLES }, () => {
    const a = rand() * Math.PI * 2;
    return { u: rand(), v: rand(), du: Math.cos(a), dv: Math.sin(a) };
  });
}

export default function GasLaws() {
  const { showToast } = useAppPick("showToast");
  const st = useGas();
  const { params: g, options: o } = st;
  const q = o.question;
  const law = g.law;
  const readings = st.readings[law];
  useEffect(() => keep("gas-laws", "readings", st.readings), [st.readings]);

  const [classView, setClassView] = useState(false);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const sceneRef = useRef<HTMLCanvasElement | null>(null);
  const graphRef = useRef<HTMLCanvasElement | null>(null);
  const redraw = useRedraw(sceneRef, graphRef);
  const phone = usePhone();
  const phoneRef = useRef(phone);
  phoneRef.current = phone;
  const classViewRef = useRef(classView);
  classViewRef.current = classView;
  const particles = useRef<Particle[]>(startParticles());

  const lookOf = (screen: boolean): Look => {
    const oo = useGas.getState().options;
    return { screen, question: oo.question, particles: oo.particles, small: screen && phoneRef.current };
  };
  const graphData = (): GraphData => {
    const s = useGas.getState();
    return { law: s.params.law, kind: s.options.graph[s.params.law], readings: s.readings[s.params.law], state: stateOf(s.params), params: s.params, theory: s.options.theory };
  };

  const draw = () => {
    const s = useGas.getState();
    const fit = classViewRef.current;
    const look = lookOf(true);
    drawPicture();
    const small = fit || isNarrow(graphRef.current);
    const graph = graphRef.current && (small ? sizeCanvas(graphRef.current, SMALL_W, SMALL_H, fit) : sizeCanvas(graphRef.current, GRAPH_W, GRAPH_H, false));
    if (graph) drawGraph(graph, graphData(), { ...look, values: s.options.values }, small);
  };

  /** The syringe without the graph, which stays the same while the particles move. */
  const drawPicture = () => {
    const { params } = useGas.getState();
    const look = lookOf(true);
    const [w, h] = look.small ? [SMALL_APP_W, SMALL_APP_H] : [APP_W, APP_H];
    const scene = sceneRef.current && sizeCanvas(sceneRef.current, w, h, classViewRef.current);
    if (scene) drawApparatus(scene, params, stateOf(params), particles.current, look);
  };

  // The particles keep moving, while they show.
  useEffect(() => {
    let frame = 0;
    let last = performance.now();
    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const s = useGas.getState();
      const gs = stateOf(s.params);
      if (s.options.particles) stepParticles(particles.current, gs.T, gs.V, dt);
      if (redraw.due()) draw();
      else if (s.options.particles) drawPicture();
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, []);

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
      if (what === "picture") drawApparatus(ctx, g, stateOf(g), particles.current, look);
      else drawGraph(ctx, graphData(), { ...look, values: o.values });
      const bytes = await canvasToPng(canvas);
      const tag = graphAxes(law, o.graph[law]).name.replace("–", "_").replace("/", "over").replace("θ", "theta");
      const name = what === "picture" ? `gas_laws_${law}.png` : `gas_laws_${tag}_graph.png`;
      const outcome = await savePluginFile({ name, extension: "png", label: "PNG image", bytes });
      setStatus(outcome.message);
      if (outcome.ok) showToast(`Saved ${name}`);
    } catch (e) {
      console.error("Gas laws picture save failed", e);
      setStatus(`Could not save the picture: ${e}`);
    } finally {
      setBusy(false);
    }
  };

  // ---------- what to show ----------

  const s = stateOf(g);
  const cn = CONSTANT_NAME[law];
  const k = constantOf(law, s);
  const reading = (v: string, unit: string): ReactNode => (
    <>
      {v} <small>{unit}</small>
    </>
  );
  const readoutList: TeacherReadout[] = [
    { id: "pressure", label: "Pressure, p", value: reading(formatNumber(s.p, 1), "kPa") },
    { id: "volume", label: "Volume, V", value: reading(formatNumber(s.V, 1), "cm³") },
    { id: "temperature", label: `Temperature (θ = ${formatNumber(s.theta, 0)} °C)`, value: reading(formatNumber(s.T, 0), "K") },
    // The unit in the label: "cm³·K⁻¹" beside the number would wrap in teacher mode's half-width column.
    { id: "constant", label: `${cn.label} (${cn.unit})`, value: q ? "?" : formatNumber(k, cn.decimals) },
  ];

  const unfairWhat = unfair(law, readings);
  const full = readings.length >= MAX_READINGS;
  const kText = `${formatNumber(k, cn.decimals)} ${cn.unit}`;
  let now: string;
  if (law === "boyle")
    now = `The water bath keeps the particles at ${formatNumber(s.theta, 0)} °C, so they move at the same average speed. Squeezed into a smaller volume they hit the walls more often, so the pressure rises: halve the volume and the pressure doubles. pV stays at ${kText}.`;
  else if (law === "charles")
    now = `At ${formatNumber(s.T, 0)} K the particles hit the plunger hard enough to push it out to ${formatNumber(s.V, 1)} cm³, where the pressure inside matches the atmosphere's. Heat them and they move faster, so the plunger moves out further: V/T stays at ${kText}.`;
  else
    now = `The plunger is clamped at ${formatNumber(s.V, 1)} cm³. Heat the gas and its particles move faster, hitting the walls more often and harder, so the pressure rises: p/T stays at ${kText}.`;

  const steps = memo(g, readings);
  const model = "The gas is ideal: pV = nRT exactly, with R = 8,31 J·K⁻¹·mol⁻¹ and T = θ + 273. The gas takes the bath's temperature at once, and the readings are rounded as the apparatus is read. With small errors on, each reading is a little off (the sensor within 1 %, the scales within half a division), the same way every time.";

  const recordButton = (
    <button className="primary" disabled={full} onClick={st.record} title={full ? `The table holds ${MAX_READINGS} readings` : "Add the gas now to the table"}>
      <Icon name="add" size={20} /> Record a reading
    </button>
  );
  const clearButton = (
    <button disabled={!readings.length} onClick={st.clear}>
      <Icon name="delete" size={20} /> Clear the readings
    </button>
  );
  const questionButton = (
    <button onClick={() => st.setOptions({ question: !q })}>
      <Icon name={q ? "visibility" : "quiz"} size={20} /> {q ? "Show the answers" : "Question mode"}
    </button>
  );
  const lawPicker = <Segmented<Law> label="The law" options={LAWS.map((l) => ({ value: l.id, label: l.name }))} value={law} onChange={(v) => st.setParams({ law: v })} />;
  const graphPicker = (
    <Segmented<GraphKind>
      small
      label="The graph"
      options={(["first", "second"] as GraphKind[]).map((kd) => ({ value: kd, label: graphAxes(law, kd).name }))}
      value={o.graph[law]}
      onChange={st.setGraph}
    />
  );
  const check = (label: ReactNode, checked: boolean, onChange: (v: boolean) => void) => (
    <label className="sim-check">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  );
  const unfairNote = unfairWhat && (
    <p className="gl-unfair" role="status">
      <Icon name="warning" size={18} /> Not a fair test: {unfairWhat} changed between readings. Clear the readings and start again with it kept the same.
    </p>
  );

  const picture = <canvas ref={sceneRef} className="sim-canvas sim-picture gl-picture" role="img" aria-label={`A syringe of gas in a water bath, sealed to a pressure sensor, for ${LAWS.find((l) => l.id === law)!.name}`} />;
  const graph = <canvas ref={graphRef} className="sim-canvas" role="img" aria-label={`${graphAxes(law, o.graph[law]).name} graph of the readings`} />;

  if (classView) {
    const tempAffects = law === "boyle" ? ["pressure", "temperature", "constant"] : law === "charles" ? ["volume", "temperature"] : ["pressure", "temperature"];
    return (
      <TeacherMode
        tool="gas-laws"
        title="Gas Laws"
        picture={picture}
        graph={graph}
        graphPicker={graphPicker}
        readouts={readoutList}
        now={q ? null : now}
        onClose={closeClassView}
        bar={
          <>
            {recordButton}
            {clearButton}
            {questionButton}
          </>
        }
        controls={
          <>
            {lawPicker}
            <TeacherSlider label="Water bath" unit="°C" value={g.temp} min={0} max={100} step={1} decimals={0} affects={tempAffects} onChange={(v) => st.setParams({ temp: v })} />
            {law !== "charles" && (
              <TeacherSlider
                label={law === "boyle" ? "Volume" : "Volume (clamped)"}
                unit="cm³"
                value={g.volume}
                min={LIMITS.volume[0]}
                max={LIMITS.volume[1]}
                step={1}
                decimals={0}
                affects={law === "boyle" ? ["pressure", "volume"] : ["pressure", "volume", "constant"]}
                onChange={(v) => st.setParams({ volume: v })}
              />
            )}
            <TeacherSlider label="Amount of gas" unit="mol" value={g.n} min={LIMITS.n[0]} max={LIMITS.n[1]} step={0.0001} decimals={4} affects={[law === "charles" ? "volume" : "pressure", "constant"]} onChange={(v) => st.setParams({ n: v })} />
            {check("The particles", o.particles, (v) => st.setOptions({ particles: v }))}
            {unfairNote}
          </>
        }
      />
    );
  }

  const constantHead = (
    <>
      {cn.label} ({cn.unit})
    </>
  );

  return (
    <div className="sim-tool gas-laws">
      <div className="sim-controls">
        <div className="panel">
          <div className="row sim-row">{recordButton}</div>
          <div className="row sim-row">
            <button disabled={!readings.length} onClick={st.undo}>
              <Icon name="undo" size={20} /> Take back the last
            </button>
            {clearButton}
          </div>
          <div className="row sim-row">
            {questionButton}
            <button onClick={openClassView} title="Teacher mode: the apparatus big, with the graph and the controls beside it">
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
          <h3>The law</h3>
          {lawPicker}
          <p className="muted sim-note">
            Keep the {heldSame(law)} and the amount of gas the same; {law === "boyle" ? "change the volume and read the pressure." : law === "charles" ? "heat the bath and read the volume." : "heat the bath and read the pressure."}
          </p>
        </div>

        <div className="panel">
          <h3>The gas</h3>
          <NumberField label="Water bath, θ" unit="°C" value={g.temp} min={0} max={100} step={1} decimals={0} slider onChange={(v) => st.setParams({ temp: Math.round(v) })} />
          {law !== "charles" && (
            <NumberField label={law === "boyle" ? "Volume, V" : "Volume, clamped at"} unit="cm³" value={g.volume} min={LIMITS.volume[0]} max={LIMITS.volume[1]} step={1} decimals={1} slider onChange={(v) => st.setParams({ volume: v })} />
          )}
          <NumberField label="Amount of gas, n" unit="mol" value={g.n} min={LIMITS.n[0]} max={LIMITS.n[1]} step={0.0001} decimals={4} slider onChange={(v) => st.setParams({ n: v })} />
          <button className="small" onClick={st.defaults}>
            <Icon name="restart_alt" size={18} /> Back to the first values
          </button>
        </div>

        <div className="panel">
          <h3>Show</h3>
          {check("The particles", o.particles, (v) => st.setOptions({ particles: v }))}
          {check("The ideal gas's line on the graph", o.theory, (v) => st.setOptions({ theory: v }))}
          {check("Numbers on the graph's axes", o.values, (v) => st.setOptions({ values: v }))}
          {check("Small errors in the readings, as in a real practical", g.errors, (v) => st.setParams({ errors: v }))}
        </div>
      </div>

      <div className="sim-main">
        <div className="sim-board">
          <div className="sim-canvas-box">{picture}</div>
          <div className="sim-seg gl-graph-picker">{graphPicker}</div>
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

        <div className="panel gl-readings">
          <h3>Readings</h3>
          {unfairNote}
          {readings.length ? (
            <div className="gl-table-box">
            <table className="data gl-table">
              <thead>
                <tr>
                  <th>Reading</th>
                  <th>θ (°C)</th>
                  <th>T (K)</th>
                  <th>V (cm³)</th>
                  <th>p (kPa)</th>
                  {!q && <th>{constantHead}</th>}
                </tr>
              </thead>
              <tbody>
                {readings.map((r, i) => (
                  <tr key={i}>
                    <td>{i + 1}</td>
                    <td>{formatNumber(r.theta, 0)}</td>
                    <td>{formatNumber(r.theta + KELVIN, 0)}</td>
                    <td>{formatFixed(r.V, 1)}</td>
                    <td>{formatFixed(r.p, 1)}</td>
                    {!q && <td>{formatNumber(constantOf(law, { p: r.p, V: r.V, T: r.theta + KELVIN }), cn.decimals)}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          ) : (
            <p className="muted">No readings yet. Set the {law === "boyle" ? "volume" : "bath's temperature"}, then press Record a reading. Take five or six, spread across the range.</p>
          )}
        </div>

        <div className="panel sim-notes">
          {q ? (
            <p className="muted sim-hidden">Question mode: the law, the constant, the line of best fit and the working are hidden. Switch it off to show them.</p>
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
              <details className="gl-working">
                <summary>The working</summary>
                <Memo steps={steps} />
              </details>
            </>
          )}
          <h3>Ask the class</h3>
          <ul className="gl-ask">
            {ASK[law].map(([qn, a]) => (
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
