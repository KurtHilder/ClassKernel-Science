import { PointerEvent as ReactPointerEvent, ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAppPick } from "../../store/appStore";
import { savePluginFile } from "../host";
import { canvasToPng, mm } from "../png";
import { formatNumber } from "../numbers";
import { enterFullscreen, restoreWindow } from "../../lib/teachingWindow";
import Icon from "../../components/Icon";
import Segmented from "../../components/Segmented";
import { printCanvas, sizeCanvas } from "../shared/canvas";
import { usePhone } from "../shared/usePhone";
import { Memo, NumberField, Sub } from "../shared/SimControls";
import TeacherMode, { TeacherReadout, TeacherSlider } from "../shared/TeacherMode";
import { useTouchDrag } from "../shared/useTouchDrag";
import { NARROW_BELOW, NARROW_GRAPHS, PHONE_GRAPHS, SCENE_H, SCENE_W, WIDE_GRAPHS, drawBoard, drawGraphs, hit, symbolOf, toSquares, unitOf } from "./drawing";
import {
  BOARD_H,
  BOARD_W,
  CHARGE_UNITS,
  ChargeUnit,
  FieldLine,
  GridSetup,
  MAX_HEIGHT_R,
  PLANETS,
  PRESETS,
  PlanetId,
  PlanetSetup,
  PresetId,
  Setup,
  Tab,
  bodyName,
  contributions,
  fieldLines,
  gFor,
  heightFor,
  isZero,
  planetById,
  sceneOf,
  sum,
} from "./fields";
import { ans, constantsNote, direction, fieldsMemo, gText, the } from "./memo";
import { MAX_BODIES, useFields } from "./fieldsStore";
import "../shared/sim-controls.css";
import "./fields.css";

const PRINT_MM_PER_UNIT = 0.2;

/** "Q_1" → "Q₁", for labels that can't hold a subscript (an input's name). */
const SUBSCRIPT_DIGITS = "₀₁₂₃₄₅₆₇₈₉";
const plain = (name: string) => name.replace(/_(\d)/g, (_, d: string) => SUBSCRIPT_DIGITS[Number(d)]);

/** The field lines for a set-up: a planet's own, not its object's. */
function linesFor(setup: Setup): FieldLine[] {
  const scene = sceneOf(setup);
  if (setup.kind === "planet") return fieldLines("gravity", scene.bodies, { only: [0], most: 16 });
  return fieldLines(scene.tab, scene.bodies, { most: 12 });
}

/** What the board shows, in a sentence. */
function summary(setup: Setup): string {
  if (setup.kind === "planet") {
    const p = planetById(setup.planet);
    const g = gFor(p, setup.height);
    const where = setup.height === 0 ? `On the surface of ${the(p.name)}` : `${formatNumber(setup.height / 1000, 0)} km above ${the(p.name)}`;
    return `${where}, g = ${gText(p, setup.height)} m·s⁻²: the ${formatNumber(setup.mass, 3)} kg object weighs ${ans(setup.mass * g)} N.`;
  }
  const scene = sceneOf(setup);
  const cs = contributions(scene);
  if (!cs.length) return "Put another charge or mass on the board.";
  const net = sum(cs);
  const unit = unitOf(scene);
  if (scene.target === "P") {
    const kind = scene.tab === "electric" ? "electric" : "gravitational";
    if (isZero(net, cs)) return `P is a neutral point: the ${kind} fields cancel there.`;
    return `The net ${kind} field at P: ${ans(Math.hypot(net.x, net.y))} ${unit}, ${direction(net)}.`;
  }
  const on = the(bodyName(scene, scene.target));
  if (isZero(net, cs)) return `The forces on ${on} cancel: no net force.`;
  return `The net force on ${on}: ${ans(Math.hypot(net.x, net.y))} ${unit}, ${direction(net)}.`;
}

/**
 * Electric and gravitational fields: charges or masses on a board, their field
 * lines, the net field at P or the net force on one of them by vector
 * addition, the inverse-square graphs, and g and weight on the planets.
 */
export default function Fields() {
  const { showToast } = useAppPick("showToast");
  const s = useFields();
  const { tab, options: o, graphSource } = s;
  const setup = s.setups[tab];
  const q = o.question;
  const [classView, setClassView] = useState(false);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [grabbing, setGrabbing] = useState(false);
  const [hover, setHover] = useState(false);
  const boardRef = useRef<HTMLCanvasElement | null>(null);
  const graphRef = useRef<HTMLCanvasElement | null>(null);
  const mainRef = useRef<HTMLDivElement | null>(null);
  const classViewRef = useRef(classView);
  classViewRef.current = classView;
  const drag = useRef<{ what: "P" | number; dx: number; dy: number } | null>(null);

  const lines = useMemo(() => linesFor(setup), [setup]);
  const linesRef = useRef(lines);
  linesRef.current = lines;

  const phone = usePhone();
  const draw = useCallback(() => {
    const st = useFields.getState();
    const setupNow = st.setups[st.tab];
    const fit = classViewRef.current;
    const board = boardRef.current && sizeCanvas(boardRef.current, SCENE_W, SCENE_H, fit);
    const chargeUnit = setupNow.kind === "grid" ? setupNow.chargeUnit : "μC";
    // Drawn small (a phone): bigger writing and marks, so they can be read.
    const big = (boardRef.current?.getBoundingClientRect().width ?? 1000) < 440;
    if (board) drawBoard(board, setupNow, linesRef.current, { screen: true, ...st.options, chargeUnit, big });
    // On a narrow board (a phone), the two graphs go one above the other, big enough to read;
    // shown to the class, whichever way round draws them bigger in the room they have.
    const width = graphRef.current?.closest(".sim-board")?.getBoundingClientRect().width ?? 1000;
    let layout = width < NARROW_BELOW ? NARROW_GRAPHS : WIDE_GRAPHS;
    const box = graphRef.current?.parentElement?.getBoundingClientRect();
    if (phone) layout = PHONE_GRAPHS;
    else if (fit && box && box.height > 2) {
      const scale = (l: typeof WIDE_GRAPHS) => Math.min(box.width / l.w, box.height / l.h);
      layout = scale(NARROW_GRAPHS) > scale(WIDE_GRAPHS) ? NARROW_GRAPHS : WIDE_GRAPHS;
    }
    const graph = graphRef.current && sizeCanvas(graphRef.current, layout.w, layout.h, fit);
    if (graph) drawGraphs(graph, setupNow, { screen: true, values: st.options.values, question: st.options.question }, st.graphSource, layout);
  }, [phone]);

  useEffect(() => {
    const frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [draw, setup, o, graphSource, classView, lines]);

  useEffect(() => {
    let frame = 0;
    const later = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(draw);
    };
    const ro = new ResizeObserver(later);
    if (mainRef.current) ro.observe(mainRef.current);
    window.addEventListener("resize", later);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", later);
      cancelAnimationFrame(frame);
    };
  }, [draw]);

  // ---------- dragging on the board ----------

  const pointer = (ev: ReactPointerEvent<HTMLCanvasElement>) => {
    const rect = ev.currentTarget.getBoundingClientRect();
    return toSquares(((ev.clientX - rect.left) / rect.width) * SCENE_W, ((ev.clientY - rect.top) / rect.height) * SCENE_H);
  };
  const onDown = (ev: ReactPointerEvent<HTMLCanvasElement>) => {
    const at = pointer(ev);
    const now = useFields.getState().setups[useFields.getState().tab];
    const what = hit(now, at);
    if (what === null) return;
    const from = what === "P" ? sceneOf(now).p : sceneOf(now).bodies[what];
    ev.currentTarget.setPointerCapture(ev.pointerId);
    drag.current = { what, dx: from.x - at.x, dy: from.y - at.y };
    setGrabbing(true);
  };
  const onMove = (ev: ReactPointerEvent<HTMLCanvasElement>) => {
    const at = pointer(ev);
    const st = useFields.getState();
    const now = st.setups[st.tab];
    const d = drag.current;
    if (!d) {
      setHover(hit(now, at) !== null);
      return;
    }
    const to = { x: at.x + d.dx, y: at.y + d.dy };
    if (now.kind === "planet") {
      const height = heightFor(now, to.y);
      if (height !== now.height) st.update({ height });
    } else st.move(d.what, to);
  };
  const onUp = () => {
    drag.current = null;
    setGrabbing(false);
  };
  useTouchDrag(boardRef, () => drag.current !== null, onUp, classView);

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
      if (what === "picture") drawBoard(ctx, setup, lines, { screen: false, ...o, chargeUnit: setup.kind === "grid" ? setup.chargeUnit : "μC" });
      else drawGraphs(ctx, setup, { screen: false, values: o.values, question: q }, graphSource);
      const bytes = await canvasToPng(canvas);
      const name = what === "picture" ? `fields_${tab === "electric" ? "electric" : "gravitational"}.png` : "fields_graphs.png";
      const outcome = await savePluginFile({ name, extension: "png", label: "PNG image", bytes });
      setStatus(outcome.message);
      if (outcome.ok) showToast(`Saved ${name}`);
    } catch (e) {
      console.error("Fields picture save failed", e);
      setStatus(`Could not save the picture: ${e}`);
    } finally {
      setBusy(false);
    }
  };

  // ---------- what to show ----------

  const scene = sceneOf(setup);
  const cs = setup.kind === "grid" ? contributions(scene) : [];
  const net = sum(cs);
  const sym = symbolOf(scene);
  const unit = unitOf(scene);
  const presets = PRESETS.filter((p) => p.tab === tab);
  const memo = useMemo(() => fieldsMemo(setup), [setup]);
  const hidden = (v: string) => (q ? "?" : v);

  const tabs = (
    <div className="sim-seg">
      <Segmented<Tab>
        label="Electric or gravitational fields"
        options={[
          { value: "electric", label: "Electric" },
          { value: "gravity", label: "Gravitational" },
        ]}
        value={tab}
        onChange={(v) => s.setTab(v)}
      />
    </div>
  );
  const questionButton = (
    <button onClick={() => s.setOptions({ question: !q })}>
      <Icon name={q ? "visibility" : "quiz"} size={20} /> {q ? "Show the answers" : "Question mode"}
    </button>
  );
  const presetMenu = (className: string) => (
    <select className={className} aria-label="The set-up" value={setup.preset} onChange={(e) => s.choosePreset(e.target.value as PresetId)}>
      {presets.map((p) => (
        <option key={p.id} value={p.id}>
          {p.name}
        </option>
      ))}
    </select>
  );

  let readouts;
  if (setup.kind === "planet") {
    const p = planetById(setup.planet);
    const g = gFor(p, setup.height);
    readouts = (
      <div className="sim-readouts">
        <div className="sim-readout">
          <span className="sim-readout-label">g where the object is</span>
          <span className="sim-readout-value">{hidden(`${gText(p, setup.height)} m·s⁻²`)}</span>
        </div>
        <div className="sim-readout">
          <span className="sim-readout-label">Its weight</span>
          <span className="sim-readout-value">{hidden(`${ans(setup.mass * g)} N`)}</span>
        </div>
        <div className="sim-readout">
          <span className="sim-readout-label">Its mass</span>
          <span className="sim-readout-value">{formatNumber(setup.mass, 3)} kg</span>
        </div>
        <div className="sim-readout">
          <span className="sim-readout-label">r = R + h</span>
          <span className="sim-readout-value">{setup.height === 0 ? "R" : `${ans((p.radius + setup.height) / p.radius)}R`}</span>
        </div>
      </div>
    );
  } else {
    const what = scene.target === "P" ? `${sym}_{net} at P` : `${sym}_{net} on ${the(bodyName(scene, scene.target))}`;
    const zero = cs.length > 0 && isZero(net, cs);
    const small = (v: number) => (Math.abs(v) <= 1e-9 * Math.max(...cs.map((c) => c.magnitude)) ? 0 : v);
    readouts = (
      <div className="sim-readouts">
        <div className="sim-readout">
          <span className="sim-readout-label">
            <Sub text={what} />
          </span>
          <span className="sim-readout-value">{cs.length ? hidden(`${zero ? "0" : ans(Math.hypot(net.x, net.y))} ${unit}`) : "—"}</span>
        </div>
        <div className="sim-readout fi-direction">
          <span className="sim-readout-label">Direction</span>
          <span className="sim-readout-value">{cs.length && !zero ? hidden(direction(net)) : "—"}</span>
        </div>
        <div className="sim-readout">
          <span className="sim-readout-label">
            <Sub text={`${sym}_x (right +)`} />
          </span>
          <span className="sim-readout-value">{cs.length ? hidden(`${ans(small(net.x))} ${unit}`) : "—"}</span>
        </div>
        <div className="sim-readout">
          <span className="sim-readout-label">
            <Sub text={`${sym}_y (up +)`} />
          </span>
          <span className="sim-readout-value">{cs.length ? hidden(`${ans(small(net.y))} ${unit}`) : "—"}</span>
        </div>
      </div>
    );
  }

  /** Microcoulombs or nanocoulombs: the same numbers in the new unit, so 2 μC becomes 2 nC. */
  const unitPicker = (g: GridSetup) => (
    <Segmented<ChargeUnit>
      small
      label="Charges in"
      options={[
        { value: "μC", label: "μC" },
        { value: "nC", label: "nC" },
      ]}
      value={g.chargeUnit}
      onChange={(v) => {
        const k = CHARGE_UNITS[v] / CHARGE_UNITS[g.chargeUnit];
        s.update({ chargeUnit: v, bodies: g.bodies.map((b) => ({ ...b, amount: b.amount * k })) });
      }}
    />
  );
  const gridControls = (g: GridSetup) => {
    const electric = g.tab === "electric";
    const big = g.massUnit !== 1;
    return (
      <>
        <div className="sim-field-label fi-heading">Work out</div>
        <select
          className="sim-select"
          aria-label="Work out"
          value={String(g.target)}
          onChange={(e) => s.setTarget(e.target.value === "P" ? "P" : Number(e.target.value))}
        >
          <option value="P">{electric ? "The electric field at P" : "The gravitational field at P"}</option>
          {g.bodies.length > 1 &&
            g.bodies.map((_, i) => (
              <option key={i} value={i}>
                The force on {plain(the(bodyName(scene, i)))}
              </option>
            ))}
        </select>
        {electric && (
          <div className="row sim-row">
            <span className="sim-field-label">Charges in</span>
            {unitPicker(g)}
          </div>
        )}
        {g.bodies.map((b, i) => {
          const name = plain(bodyName(scene, i));
          return (
            <div className="fi-body" key={i}>
              {electric ? (
                <NumberField
                  label={name}
                  unit={g.chargeUnit}
                  value={b.amount / CHARGE_UNITS[g.chargeUnit]}
                  min={-100}
                  max={100}
                  step={0.5}
                  decimals={3}
                  allowNegative
                  onChange={(v) => s.setAmount(i, v * CHARGE_UNITS[g.chargeUnit])}
                />
              ) : (
                <NumberField
                  label={b.name ? `m (${b.name})` : name}
                  unit={big ? "× 10²⁴ kg" : "kg"}
                  value={b.amount / g.massUnit}
                  min={big ? 0.001 : 0.01}
                  max={big ? 2000 : 1000}
                  step={big ? 0.01 : 0.5}
                  decimals={big ? 4 : 3}
                  onChange={(v) => v > 0 && s.setAmount(i, v * g.massUnit)}
                />
              )}
              <button className="small fi-remove" disabled={g.bodies.length <= 1} aria-label={`Remove ${name}`} title={`Remove ${name}`} onClick={() => s.removeBody(i)}>
                <Icon name="delete" size={18} />
              </button>
            </div>
          );
        })}
        <div className="row sim-row">
          <button className="small" disabled={g.bodies.length >= MAX_BODIES} onClick={s.addBody}>
            <Icon name="add" size={18} /> {electric ? "Add a charge" : "Add a mass"}
          </button>
        </div>
        {g.square < 1 ? (
          <NumberField label="1 square" unit="cm" value={g.square * 100} min={1} max={100} step={1} decimals={2} onChange={(v) => s.update({ square: v / 100 })} />
        ) : (
          <NumberField label="1 square" unit="× 10⁷ m" value={g.square / 1e7} min={0.1} max={10} step={0.1} decimals={3} onChange={(v) => s.update({ square: v * 1e7 })} />
        )}
        <p className="muted sim-note">
          Drag the {electric ? "charges" : "masses"}
          {g.target === "P" ? " and P" : ""} on the board: they snap to half squares. A negative value is a negative charge.
        </p>
        <details className="fi-positions">
          <summary>Positions, in squares from the top left</summary>
          {g.bodies.map((b, i) => (
            <div className="fi-xy" key={i}>
              <span className="sim-field-label">
                <Sub text={bodyName(scene, i)} />
              </span>
              <NumberField label={`${plain(bodyName(scene, i))} across`} unit="squares" value={b.x} min={0.5} max={BOARD_W - 0.5} step={0.5} decimals={1} onChange={(v) => s.move(i, { x: v, y: b.y })} />
              <NumberField label={`${plain(bodyName(scene, i))} down`} unit="squares" value={b.y} min={0.5} max={BOARD_H - 0.5} step={0.5} decimals={1} onChange={(v) => s.move(i, { x: b.x, y: v })} />
            </div>
          ))}
          {g.target === "P" && (
            <div className="fi-xy">
              <span className="sim-field-label">P</span>
              <NumberField label="P across" unit="squares" value={g.p.x} min={0.5} max={BOARD_W - 0.5} step={0.5} decimals={1} onChange={(v) => s.move("P", { x: v, y: g.p.y })} />
              <NumberField label="P down" unit="squares" value={g.p.y} min={0.5} max={BOARD_H - 0.5} step={0.5} decimals={1} onChange={(v) => s.move("P", { x: g.p.x, y: v })} />
            </div>
          )}
        </details>
      </>
    );
  };

  const planetControls = (ps: PlanetSetup) => {
    const p = planetById(ps.planet);
    const stepKm = p.radius / 8 / 1000;
    return (
      <>
        <div className="sim-field-label fi-heading">The planet</div>
        <select className="sim-select" aria-label="The planet" value={ps.planet} onChange={(e) => s.update({ planet: e.target.value as PlanetId, height: 0 })}>
          {PLANETS.map((x) => (
            <option key={x.id} value={x.id}>
              {x.name.replace(/^the /, "The ")}
            </option>
          ))}
        </select>
        <NumberField label="The object's mass" unit="kg" value={ps.mass} min={0.1} max={1000} step={1} decimals={2} onChange={(v) => s.update({ mass: v })} />
        <NumberField
          label="Height above the surface"
          unit="km"
          value={ps.height / 1000}
          min={0}
          max={(MAX_HEIGHT_R * p.radius) / 1000}
          step={stepKm}
          decimals={0}
          slider
          onChange={(v) => s.update({ height: Math.max(0, Math.min(MAX_HEIGHT_R * p.radius, v * 1000)) })}
        />
        <p className="muted sim-note">Drag the object up or down on the board, in steps of R/2, up to 3R above the surface (4R from the centre).</p>
      </>
    );
  };

  const graphChoice =
    setup.kind === "grid" && cs.length > 1 ? (
      <>
        <div className="sim-field-label fi-heading">The graphs are for</div>
        <select className="sim-select" aria-label="The graphs are for" value={String(graphSource ?? cs[0].source)} onChange={(e) => s.setGraphSource(Number(e.target.value))}>
          {cs.map((c, i) => (
            <option key={c.source} value={c.source}>
              {plain(`${sym}_${i + 1}`)}: {scene.target === "P" ? `from ${plain(the(bodyName(scene, c.source)))}` : `${plain(the(bodyName(scene, c.source)))} on ${plain(the(bodyName(scene, scene.target as number)))}`}
            </option>
          ))}
        </select>
      </>
    ) : null;

  const electricPoints = (
    <>
      <dt>Electric field</dt>
      <dd>A region of space in which an electric charge experiences a force.</dd>
      <dt>Electric field strength</dt>
      <dd>
        <Sub text="E at a point is the force per unit positive charge placed at that point: E = F/q, in N·C⁻¹. Its direction is the direction of the force on a positive charge there. For a point charge, E = kQ/r²." />
      </dd>
      <dt>Coulomb's law</dt>
      <dd>
        <Sub text="The magnitude of the electrostatic force between two point charges is directly proportional to the product of the charges and inversely proportional to the square of the distance between them: F = kQ_1Q_2/r². Like charges repel; unlike charges attract." />
      </dd>
      <dt>Field lines</dt>
      <dd>
        They point from positive to negative, the way a positive charge would be pushed. They never cross, and they are closest together where the field is strongest. Between
        two like charges there is a neutral point, where the fields cancel.
      </dd>
    </>
  );
  const gravityPoints = (
    <>
      <dt>Newton's law of universal gravitation</dt>
      <dd>
        <Sub text="Every particle with mass in the universe attracts every other particle with a force that is directly proportional to the product of their masses and inversely proportional to the square of the distance between their centres: F = Gm_1m_2/r²." />
      </dd>
      <dt>Gravitational field</dt>
      <dd>
        A region of space in which a mass experiences a force. g at a point is the force per unit mass there: g = F/m, in N·kg⁻¹, the same as m·s⁻². For a planet, g = GM/r².
      </dd>
      <dt>r, from the centre</dt>
      <dd>On a planet's surface r = R; at a height h above it, r = R + h. Twice as far from the centre (h = R), g is a quarter.</dd>
      <dt>Weight and mass</dt>
      <dd>Weight is the gravitational force on an object, w = mg, in newtons: it changes from place to place. Mass, in kilograms, is the amount of matter in it, and doesn't change.</dd>
      <dt>Field lines</dt>
      <dd>They point inwards, towards the mass: gravity only attracts.</dd>
    </>
  );

  const displayChecks = (
    <>
      <label className="sim-check">
        <input type="checkbox" checked={o.lines} onChange={(e) => s.setOptions({ lines: e.target.checked })} />
        Field lines
      </label>
      <label className="sim-check">
        <input type="checkbox" checked={o.vectors} onChange={(e) => s.setOptions({ vectors: e.target.checked })} />
        {setup.kind === "planet" ? "The weight" : "The vectors"}
      </label>
      <label className="sim-check">
        <input type="checkbox" checked={o.distances} onChange={(e) => s.setOptions({ distances: e.target.checked })} />
        {setup.kind === "planet" ? "The height" : "The distances"}
      </label>
    </>
  );
  const boardCanvas = (
    <canvas
      ref={boardRef}
      className={`sim-canvas sim-picture ${grabbing ? "fi-grabbing" : hover ? "fi-grab" : ""}`}
      role="img"
      aria-label={setup.kind === "planet" ? "An object on or above a planet, with its weight" : `${tab === "electric" ? "Charges" : "Masses"} on a grid, with the field lines and vectors`}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onUp}
      onPointerLeave={() => !drag.current && setHover(false)}
    />
  );
  const graphCanvas = (
    <canvas
      ref={graphRef}
      className="sim-canvas"
      role="img"
      aria-label={setup.kind === "planet" ? "g against r, and g on the surface of each planet" : "The force or field against r, and against 1/r²"}
    />
  );

  if (classView) {
    // A value in scientific notation keeps its × 10ⁿ on one line (the readouts go to one column for it).
    const big = (v: string, u: string): ReactNode => (
      <span className={v.includes("×") ? "fi-sci" : undefined}>
        {v} <small>{u}</small>
      </span>
    );
    let readoutList: TeacherReadout[];
    let controls: ReactNode;
    if (setup.kind === "planet") {
      const pl = planetById(setup.planet);
      const g = gFor(pl, setup.height);
      readoutList = [
        { id: "g", label: "g where the object is", value: q ? "?" : big(gText(pl, setup.height), "m·s⁻²") },
        { id: "w", label: "Its weight", value: q ? "?" : big(ans(setup.mass * g), "N") },
        { id: "m", label: "Its mass", value: big(formatNumber(setup.mass, 3), "kg") },
        { id: "r", label: "r = R + h", value: setup.height === 0 ? "R" : `${ans((pl.radius + setup.height) / pl.radius)}R` },
      ];
      const stepKm = pl.radius / 8 / 1000;
      controls = (
        <>
          <div className="fi-tm-label">The planet</div>
          <select className="sim-select" aria-label="The planet" value={setup.planet} onChange={(e) => s.update({ planet: e.target.value as PlanetId, height: 0 })}>
            {PLANETS.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name.replace(/^the /, "The ")}
              </option>
            ))}
          </select>
          <TeacherSlider label="The object's mass" unit="kg" value={setup.mass} min={1} max={Math.max(200, setup.mass)} step={1} affects={["w", "m"]} onChange={(v) => s.update({ mass: v })} />
          <TeacherSlider
            label="Height above the surface"
            unit="km"
            value={Math.round(setup.height / 1000)}
            min={0}
            max={Math.round((MAX_HEIGHT_R * pl.radius) / 1000)}
            step={stepKm}
            affects={["g", "w", "r"]}
            onChange={(v) => s.update({ height: Math.max(0, Math.min(MAX_HEIGHT_R * pl.radius, v * 1000)) })}
          />
        </>
      );
    } else {
      const grid = setup;
      const electric = grid.tab === "electric";
      const what = scene.target === "P" ? `${sym}_{net} at P` : `${sym}_{net} on ${the(bodyName(scene, scene.target))}`;
      const zero = cs.length > 0 && isZero(net, cs);
      const small = (v: number) => (Math.abs(v) <= 1e-9 * Math.max(...cs.map((c) => c.magnitude)) ? 0 : v);
      const show = (v: string) => (!cs.length ? "—" : q ? "?" : big(v, unit));
      readoutList = [
        { id: "net", label: <Sub text={what} />, value: show(zero ? "0" : ans(Math.hypot(net.x, net.y))) },
        { id: "x", label: <Sub text={`${sym}_x (right +)`} />, value: show(ans(small(net.x))) },
        { id: "y", label: <Sub text={`${sym}_y (up +)`} />, value: show(ans(small(net.y))) },
      ];
      controls = (
        <>
          <div className="fi-tm-label">Work out</div>
          <select className="sim-select" aria-label="Work out" value={String(grid.target)} onChange={(e) => s.setTarget(e.target.value === "P" ? "P" : Number(e.target.value))}>
            <option value="P">{electric ? "The electric field at P" : "The gravitational field at P"}</option>
            {grid.bodies.length > 1 &&
              grid.bodies.map((_, i) => (
                <option key={i} value={i}>
                  The force on {plain(the(bodyName(scene, i)))}
                </option>
              ))}
          </select>
          {electric && (
            <>
              <div className="fi-tm-label">Charges in</div>
              {unitPicker(grid)}
            </>
          )}
          {electric &&
            grid.bodies.map((b, i) => {
              const v = b.amount / CHARGE_UNITS[grid.chargeUnit];
              const reach = Math.max(10, Math.ceil(Math.abs(v)));
              return (
                <TeacherSlider
                  key={i}
                  label={plain(bodyName(scene, i))}
                  unit={grid.chargeUnit}
                  value={v}
                  min={-reach}
                  max={reach}
                  step={0.5}
                  decimals={1}
                  affects={["net", "x", "y"]}
                  onChange={(nv) => s.setAmount(i, nv * CHARGE_UNITS[grid.chargeUnit])}
                />
              );
            })}
          {!electric &&
            grid.bodies.map((b, i) => (
              <NumberField
                key={i}
                label={b.name ? `m (${b.name})` : plain(bodyName(scene, i))}
                unit={grid.massUnit !== 1 ? "× 10²⁴ kg" : "kg"}
                value={b.amount / grid.massUnit}
                min={grid.massUnit !== 1 ? 0.001 : 0.01}
                max={grid.massUnit !== 1 ? 2000 : 1000}
                step={grid.massUnit !== 1 ? 0.01 : 0.5}
                decimals={grid.massUnit !== 1 ? 4 : 3}
                onChange={(v) => v > 0 && s.setAmount(i, v * grid.massUnit)}
              />
            ))}
          <div className="row sim-row">
            <button className="small" disabled={grid.bodies.length >= MAX_BODIES} onClick={s.addBody}>
              <Icon name="add" size={18} /> {electric ? "Add a charge" : "Add a mass"}
            </button>
          </div>
        </>
      );
    }
    return (
      <TeacherMode
        tool="fields"
        title="Fields"
        picture={
          <div className="fi-tm">
            <div className="fi-tm-row">
              <div className="fi-tm-box fi-tm-board">{boardCanvas}</div>
              <div className="fi-tm-box fi-tm-graphs">{graphCanvas}</div>
            </div>
          </div>
        }
        readouts={readoutList}
        now={q ? null : <Sub text={summary(setup)} />}
        onClose={closeClassView}
        bar={
          <>
            <button onClick={s.startAgain} title="Back to this set-up as it started">
              <Icon name="restart_alt" size={20} /> Start again
            </button>
            {questionButton}
          </>
        }
        controls={
          <>
            {tabs}
            <div className="fi-tm-label">The set-up</div>
            {presetMenu("sim-select")}
            {controls}
            {displayChecks}
            {graphChoice}
          </>
        }
      />
    );
  }

  return (
    <div className="sim-tool fields">
      <div className="sim-controls">
        <div className="panel">
          {tabs}
          <div className="row sim-row">
            {questionButton}
            <button onClick={openClassView} title="Teacher mode: the board and its graphs big, with the readouts and controls beside them">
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
          <h3>The set-up</h3>
          {presetMenu("sim-select")}
          <div className="row sim-row">
            <button className="small" onClick={s.startAgain} title="Back to this set-up as it started">
              <Icon name="restart_alt" size={18} /> Start again
            </button>
          </div>
          {setup.kind === "grid" ? gridControls(setup) : planetControls(setup)}
        </div>

        <div className="panel">
          <h3>Display</h3>
          {displayChecks}
          <label className="sim-check">
            <input type="checkbox" checked={o.values} onChange={(e) => s.setOptions({ values: e.target.checked })} />
            Numbers on the graphs' axes
          </label>
          {graphChoice}
        </div>
      </div>

      <div className="sim-main" tabIndex={0} role="region" aria-label="Pictures and results" ref={mainRef}>
        <div className="sim-board">
          <div className="sim-canvas-box">{boardCanvas}</div>
          {readouts}
          <div className="sim-canvas-box">{graphCanvas}</div>
        </div>

        <div className="panel sim-notes">
          {q ? (
            <p className="muted sim-hidden">Question mode: the vectors, field lines, answers and memo are hidden. Switch it off to show them.</p>
          ) : (
            <>
              <h3>What it shows</h3>
              <p className="sim-now">
                <Sub text={summary(setup)} />
              </p>
              <h3>The memo</h3>
              <Memo steps={memo} />
              <p className="muted sim-note">{constantsNote(tab)}</p>
            </>
          )}
          <h3>Exam points</h3>
          <dl className="sim-steps">
            {tab === "electric" ? electricPoints : gravityPoints}
            <dt>Adding vectors</dt>
            <dd>
              On a line: choose a positive direction and add with signs. At right angles: Pythagoras for the size and tan θ for the angle, then give the direction in words.
              At any other angle, resolve each into components first.
            </dd>
            <dt>The inverse-square law</dt>
            <dd>Twice the distance: a quarter of the force. Three times: a ninth. Half the distance: four times the force.</dd>
            <dt>Newton's third law</dt>
            <dd>
              <Sub
                text={
                  tab === "electric"
                    ? "Q_1 and Q_2 exert equal and opposite forces on each other, however different the charges."
                    : "m_1 and m_2 pull on each other with equal and opposite forces, however different the masses: the Moon pulls the Earth exactly as hard as the Earth pulls the Moon."
                }
              />
            </dd>
          </dl>
          <p className="muted sim-note">
            The field lines are traced from the field itself, so they bend as things move; the number from each {tab === "electric" ? "charge" : "mass"} is in proportion to
            its size (at least two). The vectors on the board are drawn to one scale, so they add tail to head.
            {tab === "gravity" &&
              " The planets' masses and radii: the usual values for the Earth (they aren't on the IEB data sheet), the rest from NASA's planetary fact sheet. For the giant planets, R is to the cloud tops, and each planet's spin is ignored."}
          </p>
        </div>
      </div>
    </div>
  );
}
