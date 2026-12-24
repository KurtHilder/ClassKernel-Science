// Energy on a Track: a cart let go on a track you shape. G10: with no
// friction, Ep turns into Ek and back, and Em = Ep + Ek stays the same. G12:
// friction does negative work, and W_nc = ΔEk + ΔEp. Energy bars, energy
// against position and against time; the working from the release to now.

import { Fragment, PointerEvent, ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { useAppPick } from "../../store/appStore";
import { savePluginFile } from "../host";
import { canvasToPng, mm } from "../png";
import { formatFixed, formatNumber } from "../numbers";
import { enterFullscreen, restoreWindow } from "../../lib/teachingWindow";
import Icon from "../../components/Icon";
import Segmented from "../../components/Segmented";
import { isNarrow, printCanvas, sizeCanvas } from "../shared/canvas";
import { Memo, NumberField, Sub } from "../shared/SimControls";
import { useRedraw } from "../shared/useRedraw";
import { usePhone } from "../shared/usePhone";
import TeacherMode, { TeacherReadout, TeacherSlider } from "../shared/TeacherMode";
import { useTouchDrag } from "../shared/useTouchDrag";
import { Grade, LENGTH, LIMITS, PRESETS, PresetId, Run, Track, energiesOf, frictionNow, frictionOf, makeTrack, memo, signed, startRun, step } from "./trackModel";
import { APP_H, APP_W, GRAPH_H, GRAPH_W, Look, SMALL_APP_H, SMALL_APP_W, SMALL_H, SMALL_W, drawGraph, drawScene, fingerReach, fromScene, grabAt, graphName, handleAt } from "./drawing";
import { GraphKind, useTrack } from "./trackStore";
import "../shared/sim-controls.css";
import "./energy-track.css";

const PRINT_MM_PER_UNIT = 0.15;

const POINTS: Record<Grade, Array<[string, string]>> = {
  g10: [
    ["Potential energy", "E_p = mgh: the energy an object has because of its position, with h measured from a chosen zero (here the ground)."],
    ["Kinetic energy", "E_k = ½mv²: the energy an object has because it is moving."],
    ["Mechanical energy", "E_m = E_p + E_k."],
    ["Conservation", "With no friction (no air resistance), the total mechanical energy of an object stays the same: (E_p + E_k) at the top = (E_p + E_k) at the bottom."],
    ["Mass", "Doubling the mass doubles E_p and E_k alike, so the speed at each height doesn't depend on the mass."],
  ],
  g12: [
    ["Work–energy theorem", "The net work done on an object equals the change in its kinetic energy: W_{net} = ΔE_k."],
    ["Non-conservative forces", "Friction and air resistance are non-conservative: the work they do changes the mechanical energy. Gravity is conservative."],
    ["W_{nc} = ΔE_k + ΔE_p", "The work done by non-conservative forces equals the change in mechanical energy. Friction's work is negative: mechanical energy becomes heat and sound."],
    ["Friction's work", "W_f = −f·Δs, where Δs is the distance along the track. Here f = μmg·cos θ, so friction takes μmg for every metre moved sideways."],
  ],
};

const ASK: Record<Grade, Array<[string, string]>> = {
  g10: [
    ["Where is the cart fastest, and why?", "At the lowest point: there E_p is least, so E_k = E_m − E_p is greatest."],
    ["Can the cart get over a hill higher than where it was let go?", "No: at the top it would need more E_p than the E_m it has, even with E_k = 0."],
    ["Would a heavier cart be faster at the bottom?", "No: E_p = mgh and E_k = ½mv² both grow with m, so mgh = ½mv² gives v = √(2gh), the same for any mass."],
  ],
  g12: [
    ["Why doesn't the cart reach its starting height on the other side?", "Friction does negative work, so some mechanical energy becomes heat: less E_p is left at the turning point."],
    ["What happens to the energy friction takes?", "It isn't lost: it becomes internal (thermal) energy of the track and cart, and sound. Total energy is conserved; mechanical energy isn't."],
    ["Where does the cart finally stop?", "Where the slope is gentle enough for friction to hold it: usually in or near a dip."],
  ],
};

export default function EnergyTrack() {
  const { showToast } = useAppPick("showToast");
  const st = useTrack();
  const { params: p, options: o } = st;
  const q = o.question;
  const g12 = p.grade === "g12";

  const [classView, setClassView] = useState(false);
  const [running, setRunning] = useState(false);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [, setFrame] = useState(0);
  const sceneRef = useRef<HTMLCanvasElement | null>(null);
  const graphRef = useRef<HTMLCanvasElement | null>(null);
  const redraw = useRedraw(sceneRef, graphRef);
  const classViewRef = useRef(classView);
  classViewRef.current = classView;
  const runningRef = useRef(running);
  runningRef.current = running;
  const phone = usePhone();
  const phoneRef = useRef(phone);
  phoneRef.current = phone;

  // The track is rebuilt when its points change; the run starts again whenever the set-up does.
  const trackCache = useRef<{ key: string; track: Track } | null>(null);
  const trackOf = (heights: number[]): Track => {
    const key = heights.join(",");
    if (trackCache.current?.key !== key) trackCache.current = { key, track: makeTrack(heights) };
    return trackCache.current.track;
  };
  const runRef = useRef<Run>(startRun(p, trackOf(p.heights)));
  const setupKey = `${p.heights.join(",")}|${p.mass}|${frictionOf(p)}|${p.release}|${p.grade}`;
  useEffect(() => {
    const s = useTrack.getState().params;
    runRef.current = startRun(s, trackOf(s.heights));
    setFrame((f) => f + 1);
  }, [setupKey]);

  /** What is being dragged; `dx` and `dh` are how far from it the finger took hold, m. */
  const drag = useRef<(({ kind: "point"; i: number } | { kind: "cart" }) & { dx: number; dh: number }) | null>(null);
  const hover = useRef<number | null>(null);

  const lookOf = (screen: boolean): Look => {
    const oo = useTrack.getState().options;
    return { screen, question: oo.question, arrows: oo.arrows, handles: screen && !runningRef.current, active: drag.current?.kind === "point" ? drag.current.i : hover.current };
  };

  const draw = () => {
    const s = useTrack.getState();
    const track = trackOf(s.params.heights);
    const fit = classViewRef.current;
    const look = lookOf(true);
    // On a phone: a narrower, taller scene, with bigger writing.
    const onPhone = phoneRef.current;
    const scene = sceneRef.current && (onPhone ? sizeCanvas(sceneRef.current, SMALL_APP_W, SMALL_APP_H, fit) : sizeCanvas(sceneRef.current, APP_W, APP_H, fit));
    if (scene) drawScene(scene, s.params, track, runRef.current, { ...look, small: onPhone });
    const small = fit || isNarrow(graphRef.current);
    const graph = graphRef.current && (small ? sizeCanvas(graphRef.current, SMALL_W, SMALL_H, fit) : sizeCanvas(graphRef.current, GRAPH_W, GRAPH_H, false));
    if (graph) drawGraph(graph, { kind: s.options.graph, p: s.params, track, run: runRef.current }, { ...look, values: s.options.values, small: onPhone }, small);
  };

  // The cart moves while running; the readouts follow a few times a second.
  useEffect(() => {
    let frame = 0;
    let last = performance.now();
    let shown = 0;
    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (runningRef.current) {
        const s = useTrack.getState();
        step(runRef.current, s.params, trackOf(s.params.heights), dt * (s.options.slow ? 0.25 : 1));
        if (now - shown > 120) {
          shown = now;
          setFrame((f) => f + 1);
        }
        if (runRef.current.stopped) {
          setRunning(false);
          setFrame((f) => f + 1);
        }
        redraw.mark();
      }
      if (redraw.due()) draw();
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, []);

  // ---------- dragging the track's points, or the cart ----------

  const scenePoint = (e: PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const small = phoneRef.current;
    const [w, h] = small ? [SMALL_APP_W, SMALL_APP_H] : [APP_W, APP_H];
    return { x: ((e.clientX - r.left) * w) / r.width, y: ((e.clientY - r.top) * h) / r.height, small, width: r.width };
  };
  const onDown = (e: PointerEvent<HTMLCanvasElement>) => {
    const pt = scenePoint(e);
    const s = useTrack.getState().params;
    const run = runRef.current;
    const cart = { x: run.x, h: trackOf(s.heights).y(run.x) };
    const grab = grabAt(s.heights, cart, pt.x, pt.y, !runningRef.current, pt.small, pt.width);
    if (!grab) return;
    // A finger may take hold well off the middle: on a phone it doesn't jump to the finger.
    const at = fromScene(pt.x, pt.y, pt.small);
    const [dx, dh] = !pt.small ? [0, 0] : grab.kind === "point" ? [0, s.heights[grab.i] - at.h] : [cart.x - at.x, 0];
    drag.current = { ...grab, dx, dh };
    if (grab.kind === "cart") setRunning(false);
    redraw.mark();
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onMove = (e: PointerEvent<HTMLCanvasElement>) => {
    const pt = scenePoint(e);
    const d = drag.current;
    const at = fromScene(pt.x, pt.y, pt.small);
    if (!d) {
      const over = runningRef.current ? null : handleAt(useTrack.getState().params.heights, pt.x, pt.y, pt.small, pt.small ? fingerReach(pt.width) : undefined);
      if (over !== hover.current) redraw.mark();
      hover.current = over;
      return;
    }
    if (d.kind === "point") st.setHeight(d.i, at.h + d.dh);
    else st.setParams({ release: Math.round(Math.max(0, Math.min(LENGTH, at.x + d.dx)) * 10) / 10 });
  };
  const onUp = () => {
    redraw.mark();
    drag.current = null;
  };
  useTouchDrag(sceneRef, () => drag.current !== null, onUp, classView);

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

  const restart = () => {
    const s = useTrack.getState().params;
    runRef.current = startRun(s, trackOf(s.heights));
    setRunning(false);
    setFrame((f) => f + 1);
  };
  const toggleRun = () => {
    if (running) {
      setRunning(false);
      return;
    }
    // Let go again from the start once it has stopped for good.
    if (runRef.current.stopped && runRef.current.t > 0) {
      const s = useTrack.getState().params;
      runRef.current = startRun(s, trackOf(s.heights));
    }
    if (!runRef.current.stopped) setRunning(true);
    else setFrame((f) => f + 1);
  };

  const save = async (what: "picture" | "graph") => {
    setBusy(true);
    setStatus("Saving…");
    try {
      const [W, H] = what === "picture" ? [APP_W, APP_H] : [GRAPH_W, GRAPH_H];
      const { canvas, ctx } = printCanvas(W, H, mm(PRINT_MM_PER_UNIT));
      const look = { ...lookOf(false), handles: false };
      const track = trackOf(p.heights);
      if (what === "picture") drawScene(ctx, p, track, runRef.current, look);
      else drawGraph(ctx, { kind: o.graph, p, track, run: runRef.current }, { ...look, values: o.values });
      const bytes = await canvasToPng(canvas);
      const name = what === "picture" ? "energy_track.png" : `energy_track_${o.graph === "bars" ? "bars" : o.graph === "position" ? "energy_position" : "energy_time"}.png`;
      const outcome = await savePluginFile({ name, extension: "png", label: "PNG image", bytes });
      setStatus(outcome.message);
      if (outcome.ok) showToast(`Saved ${name}`);
    } catch (e) {
      console.error("Energy track picture save failed", e);
      setStatus(`Could not save the picture: ${e}`);
    } finally {
      setBusy(false);
    }
  };

  // ---------- what to show ----------

  const track = trackOf(p.heights);
  const run = runRef.current;
  const e = energiesOf(run, p, track);
  const J = (x: number): ReactNode => (
    <>
      {signed(x)} <small>J</small>
    </>
  );
  const readoutList: TeacherReadout[] = [
    {
      id: "height",
      label: "Height, h",
      value: (
        <>
          {formatFixed(e.h, 2)} <small>m</small>
        </>
      ),
    },
    {
      id: "speed",
      label: "Speed, v",
      value: q ? (
        "?"
      ) : (
        <>
          {formatNumber(e.v, 2)} <small>m·s⁻¹</small>
        </>
      ),
    },
    { id: "ep", label: <Sub text="Potential energy, E_p" />, value: J(e.ep) },
    { id: "ek", label: <Sub text="Kinetic energy, E_k" />, value: q ? "?" : J(e.ek) },
    g12 ? { id: "wnc", label: <Sub text="Friction's work, W_{nc}" />, value: q ? "?" : J(e.wnc) } : { id: "em", label: <Sub text="Mechanical energy, E_m" />, value: q ? "?" : J(e.em) },
  ];

  const mu = frictionOf(p);
  const E0 = formatNumber(run.E0, 1);
  let now: string;
  if (run.stopped && run.t === 0) now = mu > 0 ? `Let go here, the slope is gentle enough for friction to hold the cart: it doesn't move. Drag it somewhere steeper.` : `Let go here, on the flat, the cart has no reason to move. Drag it up the slope.`;
  else if (!g12)
    now = `Let go from rest ${formatFixed(run.h0, 2)} m up, the cart has E_m = ${E0} J, all of it E_p. Going down, E_p becomes E_k and the cart speeds up; going up, E_k turns back into E_p. With no friction E_m stays ${E0} J, so the cart rises back to the height it started from, and no higher.`;
  else if (mu === 0) now = `With μ = 0 nothing does non-conservative work: W_{nc} = 0, so E_m stays ${E0} J, just as in G10.`;
  else
    now = frictionNow(signed(e.wnc), E0, formatNumber(e.em, 1));

  const steps = memo(run, p, track);
  const model =
    "g = 9,8 m·s⁻², and h is measured from the ground. The cart is a particle on the track: its speed comes from its energy, so with no friction the mechanical energy stays exactly the same. Friction is f = μmg·cos θ along the track, so it takes μmg for each metre moved sideways (the part of the normal force that bends the cart's path round a curve is left out). The cart bounces off the buffers at the ends without losing energy. The graphs show the first 40 s.";

  const playButton = (
    <button className="primary" onClick={toggleRun}>
      <Icon name={running ? "pause" : "play_arrow"} size={20} /> {running ? "Pause" : run.t > 0 && !run.stopped ? "Carry on" : "Let go"}
    </button>
  );
  const restartButton = (
    <button onClick={restart} disabled={run.t === 0}>
      <Icon name="restart_alt" size={20} /> Back to the start
    </button>
  );
  const questionButton = (
    <button onClick={() => st.setOptions({ question: !q })}>
      <Icon name={q ? "visibility" : "quiz"} size={20} /> {q ? "Show the answers" : "Question mode"}
    </button>
  );
  const gradePicker = (
    <Segmented<Grade>
      label="The grade"
      options={[
        { value: "g10", label: "G10: no friction" },
        { value: "g12", label: "G12: with friction" },
      ]}
      value={p.grade}
      onChange={(v) => st.setParams({ grade: v })}
    />
  );
  const presetSelect = (
    <select
      className="sim-select"
      aria-label="The track"
      value={p.preset}
      onChange={(ev) => {
        const v = ev.target.value as PresetId;
        if (v !== "custom") st.usePreset(v);
      }}
    >
      {PRESETS.map((x) => (
        <option key={x.id} value={x.id}>
          {x.name}
        </option>
      ))}
      {p.preset === "custom" && <option value="custom">Your own track</option>}
    </select>
  );
  const graphPicker = (
    <Segmented<GraphKind>
      small
      label="The graph"
      options={(["bars", "position", "time"] as GraphKind[]).map((k) => ({ value: k, label: graphName(k) }))}
      value={o.graph}
      onChange={(v) => st.setOptions({ graph: v })}
    />
  );
  const check = (label: ReactNode, checked: boolean, onChange: (v: boolean) => void) => (
    <label className="sim-check">
      <input type="checkbox" checked={checked} onChange={(ev) => onChange(ev.target.checked)} />
      {label}
    </label>
  );

  const picture = (
    <canvas
      ref={sceneRef}
      className="sim-canvas sim-picture et-scene"
      role="img"
      aria-label={`A cart on a track, ${formatFixed(e.h, 2)} m above the ground${q ? "" : `, moving at ${formatNumber(e.v, 2)} m·s⁻¹`}. Drag the track's points to reshape it, or the cart to move where it is let go.`}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onUp}
    />
  );
  const graph = <canvas ref={graphRef} className="sim-canvas" role="img" aria-label={`${graphName(o.graph)} graph`} />;

  const sliders = (teacher: boolean) => {
    const mass = { label: "Mass of the cart", unit: "kg", value: p.mass, min: LIMITS.mass[0], max: LIMITS.mass[1], step: 0.5, decimals: 1 };
    const fr = { label: "Friction, μ", unit: "", value: p.friction, min: 0, max: LIMITS.friction[1], step: 0.01, decimals: 2 };
    const rel = { label: "Let go at x", unit: "m", value: p.release, min: 0, max: LENGTH, step: 0.1, decimals: 1 };
    if (teacher)
      return (
        <>
          <TeacherSlider {...mass} affects={["ep", "ek", g12 ? "wnc" : "em"]} onChange={(v) => st.setParams({ mass: v })} />
          {g12 && <TeacherSlider {...fr} affects={["speed", "ek", "wnc"]} onChange={(v) => st.setParams({ friction: v })} />}
          <TeacherSlider {...rel} affects={["height", "speed", "ep", "ek", g12 ? "wnc" : "em"]} onChange={(v) => st.setParams({ release: v })} />
        </>
      );
    return (
      <>
        <NumberField {...mass} slider onChange={(v) => st.setParams({ mass: v })} />
        {g12 && <NumberField {...fr} slider onChange={(v) => st.setParams({ friction: v })} />}
        <NumberField {...rel} slider onChange={(v) => st.setParams({ release: v })} />
      </>
    );
  };

  if (classView) {
    return (
      <TeacherMode
        tool="energy-track"
        title="Energy on a Track"
        picture={picture}
        graph={graph}
        graphPicker={graphPicker}
        readouts={readoutList}
        now={q ? null : <Sub text={now} />}
        onClose={closeClassView}
        bar={
          <>
            {playButton}
            {restartButton}
            {questionButton}
          </>
        }
        controls={
          <>
            {gradePicker}
            {presetSelect}
            {sliders(true)}
            {check("Slow motion", o.slow, (v) => st.setOptions({ slow: v }))}
          </>
        }
      />
    );
  }

  return (
    <div className="sim-tool energy-track">
      <div className="sim-controls">
        <div className="panel">
          <div className="row sim-row">
            {playButton}
            {restartButton}
          </div>
          <div className="row sim-row">
            {questionButton}
            <button onClick={openClassView} title="Teacher mode: the track big, with the graph and the controls beside it">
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
          <h3>The grade</h3>
          {gradePicker}
          <p className="muted sim-note">
            <Sub text={g12 ? "Friction does work on the cart: W_{nc} = ΔE_k + ΔE_p." : "No friction: the mechanical energy E_p + E_k is conserved."} />
          </p>
        </div>

        <div className="panel">
          <h3>The track and the cart</h3>
          {presetSelect}
          {sliders(false)}
          <p className="muted sim-note">Drag the track's points up or down to change its shape, or drag the cart to where it's let go.</p>
        </div>

        <div className="panel">
          <h3>Show</h3>
          {check("Slow motion (a quarter of real speed)", o.slow, (v) => st.setOptions({ slow: v }))}
          {check("The height and the velocity on the cart", o.arrows, (v) => st.setOptions({ arrows: v }))}
          {check("Numbers on the graph's axes", o.values, (v) => st.setOptions({ values: v }))}
        </div>
      </div>

      <div className="sim-main">
        <div className="sim-board">
          <div className="sim-canvas-box">{picture}</div>
          <div className="sim-seg et-graph-picker">{graphPicker}</div>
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
            <p className="muted sim-hidden">Question mode: the speed, the kinetic and mechanical energy, friction's work and the working are hidden. Switch it off to show them.</p>
          ) : (
            <>
              <h3>What is happening</h3>
              <p className="sim-now">
                <Sub text={now} />
              </p>
              <h3>Key points</h3>
              <dl className="sim-steps">
                {POINTS[p.grade].map(([k, v]) => (
                  <Fragment key={k}>
                    <dt>
                      <Sub text={k} />
                    </dt>
                    <dd>
                      <Sub text={v} />
                    </dd>
                  </Fragment>
                ))}
              </dl>
              <details className="et-working">
                <summary>The working</summary>
                <Memo steps={steps} />
              </details>
            </>
          )}
          <h3>Ask the class</h3>
          <ul className="et-ask">
            {ASK[p.grade].map(([qn, a]) => (
              <li key={qn}>
                {qn}
                {!q && (
                  <details>
                    <summary>The answer</summary>
                    <Sub text={a} />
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

