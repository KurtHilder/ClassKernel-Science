import { CSSProperties, Fragment, PointerEvent as ReactPointerEvent, ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { useAppPick } from "../../store/appStore";
import { savePluginFile } from "../host";
import { canvasToPng, mm } from "../png";
import { formatNumber } from "../numbers";
import { enterFullscreen, restoreWindow } from "../../lib/teachingWindow";
import Icon from "../../components/Icon";
import Segmented from "../../components/Segmented";
import { printCanvas, sizeCanvas } from "../shared/canvas";
import { NumberField } from "../shared/SimControls";
import { usePhone } from "../shared/usePhone";
import TeacherMode, { TeacherButton, TeacherReadout, TeacherSlider } from "../shared/TeacherMode";
import { useTouchDrag } from "../shared/useTouchDrag";
import {
  GRAPH_H,
  GRAPH_W,
  NARROW_BELOW,
  PIC_H,
  PIC_W,
  SMALL_GRAPH_H,
  SMALL_GRAPH_W,
  SMALL_PIC_H,
  SMALL_PIC_W,
  drawDiffusion,
  drawDiffusionGraph,
  drawHeatGraph,
  drawHeating,
  drawPressure,
  drawPressureGraph,
  drawStates,
  onPlunger,
  plungerX,
  volumeAtX,
} from "./drawing";
import { Box, count, reconcile, stepBox, wanted } from "./particles";
import { HeatRun, Heater, SUBSTANCES, SUBSTANCE_IDS, SubstanceId, boils, deg, energyText, phaseName, stages, stateAt, stepRun } from "./matter";
import { STATE_TABLE, stepStates } from "./states";
import { DIFFUSION_SETUPS, DiffusionSetup, DiffusionSim, farShare, ringAt, stepDiffusion } from "./diffusion";
import { N_MAX, N_MIN, N_STEP, T_MAX, T_MIN, V_FULL, V_MIN, pressureText, stepPressure } from "./pressure";
import { DIFFUSION_T, DiffusionSpeed, HeatSpeed, TABS, Tab, topState, useParticles } from "./particleStore";
import "../shared/sim-controls.css";
import "./particle-model.css";

const PRINT_MM_PER_UNIT = 0.15;

/** The box of particles follows the model: as many solid, liquid and gas particles as it has melted and boiled. */
function follow(run: HeatRun, box: Box) {
  const m = stateAt(SUBSTANCES[run.substance], run.E);
  reconcile(box, wanted(box.dots.length, m.melted, m.boiled));
  box.kelvin = m.T + 273.15;
  box.boiling = m.phase === "boiling" && run.heater === "heat";
}

const percent = (part: number, whole: number) => `${formatNumber(whole ? (100 * part) / whole : 0, 0)} %`;

/** How mixed: the share of the spreading particles on the far side, out of the half it heads for. */
function mixedText(sim: DiffusionSim): string {
  if (sim.setup === "gases" && !sim.open) return "not yet";
  const share = farShare(sim);
  if (share < 0.08) return "just started";
  if (share < 0.4) return "mixing";
  return "evenly mixed";
}

/** The picture's size in scene units: a phone's is narrower, and as tall as its tab needs. */
function sceneSize(phone: boolean, tab: Tab, setup: DiffusionSetup): [number, number] {
  if (!phone) return [PIC_W, PIC_H];
  return [SMALL_PIC_W, SMALL_PIC_H[tab === "diffusion" ? setup : tab]];
}

/** A question for the class, with its answer folded away (and left out in Question mode). */
function Ask({ items, question }: { items: Array<[string, string]>; question: boolean }) {
  return (
    <>
      <h3>Ask the class</h3>
      <ol className="pm-ask">
        {items.map(([ask, answer]) => (
          <li key={ask}>
            {ask}
            {!question && (
              <details>
                <summary>Answer</summary>
                <p>{answer}</p>
              </details>
            )}
          </li>
        ))}
      </ol>
    </>
  );
}

/** Definitions, in plain words. */
function KeyPoints({ points }: { points: Array<[string, string]> }) {
  return (
    <>
      <h3>Key points</h3>
      <dl className="sim-steps">
        {points.map(([term, said]) => (
          <Fragment key={term}>
            <dt>{term}</dt>
            <dd>{said}</dd>
          </Fragment>
        ))}
      </dl>
    </>
  );
}

// ---------- each tab's notes ----------

const STATES_POINTS: Array<[string, string]> = [
  ["Particles", "All matter is made of tiny particles, far too small to see. They are always moving."],
  ["Solid", "The particles are very close together, in a regular pattern. Strong forces hold them in fixed places, where they vibrate. So a solid keeps its shape."],
  ["Liquid", "The particles are still close together, but jumbled. They move around, sliding past each other. So a liquid flows and takes the shape of its container."],
  ["Gas", "The particles are far apart and move fast in all directions, in straight lines until they hit something. The forces between them are very weak, so a gas spreads out to fill its container."],
  ["Squashing", "There is a lot of empty space between a gas's particles, so a gas can be squashed. In a solid or a liquid the particles already touch, so they hardly squash at all."],
  ["The same particles", "Ice, water and steam are all made of the same water particles. Only the way they are arranged and the way they move are different. The particles themselves don't change size."],
];

const STATES_ASK: Array<[string, string]> = [
  ["Which box (A, B or C) is the solid, the liquid and the gas? How can you tell?", "A is the solid: its particles are in a regular pattern and only vibrate. B is the liquid: close together but jumbled, sliding past each other. C is the gas: far apart and moving fast."],
  ["Why can a gas be squashed, but a solid or a liquid can't?", "A gas has a lot of empty space between its particles, so they can be pushed closer together. In a solid or a liquid the particles are already touching."],
  ["Why does a liquid take the shape of its container, but a solid doesn't?", "A liquid's particles can slide past each other, so it flows. A solid's particles are held in fixed places by strong forces."],
];

const HEAT_POINTS: Array<[string, string]> = [
  ["Heating", "Heating gives the particles more energy: they vibrate or move faster, and the temperature rises."],
  ["Melting point", "The temperature at which a solid melts. A pure substance freezes at the same temperature."],
  ["Boiling point", "The temperature at which a liquid boils. A pure substance condenses at the same temperature."],
  ["The flat parts", "While it melts or boils, the temperature stays the same. The energy goes into overcoming the forces between the particles, not into making them move faster."],
  ["Melting and boiling", "Boiling takes much more energy than melting, because the particles have to be pulled right away from each other. So the boiling flat part is longer (for water, about seven times as long)."],
  ["Cooling", "A cooling curve has flat parts at the same temperatures, where it condenses and freezes. Energy is given out as the forces pull the particles together."],
  ["Evaporating and boiling", "Evaporation happens only at the surface of a liquid, at any temperature. Boiling happens all through the liquid (bubbles form), at the boiling point."],
];

function heatAsk(substance: SubstanceId): Array<[string, string]> {
  const s = SUBSTANCES[substance];
  const out: Array<[string, string]> = [
    ["Why does the temperature stay the same while it melts?", "The energy goes into overcoming the forces that hold the particles in place, not into making them move faster."],
    [
      `What is the melting point of ${s.name.toLowerCase()}? Read it from the graph.`,
      `${deg(s.mp)} °C: the temperature of the flat part where it melts (and, on cooling, where it freezes).`,
    ],
  ];
  if (boils(s))
    out.push(["Why is the boiling flat part longer than the melting one?", "Boiling needs much more energy: the particles have to be pulled right away from each other, not just loosened so they can slide past each other."]);
  out.push(["What happens to the energy at the flat parts of a cooling curve?", "Energy is given out as the particles come together (condensing) and settle into a pattern (freezing), so the temperature stays the same until the change of state is complete."]);
  return out;
}

const DIFFUSION_POINTS: Array<[string, string]> = [
  ["Diffusion", "The spreading out of particles from where there are more of them to where there are fewer, by their own random movement, until they are evenly spread."],
  ["No stirring needed", "The particles are always moving and colliding, so they spread out by themselves."],
  ["A random path", "Each particle keeps colliding with others, so it zig-zags: it doesn't go straight."],
  ["Gases and liquids", "Diffusion is much faster in a gas than in a liquid. Gas particles move fast, with lots of space between them; a liquid's particles keep bumping into close neighbours."],
  ["Temperature", "Hotter particles move faster, so they diffuse faster."],
  ["The mass of the particles", "At the same temperature, lighter particles move faster, so they diffuse faster. NH₃ particles are lighter than HCl particles."],
];

const DIFFUSION_ASK: Array<[string, string]> = [
  ["When the partition is lifted, why does the bromine spread into the air without being stirred?", "Its particles are always moving at random and colliding, so they spread into the space where there are fewer of them."],
  ["Why does ink spread much more slowly in water than bromine does in air?", "In a liquid the particles are close together, so an ink particle keeps bumping into water particles and moves slowly. Gas particles move fast, with lots of space."],
  ["Why does the white ring form nearer the HCl end of the tube?", "NH₃ particles are lighter, so they move faster and travel further than the HCl particles in the same time."],
  ["What happens to diffusion when the temperature is higher? Why?", "It is faster, because the particles move faster."],
];

const PRESSURE_POINTS: Array<[string, string]> = [
  ["Gas pressure", "The gas particles keep hitting the walls of their container. Each hit pushes on the wall: all those pushes together are the pressure."],
  ["More pressure", "More hits each second, or harder hits, give a higher pressure."],
  ["Heating", "With the volume kept the same, heating makes the particles move faster: they hit the walls more often and harder, so the pressure rises."],
  ["A smaller volume", "With the same particles at the same temperature, less space means more hits on the walls each second: the pressure rises. Halving the volume doubles the pressure."],
  ["More gas", "More particles means more hits each second: the pressure rises."],
  ["The particles", "Heating a gas doesn't make its particles bigger: they move faster."],
];

const PRESSURE_ASK: Array<[string, string]> = [
  ["What causes the pressure of a gas?", "Its particles hitting the walls of the container."],
  ["Why does pushing the plunger in raise the pressure?", "The particles have less space, so they hit the walls more often: more hits each second."],
  ["Why does heating the gas raise the pressure, if the volume stays the same?", "The particles move faster, so they hit the walls more often and harder."],
  ["A blown-up balloon left in a hot car can burst. Why?", "The gas inside gets hotter, so its particles move faster and hit the balloon harder and more often: the pressure inside rises."],
];

/**
 * The particle model of matter, for G08–G09: the three states, heating and
 * cooling curves, diffusion and gas pressure, each as moving particles.
 */
export default function ParticleModel() {
  const { showToast } = useAppPick("showToast");
  const s = useParticles();
  const { settings, options: o, running } = s;
  const tab = settings.tab;
  const q = o.question;
  const [classView, setClassView] = useState(false);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const sceneRef = useRef<HTMLCanvasElement | null>(null);
  const graphRef = useRef<HTMLCanvasElement | null>(null);
  const classViewRef = useRef(classView);
  classViewRef.current = classView;
  // On a phone: pictures laid out for its width.
  const phone = usePhone();
  const phoneRef = useRef(phone);
  phoneRef.current = phone;
  const dirty = useRef(true);
  dirty.current = true;
  const clock = useRef(0);
  const drag = useRef<{ offset: number } | null>(null);
  const [grabbing, setGrabbing] = useState(false);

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
      const st = useParticles.getState();
      const tab = st.settings.tab;
      if (tab === "heating") follow(st.run, st.box);
      if (st.running) {
        clock.current += dt;
        if (tab === "states") stepStates(st.states, dt);
        else if (tab === "heating") {
          stepRun(st.run, dt * st.options.heatSpeed);
          follow(st.run, st.box);
          stepBox(st.box, dt);
        } else if (tab === "diffusion") stepDiffusion(st.diffusion, dt * st.options.diffusionSpeed);
        else stepPressure(st.gas, dt);
        dirty.current = true;
        sinceBump += dt;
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
    const st = useParticles.getState();
    const fit = classViewRef.current;
    const tab = st.settings.tab;
    const question = st.options.question;
    // On a narrow board (a phone), the writing is bigger and the graph narrower.
    const board = sceneRef.current?.closest(".sim-board, .pm-tm")?.getBoundingClientRect().width ?? 1000;
    const narrow = board < NARROW_BELOW;
    const small = phoneRef.current;
    const look = { screen: true, question, big: narrow && !small, small };
    const [sceneW, sceneH] = sceneSize(small, tab, st.settings.diffusionSetup);
    const scene = sceneRef.current && sizeCanvas(sceneRef.current, sceneW, sceneH, fit);
    if (scene) {
      if (tab === "states") drawStates(scene, st.states, { ...look, trace: st.options.trace, forces: st.options.forces });
      else if (tab === "heating") drawHeating(scene, st.box, st.run, stateAt(SUBSTANCES[st.run.substance], st.run.E), look);
      else if (tab === "diffusion") drawDiffusion(scene, st.diffusion, { ...look, clock: clock.current });
      else drawPressure(scene, st.gas, look);
    }
    if (!graphRef.current) return;
    const layout = small ? { w: SMALL_GRAPH_W, h: SMALL_GRAPH_H } : narrow ? { w: 620, h: 440 } : { w: GRAPH_W, h: GRAPH_H };
    const graph = sizeCanvas(graphRef.current, layout.w, layout.h, fit);
    if (!graph) return;
    const gl = { screen: true, question, values: st.options.values, small };
    if (tab === "heating") drawHeatGraph(graph, st.run, gl, narrow);
    else if (tab === "diffusion") drawDiffusionGraph(graph, st.diffusion, st.held, gl, narrow);
    else if (tab === "pressure") drawPressureGraph(graph, st.gas, gl, narrow);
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

  const hasGraph = tab === "heating" || tab === "pressure" || (tab === "diffusion" && settings.diffusionSetup !== "tube");

  const save = async (what: "picture" | "graph") => {
    setBusy(true);
    setStatus("Saving…");
    try {
      const [W, H] = what === "picture" ? [PIC_W, PIC_H] : [GRAPH_W, GRAPH_H];
      const { canvas, ctx } = printCanvas(W, H, mm(PRINT_MM_PER_UNIT));
      const look = { screen: false, question: q };
      if (what === "picture") {
        if (tab === "states") drawStates(ctx, s.states, { ...look, trace: o.trace, forces: o.forces });
        else if (tab === "heating") drawHeating(ctx, s.box, s.run, stateAt(SUBSTANCES[s.run.substance], s.run.E), look);
        else if (tab === "diffusion") drawDiffusion(ctx, s.diffusion, { ...look, clock: clock.current });
        else drawPressure(ctx, s.gas, look);
      } else {
        const gl = { ...look, values: o.values };
        if (tab === "heating") drawHeatGraph(ctx, s.run, gl);
        else if (tab === "diffusion") drawDiffusionGraph(ctx, s.diffusion, s.held, gl);
        else drawPressureGraph(ctx, s.gas, gl);
      }
      const bytes = await canvasToPng(canvas);
      const part = tab === "heating" ? (s.run.history.some((h) => h[2] === "freezing" || h[2] === "condensing") ? "cooling" : "heating") : tab;
      const name = `particle_model_${part}${what === "graph" ? "_graph" : ""}.png`;
      const outcome = await savePluginFile({ name, extension: "png", label: "PNG image", bytes });
      setStatus(outcome.message);
      if (outcome.ok) showToast(`Saved ${name}`);
    } catch (e) {
      console.error("Particle model picture save failed", e);
      setStatus(`Could not save the picture: ${e}`);
    } finally {
      setBusy(false);
    }
  };

  // Dragging the plunger (Gas pressure).
  const scenePoint = (ev: ReactPointerEvent<HTMLCanvasElement>) => {
    const rect = ev.currentTarget.getBoundingClientRect();
    const [w, h] = sceneSize(phone, tab, settings.diffusionSetup);
    return { x: ((ev.clientX - rect.left) / rect.width) * w, y: ((ev.clientY - rect.top) / rect.height) * h };
  };
  const onPointerDown = (ev: ReactPointerEvent<HTMLCanvasElement>) => {
    if (tab !== "pressure") return;
    const at = scenePoint(ev);
    if (!onPlunger(at.x, at.y, s.gas.volume, phone)) return;
    drag.current = { offset: at.x - plungerX(s.gas.volume, phone) };
    setGrabbing(true);
    ev.currentTarget.setPointerCapture(ev.pointerId);
  };
  const onPointerMove = (ev: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!drag.current) return;
    const at = scenePoint(ev);
    s.setGas({ volume: volumeAtX(at.x - drag.current.offset, phone) });
  };
  const endDrag = () => {
    drag.current = null;
    setGrabbing(false);
  };
  useTouchDrag(sceneRef, () => drag.current !== null, endDrag, classView);

  // ---------- what to show ----------

  const hidden = (v: string) => (q ? "?" : v);
  const tabs = (
    <div className="sim-seg pm-tabs">
      <Segmented<Tab> label="What to show" options={TABS.map((t) => ({ value: t.id, label: t.name }))} value={tab} onChange={(v) => s.setTab(v)} />
    </div>
  );
  const runButton = (
    <button className={running ? "" : "primary"} onClick={() => s.setRunning(!running)}>
      <Icon name={running ? "pause" : "play_arrow"} size={20} /> {running ? "Pause" : "Run"}
    </button>
  );
  const questionButton = (
    <button onClick={() => s.setOptions({ question: !q })}>
      <Icon name={q ? "visibility" : "quiz"} size={20} /> {q ? "Show the answers" : "Question mode"}
    </button>
  );

  // States
  const squashButton = (
    <button onClick={() => s.squash(!s.states.squash)}>
      <Icon name={s.states.squash ? "unfold_more" : "compress"} size={20} /> {s.states.squash ? "Let the lids up" : "Try to squash them"}
    </button>
  );

  // Heating and cooling
  const run = s.run;
  const sub = SUBSTANCES[run.substance];
  const matter = stateAt(sub, run.E);
  const top = stages(sub).top;
  const heaterSeg = (
    <Segmented<Heater>
      small
      label="The heater"
      options={[
        { value: "heat", label: "Heat", icon: "local_fire_department" },
        { value: "off", label: "Off" },
        { value: "cool", label: "Cool", icon: "ac_unit" },
      ]}
      value={run.heater}
      onChange={(v) => {
        // At the end of the range there is nothing more to do that way.
        if ((v === "heat" && run.E >= top) || (v === "cool" && run.E <= 0)) {
          setStatus(v === "heat" ? `It is already at ${deg(sub.tMax)} °C, the top of the range: cool it, or start again.` : `It is already at ${deg(sub.tMin)} °C, the bottom of the range: heat it, or start again.`);
          return;
        }
        setStatus("");
        s.setHeater(v);
      }}
    />
  );
  const startSolid = (
    <button onClick={() => s.startHeating("bottom")} title={`Start again: a solid at ${deg(sub.tMin)} °C, heating`}>
      <Icon name="restart_alt" size={20} /> Start as a solid
    </button>
  );
  const startTop = (
    <button onClick={() => s.startHeating("top")} title={`Start again: at ${deg(sub.tMax)} °C, cooling`}>
      <Icon name="restart_alt" size={20} /> Start as a {topState(run.substance)}
    </button>
  );

  // Diffusion
  const sim = s.diffusion;
  const setup = settings.diffusionSetup;
  const liftButton = (
    <button className={sim.open ? "" : "primary"} disabled={sim.open} onClick={s.liftPartition}>
      <Icon name="vertical_align_top" size={20} /> Lift the partition
    </button>
  );
  const restartDiffusion = (
    <button onClick={s.restartDiffusion}>
      <Icon name="restart_alt" size={20} /> Start again
    </button>
  );

  // Gas pressure
  const gas = s.gas;

  // ---------- readouts ----------

  // Each tab's readings, for the page's readouts and teacher mode's.
  type Reading = { id: string; label: string; value: string; unit?: string };
  const unitUnlessHidden = (unit: string) => (q ? undefined : unit);
  let items: Reading[] = [];
  if (tab === "heating") {
    const n = s.box.dots.length;
    items = [
      { id: "T", label: "Temperature", value: deg(matter.T), unit: "°C" },
      { id: "state", label: "It is", value: hidden(phaseName(matter.phase, run.heater)) },
      { id: "solid", label: "Solid", value: hidden(percent(count(s.box, "solid"), n)) },
      { id: "liquid", label: "Liquid", value: hidden(percent(count(s.box, "liquid"), n)) },
      ...(boils(sub) ? [{ id: "gas", label: "Gas", value: hidden(percent(count(s.box, "gas"), n)) }] : []),
      { id: "time", label: "Time", value: formatNumber(run.t / 60, 1), unit: "min" },
    ];
  } else if (tab === "diffusion") {
    const spreading = sim.movers.filter((p) => p.kind === 0);
    const temperature: Reading = { id: "T", label: "Temperature", value: formatNumber(sim.temperature, 0), unit: "°C" };
    if (setup === "gases") {
      const right = spreading.filter((p) => p.x > sim.w / 2).length;
      items = [
        { id: "a", label: "Bromine on the left", value: `${spreading.length - right}` },
        { id: "b", label: "Bromine on the right", value: `${right}` },
        { id: "mixed", label: "Mixed?", value: hidden(mixedText(sim)) },
        sim.open ? { id: "time", label: "Time", value: formatNumber(sim.t, 0), unit: "s" } : { id: "time", label: "Time", value: "—" },
        temperature,
      ];
    } else if (setup === "ink") {
      const bottom = spreading.filter((p) => p.y > sim.h / 2).length;
      items = [
        { id: "a", label: "Ink in the top half", value: `${spreading.length - bottom}` },
        { id: "b", label: "Ink in the bottom half", value: `${bottom}` },
        { id: "mixed", label: "Mixed?", value: hidden(mixedText(sim)) },
        { id: "time", label: "Time", value: formatNumber(sim.t, 0), unit: "s" },
        temperature,
      ];
    } else {
      const ring = ringAt(sim);
      items = [
        { id: "a", label: "NH₃ let out", value: `${sim.released[0]}` },
        { id: "b", label: "HCl let out", value: `${sim.released[1]}` },
        { id: "ring", label: "The white ring", value: ring === null ? "not yet" : hidden(`${formatNumber(ring * 100, 0)} cm from the NH₃ end`) },
        { id: "time", label: "Time", value: formatNumber(sim.t, 0), unit: "s" },
        temperature,
      ];
    }
  } else if (tab === "pressure") {
    items = [
      { id: "p", label: "Pressure", value: hidden(formatNumber(gas.reading, 0)), unit: unitUnlessHidden("kPa") },
      { id: "T", label: "Temperature", value: formatNumber(gas.temperature, 0), unit: "°C" },
      { id: "V", label: "Volume", value: formatNumber(gas.volume, 0), unit: "cm³" },
      { id: "n", label: "Particles", value: `${gas.dots.length}` },
      { id: "hits", label: "Hits on the walls each second", value: formatNumber(gas.hitsPerSecond, 0) },
    ];
  }
  const readouts = items.length ? (
    <div className="sim-readouts">
      {items.map((r) => (
        <div className="sim-readout" key={r.id}>
          <span className="sim-readout-label">{r.label}</span>
          <span className="sim-readout-value">{r.unit ? `${r.value} ${r.unit}` : r.value}</span>
        </div>
      ))}
    </div>
  ) : null;

  // ---------- the notes ----------

  let now = "";
  let points: Array<[string, string]> = [];
  let ask: Array<[string, string]> = [];
  let model = "";
  if (tab === "states") {
    now = s.states.squash
      ? "The lids press down on all three. The gas squashes to about half its volume, because there is a lot of empty space between its particles. The solid and the liquid don't squash: their particles are already touching."
      : "The same water particles as a solid (ice), a liquid (water) and a gas (steam). In the solid they vibrate about fixed places; in the liquid they slide past each other; in the gas they move fast in straight lines until they hit something.";
    if (o.trace) now += " The red line is one particle's path: a tiny wobble in the solid, a wander in the liquid, long straight lines in the gas.";
    if (o.forces) now += " The lines join close neighbours: many strong ones (thick) in the solid, fewer and weaker ones in the liquid, and none in the gas.";
    points = STATES_POINTS;
    ask = STATES_ASK;
    model =
      "The particles are drawn far bigger than real ones, and far fewer. Real particles in a gas are much further apart than this picture can show. The force lines join particles that touch: the solid's are drawn thick because its forces are strong.";
  } else if (tab === "heating") {
    now = energyText(sub, matter, run.heater) + (run.stopped ? ` ${run.stopped}` : "");
    points = HEAT_POINTS;
    ask = heatAsk(run.substance);
    model =
      `The model: ${formatNumber(100, 0)} g of ${sub.name.toLowerCase()} in a sealed box, so the gas stays in the picture, with a heater giving a steady ${sub.power} W. ` +
      "The specific heat capacities and the latent heats set the length of each slope and each flat part " +
      `(${sub.source}). The time is model time: ×${o.heatSpeed} plays it ${o.heatSpeed} times as fast. ` +
      "The pressure is taken as staying at that of the air: in a real sealed box it would rise, and the boiling point with it. " +
      "Cooling takes energy out at the same steady rate, so the cooling curve mirrors the heating curve; a real test tube cooling in the air cools more and more slowly as it nears room temperature." +
      (boils(sub) ? "" : " Stearic acid boils far above 100 °C, so only its melting and freezing are shown, as in the school experiment with a water bath.");
  } else if (tab === "diffusion") {
    if (setup === "gases") {
      const right = sim.movers.filter((p) => p.kind === 0 && p.x > sim.w / 2).length;
      now = sim.open
        ? `The partition is up. The particles move at random and collide with each other, so the bromine spreads into the air and the air into the bromine. ${right} of the 45 bromine particles are now on the right${mixedText(sim) === "evenly mixed" ? ": about half, so they are evenly mixed. They keep moving, but the numbers on each side stay about the same." : "."}`
        : s.held
          ? "Ready for the next run, from the same start as the kept run: brown bromine on the left, air on the right, with a partition between them. Set the temperature, then lift the partition."
          : "Brown bromine on the left, air on the right, with a partition between them. Lift the partition and watch.";
    } else if (setup === "ink") {
      now =
        (s.held && sim.t === 0 ? "Ready for the next run, with the same drop as the kept run: set the temperature, then press Run. " : "") +
        "The ink particles are knocked about at random by the water particles around them, so the ink slowly spreads down through the water, even without stirring. In a liquid the particles are close together, so it is much slower than in a gas.";
    } else {
      const ring = ringAt(sim);
      now =
        "Ammonia (NH₃) particles come from the cotton wool at the left end, hydrogen chloride (HCl) from the right. They spread along the tube, colliding with the air particles in it." +
        (ring === null
          ? " Where they meet, they will react to form a white solid, ammonium chloride (NH₄Cl)."
          : ` Where they met, they reacted to form a white solid, ammonium chloride (NH₄Cl): the white ring, ${formatNumber(ring * 100, 0)} cm from the NH₃ end. That is nearer the HCl end: NH₃ particles are lighter, so they move faster and get further in the same time.`);
    }
    points = DIFFUSION_POINTS;
    ask = DIFFUSION_ASK;
    model =
      "The particles are drawn far bigger than real ones, and far fewer, and each set-up is sped up: bromine takes minutes to fill a real gas jar, and ink can take hours to spread through still water. " +
      "The temperature's effect on the gases is exaggerated, so that one pair of runs shows it: here the gas particles move over six times as fast at 100 °C as at 0 °C, while real ones move only about 17 % faster. Warm water really does make ink spread several times faster. " +
      "In the tube, the place of the ring comes from the model (each particle is knocked about by the air, and the lighter ones move faster); in a real tube it depends on the tube and the solutions, but it is always nearer the HCl end.";
  } else {
    now = pressureText(gas);
    points = PRESSURE_POINTS;
    ask = PRESSURE_ASK;
    model =
      "A flat (two-dimensional) model, with the scale set so the gas reads about 100 kPa at the start, about the pressure of the air around us (with so few particles, anything from about 80 kPa to 120 kPa, depending on where they start). The pressure comes from the particles' own hits on the walls, averaged over about two seconds, so the needle wobbles a little. The particles hit only the walls, not each other (an ideal gas): that doesn't change the pressure.";
  }

  // ---------- the controls for each tab ----------

  let tabControls: JSX.Element;
  if (tab === "states") {
    tabControls = (
      <div className="panel">
        <h3>The three states</h3>
        <div className="row sim-row">{squashButton}</div>
        <label className="sim-check">
          <input type="checkbox" checked={o.trace} onChange={(e) => s.setOptions({ trace: e.target.checked })} />
          Trace one particle
        </label>
        <label className="sim-check">
          <input type="checkbox" checked={o.forces} onChange={(e) => s.setOptions({ forces: e.target.checked })} />
          Show the forces between the particles
        </label>
      </div>
    );
  } else if (tab === "heating") {
    tabControls = (
      <div className="panel">
        <h3>Heating and cooling</h3>
        <select className="sim-select" aria-label="The substance" value={run.substance} onChange={(e) => s.setSubstance(e.target.value as SubstanceId)}>
          {SUBSTANCE_IDS.map((id) => (
            <option key={id} value={id}>
              {SUBSTANCES[id].name}
            </option>
          ))}
        </select>
        <p className="sim-note pm-data">
          {q ? "Melts at ? °C" : `Melts at ${deg(sub.mp)} °C`}
          {boils(sub) ? (q ? ", boils at ? °C." : `, boils at ${deg(sub.bp)} °C.`) : ". It doesn't boil in this range."} {formatNumber(100, 0)} g, from {deg(sub.tMin)} °C to {deg(sub.tMax)} °C.
        </p>
        <div className="row sim-row">
          <span className="sim-field-label">The heater</span>
          {heaterSeg}
        </div>
        <div className="row sim-row">
          <span className="sim-field-label">Speed</span>
          <Segmented<HeatSpeed>
            small
            label="Speed"
            options={[10, 30, 60].map((v) => ({ value: v as HeatSpeed, label: `×${v}` }))}
            value={o.heatSpeed}
            onChange={(v) => s.setOptions({ heatSpeed: v })}
          />
        </div>
        <div className="row sim-row">
          {startSolid}
          {startTop}
        </div>
        <p className="muted sim-note">Start as a {topState(run.substance)} to draw a cooling curve.</p>
      </div>
    );
  } else if (tab === "diffusion") {
    tabControls = (
      <div className="panel">
        <h3>Diffusion</h3>
        <select className="sim-select" aria-label="The set-up" value={setup} onChange={(e) => s.setDiffusionSetup(e.target.value as DiffusionSetup)}>
          {DIFFUSION_SETUPS.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>
        {setup === "gases" && <div className="row sim-row">{liftButton}</div>}
        <div className="row sim-row">
          {restartDiffusion}
          {setup !== "tube" && (
            <button onClick={s.keepRun} disabled={!sim.open || sim.t < 1} title="Keep this run's graph, dashed, and start again to compare">
              <Icon name="compare_arrows" size={20} /> Keep to compare
            </button>
          )}
        </div>
        <NumberField
          label="Temperature"
          unit="°C"
          value={settings.diffusionTemperature}
          min={DIFFUSION_T.min}
          max={DIFFUSION_T.max}
          step={5}
          decimals={0}
          slider
          onChange={(v) => s.setDiffusionTemperature(v)}
        />
        <div className="row sim-row">
          <span className="sim-field-label">Speed</span>
          <Segmented<DiffusionSpeed>
            small
            label="Diffusion speed"
            options={[1, 2, 4].map((v) => ({ value: v as DiffusionSpeed, label: `×${v}` }))}
            value={o.diffusionSpeed}
            onChange={(v) => s.setOptions({ diffusionSpeed: v })}
          />
        </div>
        {setup !== "tube" && (
          <p className="muted sim-note">
            Keep a run, then change the temperature and {setup === "gases" ? "lift the partition" : "press Run"}. The new run starts from the same
            places as the kept one, so only the temperature is different: a fair test.
          </p>
        )}
      </div>
    );
  } else {
    tabControls = (
      <div className="panel">
        <h3>The gas in the syringe</h3>
        <NumberField label="Temperature" unit="°C" value={gas.temperature} min={T_MIN} max={T_MAX} step={5} decimals={0} slider onChange={(v) => s.setGas({ temperature: v })} />
        <NumberField label="Volume" unit="cm³" value={gas.volume} min={V_MIN} max={V_FULL} step={5} decimals={0} slider onChange={(v) => s.setGas({ volume: v })} />
        <div className="row sim-row">
          <button disabled={gas.dots.length >= N_MAX} onClick={() => s.setGas({ count: gas.dots.length + N_STEP })}>
            <Icon name="add" size={20} /> Add some gas
          </button>
          <button disabled={gas.dots.length <= N_MIN} onClick={() => s.setGas({ count: gas.dots.length - N_STEP })}>
            <Icon name="remove" size={20} /> Let some out
          </button>
        </div>
        <div className="row sim-row">
          <button onClick={s.restartGas}>
            <Icon name="restart_alt" size={20} /> Start again
          </button>
        </div>
        <p className="muted sim-note">Drag the plunger to change the volume. Change one thing at a time, and let the gauge settle.</p>
      </div>
    );
  }

  // On teacher mode's bar: the tab's one main action.
  let classControls: JSX.Element | null;
  if (tab === "states") classControls = squashButton;
  else if (tab === "heating")
    classControls = (
      <>
        {heaterSeg}
        {startSolid}
      </>
    );
  else if (tab === "diffusion") classControls = setup === "gases" && !sim.open ? liftButton : restartDiffusion;
  else classControls = null;

  const pictureLabel =
    tab === "states"
      ? "A solid, a liquid and a gas, as particles in three boxes"
      : tab === "heating"
        ? `${sub.name} in a sealed box on a heater, with a thermometer`
        : tab === "diffusion"
          ? DIFFUSION_SETUPS.find((d) => d.id === setup)!.name
          : "A syringe of gas joined to a pressure gauge";
  const graphLabel = tab === "heating" ? "Temperature against time" : tab === "diffusion" ? "The share of particles on the far side against time" : "Pressure against time";

  const sceneCanvas = (
    <canvas
      ref={sceneRef}
      className={`sim-canvas sim-picture ${tab === "pressure" ? (grabbing ? "pm-grabbing" : "pm-grab") : ""}`}
      role="img"
      aria-label={pictureLabel}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
    />
  );
  const graphCanvas = <canvas ref={graphRef} className="sim-canvas" role="img" aria-label={graphLabel} />;

  if (classView) {
    const readoutList: TeacherReadout[] = items.map((r) => ({
      id: r.id,
      label: r.label,
      value: r.unit ? (
        <>
          {r.value} <small>{r.unit}</small>
        </>
      ) : (
        r.value
      ),
    }));
    const label = (text: string) => <div className="pm-tm-label">{text}</div>;
    let controls: ReactNode;
    if (tab === "states") {
      controls = (
        <>
          <label className="sim-check">
            <input type="checkbox" checked={o.trace} onChange={(e) => s.setOptions({ trace: e.target.checked })} />
            Trace one particle
          </label>
          <label className="sim-check">
            <input type="checkbox" checked={o.forces} onChange={(e) => s.setOptions({ forces: e.target.checked })} />
            Show the forces between the particles
          </label>
        </>
      );
    } else if (tab === "heating") {
      controls = (
        <>
          {label("The substance")}
          <select className="sim-select" aria-label="The substance" value={run.substance} onChange={(e) => s.setSubstance(e.target.value as SubstanceId)}>
            {SUBSTANCE_IDS.map((id) => (
              <option key={id} value={id}>
                {SUBSTANCES[id].name}
              </option>
            ))}
          </select>
          <p className="pm-tm-data">
            {q ? "Melts at ? °C" : `Melts at ${deg(sub.mp)} °C`}
            {boils(sub) ? (q ? ", boils at ? °C." : `, boils at ${deg(sub.bp)} °C.`) : ". It doesn't boil in this range."}
          </p>
          {label("Speed")}
          <Segmented<HeatSpeed>
            small
            label="Speed"
            options={[10, 30, 60].map((v) => ({ value: v as HeatSpeed, label: `×${v}` }))}
            value={o.heatSpeed}
            onChange={(v) => s.setOptions({ heatSpeed: v })}
          />
          <div className="row">{startTop}</div>
        </>
      );
    } else if (tab === "diffusion") {
      controls = (
        <>
          {label("The set-up")}
          <select className="sim-select" aria-label="The set-up" value={setup} onChange={(e) => s.setDiffusionSetup(e.target.value as DiffusionSetup)}>
            {DIFFUSION_SETUPS.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
          <TeacherSlider
            label="Temperature"
            unit="°C"
            value={settings.diffusionTemperature}
            min={DIFFUSION_T.min}
            max={DIFFUSION_T.max}
            step={5}
            affects={["T"]}
            onChange={(v) => s.setDiffusionTemperature(v)}
          />
          {setup !== "tube" && (
            <div className="row">
              <button className="small" onClick={s.keepRun} disabled={!sim.open || sim.t < 1} title="Keep this run's graph, dashed, and start again to compare">
                <Icon name="compare_arrows" size={18} /> Keep to compare
              </button>
            </div>
          )}
          {label("Speed")}
          <Segmented<DiffusionSpeed>
            small
            label="Diffusion speed"
            options={[1, 2, 4].map((v) => ({ value: v as DiffusionSpeed, label: `×${v}` }))}
            value={o.diffusionSpeed}
            onChange={(v) => s.setOptions({ diffusionSpeed: v })}
          />
        </>
      );
    } else {
      controls = (
        <>
          <TeacherSlider label="Temperature" unit="°C" value={gas.temperature} min={T_MIN} max={T_MAX} step={5} affects={["T", "p", "hits"]} onChange={(v) => s.setGas({ temperature: v })} />
          <TeacherSlider label="Volume" unit="cm³" value={gas.volume} min={V_MIN} max={V_FULL} step={5} affects={["V", "p", "hits"]} onChange={(v) => s.setGas({ volume: v })} />
          <div className="row">
            <TeacherButton className="small" affects={["n", "p", "hits"]} disabled={gas.dots.length >= N_MAX} onClick={() => s.setGas({ count: gas.dots.length + N_STEP })}>
              <Icon name="add" size={18} /> Add some gas
            </TeacherButton>
            <TeacherButton className="small" affects={["n", "p", "hits"]} disabled={gas.dots.length <= N_MIN} onClick={() => s.setGas({ count: gas.dots.length - N_STEP })}>
              <Icon name="remove" size={18} /> Let some out
            </TeacherButton>
          </div>
          <div className="row">
            <button className="small" onClick={s.restartGas}>
              <Icon name="restart_alt" size={18} /> Start again
            </button>
          </div>
        </>
      );
    }
    return (
      <TeacherMode
        tool="particle-model"
        title="Particle Model"
        picture={
          <div
            className={`pm-tm ${hasGraph ? "" : "pm-tm-one"}`}
            // The phone's shapes, for particle-model.css.
            style={{ "--pm-scene": sceneSize(true, tab, setup)[1] / SMALL_PIC_W, "--pm-graph": SMALL_GRAPH_H / SMALL_GRAPH_W } as CSSProperties}
          >
            <div className="pm-tm-box pm-tm-scene">{sceneCanvas}</div>
            {hasGraph && <div className="pm-tm-box pm-tm-graph">{graphCanvas}</div>}
          </div>
        }
        readouts={readoutList}
        now={q ? null : now}
        onClose={closeClassView}
        bar={
          <>
            {runButton}
            {classControls}
            {questionButton}
          </>
        }
        controls={
          <>
            <div className="pm-tabs">
              <Segmented<Tab> label="What to show" options={TABS.map((t) => ({ value: t.id, label: t.name }))} value={tab} onChange={(v) => s.setTab(v)} />
            </div>
            {status && <div className="pm-tm-data">{status}</div>}
            {controls}
            {hasGraph && (
              <label className="sim-check">
                <input type="checkbox" checked={o.values} onChange={(e) => s.setOptions({ values: e.target.checked })} />
                Numbers on the graph's axes
              </label>
            )}
          </>
        }
      />
    );
  }

  return (
    <div className="sim-tool particle-model">
      <div className="sim-controls">
        <div className="panel">
          {tabs}
          <div className="row sim-row">
            {runButton}
            {questionButton}
          </div>
          <div className="row sim-row">
            <button onClick={openClassView} title="Teacher mode: the particles and the graph fill the screen, with big readings and the controls beside them">
              <Icon name="co_present" size={20} /> Show to class
            </button>
          </div>
          <div className="row sim-row">
            <button className="small" disabled={busy} onClick={() => void save("picture")}>
              <Icon name="save" size={18} /> Save the picture…
            </button>
            {hasGraph && (
              <button className="small" disabled={busy} onClick={() => void save("graph")}>
                <Icon name="save" size={18} /> Save the graph…
              </button>
            )}
          </div>
          {status && <div className="sim-status muted">{status}</div>}
        </div>

        {tabControls}

        {hasGraph && (
          <div className="panel">
            <h3>Display</h3>
            <label className="sim-check">
              <input type="checkbox" checked={o.values} onChange={(e) => s.setOptions({ values: e.target.checked })} />
              Numbers on the graph's axes
            </label>
          </div>
        )}
      </div>

      <div className="sim-main">
        <div className={`sim-board ${hasGraph ? "" : "pm-one"}`}>
          <div className={`sim-canvas-box ${hasGraph ? "" : "sim-wide"}`}>
            {sceneCanvas}
          </div>
          {hasGraph && (
            <div className="sim-canvas-box">
              {graphCanvas}
            </div>
          )}
          {readouts}
        </div>

        <div className="panel sim-notes">
          {q ? (
            <p className="muted sim-hidden">Question mode: the names, the readings and the explanations are hidden. Switch it off to show them.</p>
          ) : (
            <>
              <h3>What is happening</h3>
              <p className="sim-now">{now}</p>
              {tab === "states" && (
                <div className="pm-table-box">
                  <table className="pm-table">
                    <thead>
                      <tr>
                        <th>
                          <span className="sr-only">Property</span>
                        </th>
                        <th>Solid</th>
                        <th>Liquid</th>
                        <th>Gas</th>
                      </tr>
                    </thead>
                    <tbody>
                      {STATE_TABLE.map((r) => (
                        <tr key={r.row}>
                          <th>{r.row}</th>
                          <td>{r.solid}</td>
                          <td>{r.liquid}</td>
                          <td>{r.gas}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <KeyPoints points={points} />
            </>
          )}
          <Ask items={ask} question={q} />
          {!q && <p className="muted sim-note">{model}</p>}
        </div>
      </div>
    </div>
  );
}
