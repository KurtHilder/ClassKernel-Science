import { MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent, ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAppPick } from "../../store/appStore";
import { savePluginFile } from "../host";
import { canvasToPng, mm } from "../png";
import { formatFixed, formatNumber } from "../numbers";
import { enterFullscreen, restoreWindow } from "../../lib/teachingWindow";
import Icon from "../../components/Icon";
import Segmented from "../../components/Segmented";
import { printCanvas, sizeCanvas } from "../shared/canvas";
import { NumberField } from "../shared/SimControls";
import { useRedraw } from "../shared/useRedraw";
import TeacherMode, { TeacherReadout, TeacherSlider } from "../shared/TeacherMode";
import TimeControls, { useStepKeys } from "../shared/TimeControls";
import { stepTime } from "../shared/timeSteps";
import { keep } from "../shared/useKept";
import { useTouchDrag } from "../shared/useTouchDrag";
import { usePhone } from "../shared/usePhone";
import {
  DROP_GRAPH_H,
  DROP_GRAPH_W,
  DROP_H,
  DROP_W,
  Look,
  PUSH_H,
  PUSH_W,
  RESULTS_H,
  RESULTS_W,
  RING_H,
  RING_W,
  TRACE_H,
  TRACE_W,
  drawDrop,
  drawDropGraph,
  drawLiveTrace,
  drawPush,
  drawResults,
  drawRing,
  mV,
  overPushMagnet,
  overSwitch,
  pushPositionFor,
  volts,
  SMALL_DROP_GRAPH_H,
  SMALL_DROP_H,
  SMALL_GRAPH_W,
  SMALL_PUSH_H,
  SMALL_PUSH_W,
  SMALL_RESULTS_H,
  SMALL_RING_H,
  SMALL_RING_TRACES,
  SMALL_RING_TRACE_H,
  SMALL_RING_W,
  SMALL_TRACE_H,
} from "./drawing";
import {
  DROP_TURNS,
  DropRun,
  MAGNETS,
  MOVE_TIME,
  Move,
  PUSH_FAR,
  PUSH_RANGES,
  PUSH_TURNS,
  RING,
  SHOWN_EMF,
  Speed,
  acCurrent,
  acCurrentRate,
  chargeRate,
  dcCurrent,
  dcCurrentRate,
  dropGraphText,
  dropRun,
  dropZ,
  emfAt,
  fairTest,
  gradientThroughOrigin,
  linkage,
  magnetById,
  moveDuration,
  movePosition,
  pushCoil,
  restingPlace,
  ringExplanation,
  secondaryEmf,
  trialSetup,
  trialTable,
} from "./induction";
import { Observation, TRIALS_PER_COIL, Tab, useInduction } from "./inductionStore";
import PositionSlider, { positionText } from "./PositionSlider";
import SnapSlider from "./SnapSlider";
import "../shared/sim-controls.css";
import "./induction.css";

const PRINT_MM_PER_UNIT = 0.15;
/** The magnet's kinematics and emf are worked in steps of at most this long, s, so a fast push's peak is not missed on a slow frame. */
const PUSH_STEP = 0.002;
/** The half-width, s, of the central difference that gives a scripted move's speed. */
const SLOPE_STEP = 1e-6;
/** The fastest a slider can carry the magnet, m·s⁻¹: a fast push peaks at about 1,2. */
const SLIDER_SPEED = 1.5;
/** How many points the emf graph keeps (one per step while moving). */
const PUSH_TRACE_MAX = 4000;
/** The galvanometer on the ring: 3 V full scale. (The magnet's range is the store's, PUSH_RANGES.) */
const RING_FULL = 3;
/** Below this the needle doesn't visibly move. */
const PUSH_NONE = 0.002;
const RING_NONE = 0.02;

/** A row of the observation tables: which way the needle went, and how far. */
export function deflectionText(peak: number, fullScale: number, none: number): string {
  if (Math.abs(peak) < none) return "none";
  const share = Math.abs(peak) / fullScale;
  const size = share < 0.25 ? "small" : share < 0.6 ? "medium" : share <= 1 ? "large" : "off the scale";
  return `${peak < 0 ? "left" : "right"}, ${size}`;
}

interface Episode {
  action: string;
  /** Seconds left before it is written to the table. */
  left: number;
  peak: number;
}

/**
 * Electromagnetic induction for the G12 practicals: a magnet and a coil with
 * a centre-zero galvanometer (EM-04), a magnet dropped through coils of 200,
 * 400 and 800 turns with a voltage sensor (EM-05) and two coils on an iron
 * ring (EM-06).
 */
export default function InductionView() {
  const { showToast } = useAppPick("showToast");
  const s = useInduction();
  const { tab, params: p, question: q, pushLog, ringLog, trials } = s;
  useEffect(() => keep("faradays-law", "results", { pushLog, ringLog, trials }), [pushLog, ringLog, trials]);
  const [classView, setClassView] = useState(false);
  /** Teacher mode, the drop: beside the stand, this drop's emf or the results so far. */
  const [dropGraph, setDropGraph] = useState<"drop" | "results">("drop");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);

  const pictureRef = useRef<HTMLCanvasElement | null>(null);
  const graphRef = useRef<HTMLCanvasElement | null>(null);
  const resultsRef = useRef<HTMLCanvasElement | null>(null);
  const classViewRef = useRef(classView);
  classViewRef.current = classView;
  // On a phone the pictures are drawn in smaller scenes. By the window, not the box: a box is narrow on a laptop too
  // (the drop's stand, and teacher mode).
  const phone = usePhone();
  const phoneRef = useRef(phone);
  phoneRef.current = phone;
  const redraw = useRedraw(pictureRef, graphRef, resultsRef);

  // ---------- EM-04's moving magnet ----------
  const push = useRef({ x: -PUSH_FAR, v: 0, emf: 0, needle: 0, clock: 0 });
  const script = useRef<{ move: Move; speed: Speed; t: number; from: number } | null>(null);
  /** A hand movement: a finger drag, or the position slider (slider: true, and arrived once it is at its target). */
  const drag = useRef<{ target: number; last: number; slider?: boolean; arrived?: boolean } | null>(null);
  const pushTrace = useRef<Array<[number, number]>>([]);
  const pushEpisode = useRef<Episode | null>(null);
  /** The charges' phase, in turns of the loop: it goes up the front of the coil as it grows. */
  const charge = useRef(0);
  /** The last push or pull made by hand, for the teacher line; null after a scripted move. */
  const handMove = useRef<Observation | null>(null);
  const posInput = useRef<HTMLInputElement | null>(null);
  const posValue = useRef<HTMLSpanElement | null>(null);
  const [, setPushTick] = useState(0);
  const readoutClock = useRef(0);
  /** Whether the readouts were refreshing last time, so they settle to zero once a movement ends. */
  const readoutLive = useRef(false);

  // ---------- EM-05's drop ----------
  // done: it has reached the end (so its peaks are known), even if stepped back since; paused: not falling.
  const drop = useRef<{ run: DropRun; t: number; done: boolean; recorded: boolean; height: number; paused: boolean } | null>(null);
  const previousDrop = useRef<DropRun | null>(null);
  const [dropState, setDropState] = useState<"ready" | "falling" | "paused" | "done">("ready");
  /** The drop's time, s, for the readout and the time controls. */
  const [dropTime, setDropTime] = useState(0);

  // ---------- EM-06's ring ----------
  const ring = useRef({ closed: false, since: 100, from: 0, clock: 0, current: 0, emf: 0, needle: 0 });
  const ringTrace = useRef<Array<[number, number, number]>>([]);
  const ringEpisode = useRef<Episode | null>(null);
  const [closed, setClosed] = useState(false);

  /** The coil as chosen on the slider now. */
  const currentCoil = () => pushCoil(useInduction.getState().params.pushTurns);
  /** The magnet's moment along +x (towards the coil): positive with its N-pole facing the coil. */
  const pushMoment = () => {
    const st = useInduction.getState().params;
    return (st.pole === "N" ? 1 : -1) * magnetById(st.pushMagnet).moment;
  };

  const look = (): Look => ({ screen: true, question: useInduction.getState().question, small: phoneRef.current });

  const dropSpan = () => {
    const st = useInduction.getState().params;
    // Axes that fit this set-up's drop and the dashed one before it, so the two compare by eye.
    const runs = [dropRun({ turns: st.dropTurns, moment: magnetById(st.dropMagnet).moment, height: st.height + 0.003 })];
    if (drop.current) runs.push(drop.current.run);
    if (previousDrop.current) runs.push(previousDrop.current);
    return {
      time: Math.max(...runs.map((r) => r.end)),
      emf: Math.max(...runs.map((r) => Math.max(Math.abs(r.first.emf), Math.abs(r.second.emf)))) * 1.15,
    };
  };

  const draw = () => {
    const st = useInduction.getState();
    const fit = classViewRef.current;
    const lk = look();
    const small = lk.small;
    /** A canvas sized for its scene: the phone's, or the usual one. */
    const sized = (canvas: HTMLCanvasElement | null, w: number, h: number, smallW: number, smallH: number) => canvas && sizeCanvas(canvas, small ? smallW : w, small ? smallH : h, fit);
    if (st.tab === "push") {
      const pic = sized(pictureRef.current, PUSH_W, PUSH_H, SMALL_PUSH_W, SMALL_PUSH_H);
      const P = push.current;
      const range = st.params.pushRange;
      if (pic)
        drawPush(
          pic,
          { x: P.x, v: P.v, pole: st.params.pole, strength: st.params.pushMagnet, turns: st.params.pushTurns, emf: P.emf, fullScale: range, needle: P.needle, charge: charge.current },
          lk,
        );
      const gr = sized(graphRef.current, TRACE_W, TRACE_H, SMALL_GRAPH_W, SMALL_TRACE_H);
      if (gr) drawLiveTrace(gr, pushTrace.current, P.clock, range, lk, { unit: "mV" });
    } else if (st.tab === "drop") {
      const d = drop.current;
      const setupNow = { height: st.params.height };
      const z = d ? dropZ({ height: d.height }, Math.min(d.t, d.run.end)) : dropZ(setupNow, 0);
      const emf = d ? (d.run.samples[Math.min(d.run.samples.length - 1, Math.round(Math.min(d.t, d.run.end) * 1000))]?.emf ?? 0) : 0;
      const pic = sized(pictureRef.current, DROP_W, DROP_H, DROP_W, SMALL_DROP_H);
      if (pic) drawDrop(pic, { turns: st.params.dropTurns, height: d ? d.height : st.params.height, z, emf }, lk);
      const gr = sized(graphRef.current, DROP_GRAPH_W, DROP_GRAPH_H, SMALL_GRAPH_W, SMALL_DROP_GRAPH_H);
      if (gr) drawDropGraph(gr, d?.run ?? null, d ? d.t : 0, previousDrop.current, lk, dropSpan());
      const res = sized(resultsRef.current, RESULTS_W, RESULTS_H, SMALL_GRAPH_W, SMALL_RESULTS_H);
      if (res) drawResults(res, st.trials, lk);
    } else {
      const R = ring.current;
      const pic = sized(pictureRef.current, RING_W, RING_H, SMALL_RING_W, SMALL_RING_H);
      if (pic) drawRing(pic, { supply: st.params.supply, closed: R.closed, current: R.current, maxCurrent: RING.current, emf: R.emf, fullScale: RING_FULL, needle: R.needle }, lk);
      const gr = sized(graphRef.current, TRACE_W, TRACE_H * 2 - 40, SMALL_GRAPH_W, SMALL_RING_TRACE_H);
      if (gr) {
        drawLiveTrace(gr, ringTrace.current.map(([t, i]) => [t, i]), R.clock, RING.current * 1.25, lk, { unit: "V", label: "I in the primary (A)", top: small ? SMALL_RING_TRACES.tops[0] : 30, height: small ? SMALL_RING_TRACES.height : 170, colour: "#6a1b9a" });
        drawLiveTrace(gr, ringTrace.current.map(([t, , e]) => [t, e]), R.clock, RING_FULL, lk, { unit: "V", label: "emf in the secondary (V)", top: small ? SMALL_RING_TRACES.tops[1] : 270, height: small ? SMALL_RING_TRACES.height : 170 });
      }
    }
  };

  // ---------- the animation ----------
  useEffect(() => {
    let frame = 0;
    let last = performance.now();
    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const st = useInduction.getState();
      if (st.tab === "push") {
        const P = push.current;
        const range = st.params.pushRange;
        // A slider drag that reached its target last frame lets go now, so its speed and emf fall to zero on this frame.
        if (drag.current?.arrived) drag.current = null;
        // While the magnet moves, the frame is split into short steps so a fast push's emf peak is not missed.
        const moving = script.current !== null || drag.current !== null;
        const steps = moving ? Math.max(1, Math.ceil(dt / PUSH_STEP)) : 1;
        const h = dt / steps;
        for (let k = 0; k < steps; k++) {
          P.clock += h;
          let x = P.x;
          // A scripted move's speed is the slope of its position (a central difference), not the last step's
          // average, which is biased high while the magnet is still speeding up.
          let scripted: number | null = null;
          if (script.current) {
            const sc = script.current;
            sc.t += h;
            x = movePosition(sc.move, sc.speed, sc.t, sc.from);
            scripted = (movePosition(sc.move, sc.speed, sc.t + SLOPE_STEP, sc.from) - movePosition(sc.move, sc.speed, sc.t - SLOPE_STEP, sc.from)) / (2 * SLOPE_STEP);
          } else if (drag.current) {
            const d = drag.current;
            if (!d.arrived) {
              // The magnet follows the finger, a little behind, as a hand does; a slider is limited to a hand's speed.
              let step = (d.target - P.x) * Math.min(1, h * 18);
              if (d.slider) step = Math.max(-SLIDER_SPEED * h, Math.min(SLIDER_SPEED * h, step));
              x = P.x + step;
              if (d.slider && Math.abs(d.target - x) < 0.0002) {
                x = d.target;
                d.arrived = true;
                setPushTick((n) => n + 1);
              }
            }
          }
          x = Math.max(-PUSH_FAR, Math.min(0, x));
          const held = drag.current?.arrived === true;
          const vRaw = h > 0 ? (x - P.x) / h : 0;
          P.v = scripted ?? (held ? 0 : drag.current ? P.v + (vRaw - P.v) * Math.min(1, h * 20) : vRaw);
          P.emf = emfAt(x, P.v, pushMoment(), currentCoil());
          P.x = x;
          P.needle += (P.emf / range - P.needle) * Math.min(1, h * 14);
          // The charges go round at a rate set by the current: none while the current is too small to show.
          charge.current = (((charge.current + chargeRate(P.emf) * h) % 1) + 1) % 1;
          // A hand movement that induces something is what the teacher line explains.
          if (drag.current && Math.abs(P.emf) >= SHOWN_EMF) {
            handMove.current = { action: `${st.params.pole}-pole ${P.v > 0 ? "pushed into" : "pulled out of"} the coil`, peak: P.emf };
          }
          pushTrace.current.push([P.clock, P.emf]);
          if (pushTrace.current.length > PUSH_TRACE_MAX) pushTrace.current.splice(0, pushTrace.current.length - PUSH_TRACE_MAX);
          const ep = pushEpisode.current;
          if (ep) {
            if (Math.abs(P.emf) > Math.abs(ep.peak)) ep.peak = P.emf;
            ep.left -= h;
            if (ep.left <= 0) {
              st.logPush({ action: ep.action, peak: ep.peak, fullScale: range });
              pushEpisode.current = null;
            }
          }
          if (script.current && script.current.t >= moveDuration(script.current.move, script.current.speed)) {
            script.current = null;
            setPushTick((n) => n + 1);
          }
        }
        // Once a frame: the position slider and its words follow the magnet, but not while the slider itself is being dragged.
        const x = P.x;
        const input = posInput.current;
        const cm = Math.abs(x) < 0.00005 ? "0.0" : (x * 100).toFixed(1);
        if (input && !drag.current?.slider && input.value !== cm) input.value = cm;
        const words = positionText(x * 100);
        const span = posValue.current;
        if (span && span.textContent !== words) span.textContent = words;
        if (input && input.getAttribute("aria-valuetext") !== words) input.setAttribute("aria-valuetext", words);
        // The readouts under the picture, ten times a second while the magnet moves, and once more when it stops, so they read zero.
        const movingNow = script.current !== null || drag.current !== null || Math.abs(P.v) > 0;
        readoutClock.current += dt;
        if (readoutClock.current > 0.1 && (movingNow || readoutLive.current)) {
          readoutClock.current = 0;
          readoutLive.current = movingNow;
          setPushTick((n) => n + 1);
        }
      } else if (st.tab === "drop") {
        const d = drop.current;
        if (d && !d.paused) {
          d.t += dt * (st.params.slow ? 0.1 : 1);
          if (d.t >= d.run.end) {
            d.t = d.run.end;
            d.done = true;
            d.paused = true;
            setDropState("done");
          }
          setDropTime(d.t);
        }
      } else {
        const R = ring.current;
        R.clock += dt;
        R.since += dt;
        let rate: number;
        if (st.params.supply === "ac") {
          const r = { ...RING, frequency: st.params.frequency };
          R.current = acCurrent(R.clock, r);
          rate = acCurrentRate(R.clock, r);
        } else {
          R.current = dcCurrent(R.closed, R.since, R.from);
          rate = dcCurrentRate(R.closed, R.since, R.from);
        }
        R.emf = secondaryEmf(rate);
        R.needle += (R.emf / RING_FULL - R.needle) * Math.min(1, dt * 14);
        // The readouts, ten times a second.
        readoutClock.current += dt;
        if (readoutClock.current > 0.1) {
          readoutClock.current = 0;
          setPushTick((n) => n + 1);
        }
        ringTrace.current.push([R.clock, R.current, R.emf]);
        if (ringTrace.current.length > 2000) ringTrace.current.splice(0, ringTrace.current.length - 2000);
        const ep = ringEpisode.current;
        if (ep) {
          if (Math.abs(R.emf) > Math.abs(ep.peak)) ep.peak = R.emf;
          ep.left -= dt;
          if (ep.left <= 0) {
            st.logRing({ action: ep.action, peak: ep.peak });
            ringEpisode.current = null;
          }
        }
      }
      // The other two tabs' graphs run on with the clock, also while nothing else moves.
      if (st.tab !== "drop" || (drop.current && !drop.current.paused)) redraw.mark();
      if (redraw.due()) draw();
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
    // The loop reads everything through refs and the store.
  }, []);

  // ---------- EM-04's actions ----------

  const pushIn = push.current.x > -0.01;
  const pushOut = push.current.x < -PUSH_FAR + 0.01;
  const moving = script.current !== null;

  /**
   * Ends a scripted push or pull where the magnet is, and logs it: ", stopped
   * part-way" if it had not finished. Shared by Stop the magnet and by grabbing
   * the position slider.
   */
  const endScript = () => {
    const sc = script.current;
    if (!sc) return;
    const ep = pushEpisode.current;
    const finished = sc.t >= MOVE_TIME[sc.speed];
    if (ep) useInduction.getState().logPush({ action: ep.action + (finished ? "" : ", stopped part-way"), peak: ep.peak, fullScale: useInduction.getState().params.pushRange });
    pushEpisode.current = null;
    script.current = null;
  };

  const startMove = (move: Move) => {
    const P = push.current;
    if (script.current) return;
    const st = useInduction.getState().params;
    // Say the magnet's strength when it isn't the medium one, and always the turns.
    const details = [st.pushMagnet === "weak" ? "weak magnet" : st.pushMagnet === "strong" ? "strong magnet" : "", `${formatNumber(st.pushTurns, 0)} turns`]
      .filter(Boolean)
      .join(", ");
    const action = `${st.pole}-pole ${move === "push" ? "pushed into" : "pulled out of"} the coil${st.speed === "fast" ? ", fast" : ""} (${details})`;
    // A scripted move takes over from any hand movement still settling, such as the slider's.
    drag.current = null;
    script.current = { move, speed: st.speed, t: 0, from: P.x };
    pushEpisode.current = { action, left: moveDuration(move, st.speed), peak: 0 };
    handMove.current = null;
    setPushTick((n) => n + 1);
  };

  /** Stop the magnet where it is: its emf goes to zero at once, the move is logged as far as it got, then the stop. */
  const stopMagnet = () => {
    if (!script.current) return;
    const P = push.current;
    endScript();
    const st = useInduction.getState();
    st.logPush({ action: `Magnet held still, ${restingPlace(P.x)}`, peak: 0, fullScale: st.params.pushRange });
    handMove.current = null;
    P.v = 0;
    P.emf = 0;
    setPushTick((n) => n + 1);
  };

  /** The position slider: grabbing it during a scripted move takes over; the magnet then goes to the slider's place, as a hand would. */
  const onPositionGo = (metres: number) => {
    endScript();
    // Clamped here too: a target past the end would never be reached, and the slider drag would never end.
    drag.current = { target: Math.max(-PUSH_FAR, Math.min(0, metres)), last: 0, slider: true };
    setPushTick((n) => n + 1);
  };

  const onPushDown = (ev: ReactPointerEvent<HTMLCanvasElement>) => {
    if (script.current) return;
    const rect = ev.currentTarget.getBoundingClientRect();
    const sx = ((ev.clientX - rect.left) / rect.width) * (phone ? SMALL_PUSH_W : PUSH_W);
    const sy = ((ev.clientY - rect.top) / rect.height) * (phone ? SMALL_PUSH_H : PUSH_H);
    if (!overPushMagnet(sx, sy, push.current.x, phone)) return;
    ev.currentTarget.setPointerCapture(ev.pointerId);
    // A finger on the magnet replaces a slider drag.
    drag.current = { target: push.current.x, last: sx };
  };
  const onPushMove = (ev: ReactPointerEvent<HTMLCanvasElement>) => {
    const d = drag.current;
    if (!d || d.slider) return;
    const rect = ev.currentTarget.getBoundingClientRect();
    const sx = ((ev.clientX - rect.left) / rect.width) * (phone ? SMALL_PUSH_W : PUSH_W);
    d.target = Math.max(-PUSH_FAR, Math.min(0, d.target + pushPositionFor(sx, phone) - pushPositionFor(d.last, phone)));
    d.last = sx;
  };
  const onPushUp = () => {
    // A slider drag carries on when the pointer leaves the picture; only a finger lets go here.
    if (drag.current?.slider) return;
    drag.current = null;
    setPushTick((n) => n + 1);
  };
  useTouchDrag(pictureRef, () => tab === "push" && drag.current !== null && !drag.current.slider, onPushUp, classView);

  // ---------- EM-05's actions ----------

  /** A new drop at its start, not yet falling; the last one stays, dashed, to compare. */
  const newDrop = () => {
    const st = useInduction.getState().params;
    if (drop.current?.run) previousDrop.current = drop.current.run;
    const jitter = Math.random() * 2 - 1;
    const setup = trialSetup({ turns: st.dropTurns, moment: magnetById(st.dropMagnet).moment, height: st.height }, jitter);
    drop.current = { run: dropRun(setup), t: 0, done: false, recorded: false, height: st.height, paused: true };
    setDropTime(0);
    return drop.current;
  };
  const dropNow = () => {
    newDrop().paused = false;
    setDropState("falling");
  };
  const pauseDrop = () => {
    if (drop.current) drop.current.paused = true;
    setDropState("paused");
  };
  const carryOn = () => {
    if (drop.current) drop.current.paused = false;
    setDropState("falling");
  };
  const resetDrop = () => {
    drop.current = null;
    setDropTime(0);
    setDropState("ready");
  };
  /** Pause the drop at a chosen moment (the step buttons, the slider): before it is dropped, it is let go there. */
  const goToDrop = (t: number) => {
    const d = drop.current ?? newDrop();
    d.t = Math.min(d.run.end, Math.max(0, t));
    d.paused = true;
    if (d.t >= d.run.end) d.done = true;
    setDropTime(d.t);
    setDropState(d.t >= d.run.end ? "done" : "paused");
  };
  const stepDrop = (dir: 1 | -1) => {
    const d = drop.current;
    if (!d && dir < 0) return;
    const step = useInduction.getState().params.step;
    goToDrop(d ? stepTime(d.t, step, dir, d.run.end) : step);
  };
  // The arrow keys step the drop too, unless a field, a list or a slider has them.
  useStepKeys(stepDrop, tab === "drop");
  /** How far the time slider reaches before there is a drop: this set-up's. */
  const plannedEnd = useMemo(
    () => dropRun({ turns: p.dropTurns, moment: magnetById(p.dropMagnet).moment, height: p.height }).end,
    [p.dropTurns, p.dropMagnet, p.height],
  );
  const recordPeak = () => {
    const d = drop.current;
    if (!d || !d.done || d.recorded) return;
    const st = useInduction.getState().params;
    // Marked first, so Record is greyed out when the table redraws.
    d.recorded = true;
    s.addTrial({ turns: st.dropTurns, peak: Math.abs(d.run.first.emf), magnetId: st.dropMagnet, height: d.height });
  };
  // A new coil, magnet or height: the next drop starts from the top (a finished one stays, dashed).
  useEffect(() => {
    if (drop.current?.paused) {
      if (drop.current.done) previousDrop.current = drop.current.run;
      drop.current = null;
      setDropTime(0);
      setDropState("ready");
    }
  }, [p.dropTurns, p.dropMagnet, p.height]);

  // ---------- EM-06's actions ----------

  const toggleSwitch = () => {
    const R = ring.current;
    if (useInduction.getState().params.supply !== "dc") return;
    R.from = R.current;
    R.closed = !R.closed;
    R.since = 0;
    setClosed(R.closed);
    if (ringEpisode.current) {
      useInduction.getState().logRing({ action: ringEpisode.current.action, peak: ringEpisode.current.peak });
    }
    // The emf is greatest just as the switch moves, before the next picture: taken here, the peak doesn't depend on the computer's speed.
    R.emf = secondaryEmf(dcCurrentRate(R.closed, 0, R.from));
    ringTrace.current.push([R.clock, R.current, R.emf]);
    ringEpisode.current = { action: R.closed ? "Switch closed" : "Switch opened", left: 0.8, peak: R.emf };
  };
  const holdClosed = () => {
    if (!ring.current.closed || ringEpisode.current) return;
    ringEpisode.current = { action: "Switch held closed", left: 1.2, peak: 0 };
  };
  const setSupply = (supply: "dc" | "ac") => {
    const R = ring.current;
    s.setParams({ supply });
    R.closed = false;
    R.from = 0;
    R.since = 100;
    R.clock = 0;
    ringTrace.current = [];
    setClosed(false);
    ringEpisode.current = supply === "ac" ? { action: "First coil connected to an AC supply instead", left: 2.5, peak: 0 } : null;
  };
  const onRingClick = (ev: ReactMouseEvent<HTMLCanvasElement>) => {
    const rect = ev.currentTarget.getBoundingClientRect();
    const sx = ((ev.clientX - rect.left) / rect.width) * (phone ? SMALL_RING_W : RING_W);
    const sy = ((ev.clientY - rect.top) / rect.height) * (phone ? SMALL_RING_H : RING_H);
    if (overSwitch(sx, sy, phone)) toggleSwitch();
  };

  // ---------- class view, saving ----------

  const openClassView = () => {
    setClassView(true);
    void enterFullscreen();
  };
  const closeClassView = useCallback(() => {
    setClassView(false);
    void restoreWindow();
  }, []);
  useEffect(() => () => void (classViewRef.current && restoreWindow()), []);

  const save = async (what: "picture" | "graph" | "results") => {
    setBusy(true);
    setStatus("Saving…");
    try {
      const st = useInduction.getState();
      const lk: Look = { screen: false, question: st.question };
      let name: string;
      let canvas: HTMLCanvasElement;
      if (st.tab === "push") {
        const P = push.current;
        const range = st.params.pushRange;
        const [W, H] = what === "picture" ? [PUSH_W, PUSH_H] : [TRACE_W, TRACE_H];
        const out = printCanvas(W, H, mm(PRINT_MM_PER_UNIT));
        canvas = out.canvas;
        if (what === "picture")
          drawPush(
            out.ctx,
            { x: P.x, v: P.v, pole: st.params.pole, strength: st.params.pushMagnet, turns: st.params.pushTurns, emf: P.emf, fullScale: range, needle: P.needle, charge: charge.current },
            lk,
          );
        else drawLiveTrace(out.ctx, pushTrace.current, P.clock, range, lk, { unit: "mV" });
        name = what === "picture" ? "magnet_and_coil.png" : "induced_emf_graph.png";
      } else if (st.tab === "drop") {
        const d = drop.current;
        const [W, H] = what === "picture" ? [DROP_W, DROP_H] : what === "graph" ? [DROP_GRAPH_W, DROP_GRAPH_H] : [RESULTS_W, RESULTS_H];
        const out = printCanvas(W, H, mm(PRINT_MM_PER_UNIT));
        canvas = out.canvas;
        if (what === "picture") {
          const z = d ? dropZ({ height: d.height }, Math.min(d.t, d.run.end)) : dropZ({ height: st.params.height }, 0);
          drawDrop(out.ctx, { turns: st.params.dropTurns, height: d ? d.height : st.params.height, z, emf: 0 }, lk);
        } else if (what === "graph") drawDropGraph(out.ctx, d?.run ?? null, d ? d.t : 0, previousDrop.current, lk, dropSpan());
        else drawResults(out.ctx, st.trials, lk);
        name = what === "picture" ? `magnet_drop_${st.params.dropTurns}_turns.png` : what === "graph" ? `drop_emf_${st.params.dropTurns}_turns.png` : "peak_emf_against_N.png";
      } else {
        const R = ring.current;
        const [W, H] = what === "picture" ? [RING_W, RING_H] : [TRACE_W, TRACE_H * 2 - 40];
        const out = printCanvas(W, H, mm(PRINT_MM_PER_UNIT));
        canvas = out.canvas;
        if (what === "picture") drawRing(out.ctx, { supply: st.params.supply, closed: R.closed, current: R.current, maxCurrent: RING.current, emf: R.emf, fullScale: RING_FULL, needle: R.needle }, lk);
        else {
          drawLiveTrace(out.ctx, ringTrace.current.map(([t, i]) => [t, i]), R.clock, RING.current * 1.25, lk, { unit: "V", label: "I in the primary (A)", top: 30, height: 170 });
          drawLiveTrace(out.ctx, ringTrace.current.map(([t, , e]) => [t, e]), R.clock, RING_FULL, lk, { unit: "V", label: "emf in the secondary (V)", top: 270, height: 170 });
        }
        name = what === "picture" ? "mutual_induction.png" : "mutual_induction_graphs.png";
      }
      const bytes = await canvasToPng(canvas);
      const outcome = await savePluginFile({ name, extension: "png", label: "PNG image", bytes });
      setStatus(outcome.message);
      if (outcome.ok) showToast(`Saved ${name}`);
    } catch (err) {
      console.error("Induction picture save failed", err);
      setStatus(`Could not save the picture: ${err}`);
    } finally {
      setBusy(false);
    }
  };

  // ---------- panels ----------

  const questionButton = (
    <button onClick={() => s.setQuestion(!q)}>
      <Icon name={q ? "visibility" : "quiz"} size={20} /> {q ? "Show the answers" : "Question mode"}
    </button>
  );

  const tabs = (
    <div className="sim-seg">
      <Segmented<Tab>
        small
        label="Which practical"
        options={[
          { value: "push", label: "Magnet & coil" },
          { value: "drop", label: "Drop" },
          { value: "ring", label: "Mutual" },
        ]}
        value={tab}
        onChange={(v) => s.setTab(v)}
      />
    </div>
  );

  const topPanel = (
    <div className="panel">
      {tabs}
      <div className="row sim-row">
        {questionButton}
        <button onClick={openClassView} title="Teacher mode: the practical and its graph big, with the readouts and controls beside them">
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
        {tab === "drop" && (
          <button className="small" disabled={busy} onClick={() => void save("results")}>
            <Icon name="save" size={18} /> Save the results graph…
          </button>
        )}
      </div>
      {status && <div className="sim-status muted">{status}</div>}
    </div>
  );

  // One definition of the push buttons, for the panel and the teacher bar.
  const pushButtons = (
    <>
      <button className="primary" disabled={moving || pushIn} onClick={() => startMove("push")}>
        Push it in
      </button>
      <button className="primary" disabled={moving || pushOut} onClick={() => startMove("pull")}>
        Pull it out
      </button>
      <button
        disabled={!moving}
        onClick={stopMagnet}
        title="Stop the magnet where it is: the emf drops to zero at once, and the move is logged as stopped part-way. Only while a push or pull is running."
      >
        <Icon name="pause" size={20} /> Stop the magnet
      </button>
    </>
  );

  const strengthStops = [
    { value: "weak", label: "Weak" },
    { value: "standard", label: "Medium" },
    { value: "strong", label: "Strong" },
  ];
  const turnStops = PUSH_TURNS.map((n) => ({ value: n, label: formatNumber(n, 0) }));
  const polePicker = (
    <Segmented<"N" | "S">
      small
      label="Pole facing the coil"
      options={[
        { value: "N", label: "N-pole facing the coil" },
        { value: "S", label: "S-pole facing" },
      ]}
      value={p.pole}
      onChange={(v) => s.setParams({ pole: v })}
    />
  );
  /**
   * The pole, the magnet's strength, the coil's turns and the galvanometer's range: the same in both views,
   * in one column with the same gap between every control.
   */
  const pushSettings = (
    <div className="em-push-settings">
      <div className="sim-seg">{polePicker}</div>
      <SnapSlider label="Magnet strength" stops={strengthStops} value={p.pushMagnet} affects={["linkage", "emf"]} onChange={(v) => s.setParams({ pushMagnet: v })} />
      <SnapSlider label="Turns on the coil" stops={turnStops} value={p.pushTurns} affects={["linkage", "emf"]} onChange={(v) => s.setParams({ pushTurns: v })} />
      <div className="em-range">
        <div className="em-snap-head">
          <span className="em-snap-label">Galvanometer range</span>
        </div>
        <Segmented<number>
          small
          label="Galvanometer range"
          options={PUSH_RANGES.map((v) => ({ value: v, label: `${formatNumber(v * 1000, 0)} mV` }))}
          value={p.pushRange}
          onChange={(v) => s.setParams({ pushRange: v })}
        />
      </div>
    </div>
  );

  /** The position slider under the picture: it follows the magnet, and moves it by its own drag. */
  const positionSlider = <PositionSlider onGo={onPositionGo} inputRef={posInput} valueRef={posValue} />;

  const speedPicker = (
    <Segmented<Speed>
      small
      label="How fast"
      options={[
        { value: "slow", label: "Slowly" },
        { value: "fast", label: "Fast" },
      ]}
      value={p.speed}
      onChange={(v) => s.setParams({ speed: v })}
    />
  );
  const pushControls = (
    <>
      {topPanel}
      <div className="panel">
        <h3>Move the magnet</h3>
        <p className="muted sim-note">Drag the magnet in and out of the coil, use the slider under the picture, or let the buttons move it the same way each time and log what the needle does.</p>
        <div className="row sim-row">{pushButtons}</div>
        <div className="sim-seg" style={{ marginTop: 12 }}>
          {speedPicker}
        </div>
      </div>
      <div className="panel">
        <h3>The magnet and the coil</h3>
        {pushSettings}
        <p className="muted sim-note">The 1 500 mV range is for big emfs. The ⊕ charges show the direction of conventional current, not to scale.</p>
        <p className="muted sim-note">Change one thing at a time, and compare with the same push at the same speed.</p>
      </div>
    </>
  );

  // Drop it; while it falls, Pause; paused part-way, Carry on.
  const dropButton =
    dropState === "falling" ? (
      <button onClick={pauseDrop}>
        <Icon name="pause" size={20} /> Pause
      </button>
    ) : dropState === "paused" ? (
      <button className="primary" onClick={carryOn}>
        <Icon name="play_arrow" size={20} /> Carry on
      </button>
    ) : (
      <button className="primary" onClick={dropNow}>
        <Icon name="play_arrow" size={20} /> Drop it
      </button>
    );

  const recordButton = (
    <button disabled={!drop.current?.done || drop.current.recorded || trialTable(s.trials).find((r) => r.turns === p.dropTurns)!.peaks.length >= TRIALS_PER_COIL} onClick={recordPeak}>
      <Icon name="note_add" size={20} /> Record the first peak
    </button>
  );
  const pickUpButton = (
    <button disabled={dropState === "ready"} onClick={resetDrop}>
      <Icon name="restart_alt" size={20} /> Pick it up
    </button>
  );
  const slowCheck = (
    <label className="sim-check">
      <input type="checkbox" checked={p.slow} onChange={(e) => s.setParams({ slow: e.target.checked })} />
      Slow motion (a tenth of real speed)
    </label>
  );
  const turnsPicker = (
    <Segmented<number>
      small
      label="Number of turns"
      options={DROP_TURNS.map((n) => ({ value: n, label: `${n} turns` }))}
      value={p.dropTurns}
      onChange={(v) => s.setParams({ dropTurns: v })}
    />
  );
  const magnetSelect = (
    <select className="sim-select" aria-label="Magnet" value={p.dropMagnet} onChange={(e) => s.setParams({ dropMagnet: e.target.value })}>
      {MAGNETS.map((m) => (
        <option key={m.id} value={m.id}>
          {m.name}
        </option>
      ))}
    </select>
  );

  const dropControls = (
    <>
      {topPanel}
      <div className="panel">
        <h3>Drop the magnet</h3>
        <div className="row sim-row">
          {dropButton}
          {recordButton}
          {pickUpButton}
        </div>
        {slowCheck}
        <p className="muted sim-note">Each drop is a little different, as a hand never lets go at exactly the same place: that is why there are three trials.</p>
      </div>
      <div className="panel">
        <h3>The coil, the magnet, the height</h3>
        <div className="sim-seg">{turnsPicker}</div>
        {magnetSelect}
        <NumberField
          label="Drop height above the coil"
          unit="cm"
          value={Math.round(p.height * 1000) / 10}
          min={0}
          max={30}
          step={0.5}
          decimals={1}
          slider
          onChange={(v) => s.setParams({ height: Math.round(v * 10) / 1000 })}
        />
        <p className="muted sim-note">
          The formal part: the same magnet from the same height (just above the coil), N-pole down, for 200, 400 and 800 turns. Part 2 changes the magnet; Part 3 the height.
        </p>
      </div>
    </>
  );

  const supplyPicker = (
    <Segmented<"dc" | "ac">
      small
      label="Supply"
      options={[
        { value: "dc", label: "DC with a switch" },
        { value: "ac", label: "AC" },
      ]}
      value={p.supply}
      onChange={setSupply}
    />
  );
  const switchButtons = (
    <>
      <button className="primary" onClick={toggleSwitch}>
        {closed ? "Open the switch" : "Close the switch"}
      </button>
      <button disabled={!closed} onClick={holdClosed} title="Log what the galvanometer does while the switch stays closed">
        Hold it closed
      </button>
    </>
  );

  const ringControls = (
    <>
      {topPanel}
      <div className="panel">
        <h3>The primary coil's supply</h3>
        <div className="sim-seg">{supplyPicker}</div>
        {p.supply === "dc" ? (
          <div className="row sim-row">{switchButtons}</div>
        ) : (
          <>
            <NumberField
              label="Frequency"
              unit="Hz"
              value={p.frequency}
              min={0.2}
              max={2}
              step={0.1}
              decimals={1}
              slider
              onChange={(v) => s.setParams({ frequency: Math.round(v * 10) / 10 })}
            />
            <p className="muted sim-note">Slowed right down so the needle can follow it. At 50 Hz a galvanometer's needle can't swing fast enough: it just quivers about zero.</p>
          </>
        )}
        <p className="muted sim-note">Tap the switch in the picture, or use the button.</p>
      </div>
    </>
  );

  // ---------- the notes ----------

  const logTable = (log: Observation[], fullScale: number, none: number, unit: (v: number) => string, clear: () => void) =>
    log.length ? (
      <>
        <div className="table-scroll">
          <table className="data em-log">
            <thead>
              <tr>
                <th>Action</th>
                <th>Deflection</th>
                {!q && <th className="em-num">Largest emf</th>}
              </tr>
            </thead>
            <tbody>
              {log.map((o, i) => (
                <tr key={i}>
                  <td>{o.action}</td>
                  <td>
                    {q
                      ? "?"
                      : deflectionText(o.peak, o.fullScale ?? fullScale, none) + (o.fullScale === PUSH_RANGES[1] ? ` (${formatNumber(PUSH_RANGES[1] * 1000, 0)} mV range)` : "")}
                  </td>
                  {!q && <td className="em-num">{Math.abs(o.peak) < none ? "—" : unit(o.peak)}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <button className="small" style={{ marginTop: 8 }} onClick={clear}>
          Clear the table
        </button>
      </>
    ) : (
      <p className="muted sim-hidden">Each action is logged here, as in the practical book's table.</p>
    );

  const lastPush = s.pushLog[s.pushLog.length - 1];
  const pushExplain = (o: Observation | undefined): string | null => {
    if (!o) return null;
    if (Math.abs(o.peak) < PUSH_NONE)
      return "The magnet is not moving relative to the coil, so the flux through the coil is not changing: no emf is induced and the needle stays at zero — even with the magnet inside the coil.";
    const inward = /pushed into/.test(o.action);
    const pole = /^S-pole/.test(o.action) ? "S" : "N";
    const other = pole === "N" ? "S" : "N";
    return inward
      ? `As the ${pole}-pole approaches, the flux through the coil increases, so an emf is induced (Faraday's law) and a current flows. By Lenz's law the current opposes the change: the end of the coil facing the magnet becomes an ${pole}-pole, repelling the magnet as it comes in.`
      : `As the ${pole}-pole moves away, the flux through the coil decreases, so an emf is induced the other way. By Lenz's law the end of the coil facing the magnet becomes an ${other}-pole, attracting the magnet — opposing it leaving.`;
  };

  const pushNotes = (
    <>
      <h3>What the galvanometer did</h3>
      {logTable(s.pushLog, PUSH_RANGES[0], PUSH_NONE, mV, s.clearPushLog)}
      {!q && lastPush && (
        <>
          <h3 style={{ marginTop: 14 }}>Why — {lastPush.action}</h3>
          <p className="sim-now em-explain">{pushExplain(lastPush)}</p>
        </>
      )}
      <h3 style={{ marginTop: 14 }}>Exam points</h3>
      <dl className="sim-steps">
        <dt>When</dt>
        <dd>A current is induced only while the flux through the coil changes: while the magnet or the coil moves. Still — apart or inside — there is none.</dd>
        <dt>Direction</dt>
        <dd>In and out give opposite deflections; so do the N- and S-poles. Lenz's law: the induced current flows in a direction so as to set up a magnetic field to oppose the change in magnetic flux.</dd>
        <dt>Size</dt>
        <dd>Faraday's law: the emf induced is directly proportional to the rate of change of magnetic flux (flux linkage). Faster, a stronger magnet or more turns: a bigger emf.</dd>
        <dt>Energy</dt>
        <dd>The induced pole always pushes back on the magnet, so work must be done to move it: that work becomes the electrical energy.</dd>
      </dl>
    </>
  );

  const table = trialTable(s.trials);
  const fair = fairTest(s.trials);
  const averages = table.filter((r) => r.average !== null).map((r): [number, number] => [r.turns, r.average!]);
  const gradient = gradientThroughOrigin(averages);
  const d = drop.current;

  const dropNotes = (
    <>
      <h3>Results</h3>
      <div className="table-scroll">
        <table className="data em-trials">
          <thead>
            <tr>
              <th>Number of turns, N</th>
              <th className="em-num">Trial 1 (V)</th>
              <th className="em-num">Trial 2 (V)</th>
              <th className="em-num">Trial 3 (V)</th>
              <th className="em-num">Average peak emf (V)</th>
            </tr>
          </thead>
          <tbody>
            {table.map((r) => (
              <tr key={r.turns} className={r.turns === p.dropTurns ? "em-current" : ""}>
                <td>{formatNumber(r.turns, 0)}</td>
                {[0, 1, 2].map((i) => (
                  <td key={i} className="em-num">
                    {r.peaks[i] !== undefined ? formatFixed(r.peaks[i], 2) : ""}
                  </td>
                ))}
                <td className="em-num">
                  <b>{r.average !== null ? formatFixed(r.average, 2) : ""}</b>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {s.trials.length > 0 && (
        <div className="row sim-row">
          <button className="small" onClick={s.removeLastTrial}>
            Remove the last trial
          </button>
          <button className="small" onClick={s.clearTrials}>
            Clear the results
          </button>
        </div>
      )}
      {!fair && <p className="sim-warn">Not a fair test: the magnet or the drop height changed between trials. Only N may change.</p>}
      {!q && (
        <>
          <h3 style={{ marginTop: 14 }}>The analysis</h3>
          <dl className="sim-steps">
            {d?.done && (
              <>
                <dt>This drop</dt>
                <dd>
                  First peak {volts(d.run.first.emf)} at t = {formatFixed(d.run.first.t, 3)} s, as the magnet enters; second peak {volts(d.run.second.emf)} at{" "}
                  {formatFixed(d.run.second.t, 3)} s, as it leaves.
                </dd>
              </>
            )}
            <dt>Two peaks</dt>
            <dd>
              Entering, the flux through the coil increases; leaving, it decreases — so the emf reverses: two peaks of opposite sign. With the magnet in the middle the flux is
              at its greatest and, for a moment, not changing: the emf passes through zero.
            </dd>
            <dt>The second is larger</dt>
            <dd>The magnet is still accelerating: it leaves the coil faster than it entered, so the flux changes faster and the emf is bigger.</dd>
            <dt>The graph</dt>
            <dd>
              {dropGraphText(fair, gradient, averages.length)}
            </dd>
            <dt>Parts 2 and 3</dt>
            <dd>
              A stronger magnet gives a greater change in flux in the same time; a higher drop makes the magnet move faster through the coil, so the same change in flux
              happens in less time. Either way ΔΦ/Δt is larger, so (Faraday's law) the emf is larger.
            </dd>
            <dt>Faraday's law</dt>
            <dd>The emf induced is directly proportional to the rate of change of magnetic flux (flux linkage): emf = −N ΔΦ/Δt.</dd>
            <dt>Variables</dt>
            <dd>
              Independent: the number of turns, N. Dependent: the peak emf. Controlled: the magnet, the drop height (and so the speed), the pole facing down, the coil's
              size.
            </dd>
          </dl>
        </>
      )}
    </>
  );

  const ringExplain = (o: Observation | undefined): string | null => (o ? ringExplanation(o.action) : null);
  const lastRing = s.ringLog[s.ringLog.length - 1];

  const ringNotes = (
    <>
      <h3>What the galvanometer did</h3>
      {logTable(s.ringLog, RING_FULL, RING_NONE, volts, s.clearRingLog)}
      {!q && lastRing && (
        <>
          <h3 style={{ marginTop: 14 }}>Why — {lastRing.action}</h3>
          <p className="sim-now em-explain">{ringExplain(lastRing)}</p>
        </>
      )}
      <h3 style={{ marginTop: 14 }}>Exam points</h3>
      <dl className="sim-steps">
        <dt>Only on a change</dt>
        <dd>An emf is induced in the secondary only while the flux through it changes: as the switch closes or opens, never while it is held.</dd>
        <dt>The iron</dt>
        <dd>The soft-iron ring links the coils: it carries the primary's flux through the secondary.</dd>
        <dt>Transformers</dt>
        <dd>A transformer works with AC because the current, and so the flux, changes all the time. Steady DC gives no changing flux and no emf.</dd>
      </dl>
    </>
  );

  // ---------- readouts ----------

  const P = push.current;
  const R = ring.current;
  const hidden = "?";
  const pushReadouts = (
    <div className="sim-readouts">
      <div className="sim-readout">
        <span className="sim-readout-label">Magnet's speed</span>
        <span className="sim-readout-value">{formatFixed(Math.abs(P.v), 2)} m·s⁻¹</span>
      </div>
      <div className="sim-readout">
        <span className="sim-readout-label">Flux linkage NΦ</span>
        <span className="sim-readout-value">{q ? hidden : `${formatFixed(linkage(P.x, pushMoment(), currentCoil()) * 1000, 2)} mWb`}</span>
      </div>
      <div className="sim-readout">
        <span className="sim-readout-label">Induced emf</span>
        <span className="sim-readout-value">{q ? hidden : mV(P.emf)}</span>
      </div>
    </div>
  );

  const dropReadouts = (
    <div className="sim-readouts">
      <div className="sim-readout">
        <span className="sim-readout-label">Time</span>
        <span className="sim-readout-value">{formatFixed(dropTime, 3)} s</span>
      </div>
      <div className="sim-readout">
        <span className="sim-readout-label">Coil</span>
        <span className="sim-readout-value">{formatNumber(p.dropTurns, 0)} turns</span>
      </div>
      <div className="sim-readout">
        <span className="sim-readout-label">First peak</span>
        <span className="sim-readout-value">{q || !d?.done ? hidden : volts(Math.abs(d.run.first.emf))}</span>
      </div>
      <div className="sim-readout">
        <span className="sim-readout-label">Second peak</span>
        <span className="sim-readout-value">{q || !d?.done ? hidden : volts(Math.abs(d.run.second.emf))}</span>
      </div>
    </div>
  );

  const ringReadouts = (
    <div className="sim-readouts">
      <div className="sim-readout">
        <span className="sim-readout-label">Current in the primary</span>
        <span className="sim-readout-value">{formatFixed(Math.abs(R.current) < 0.005 ? 0 : R.current, 2).replace(/^-/, "−")} A</span>
      </div>
      <div className="sim-readout">
        <span className="sim-readout-label">emf in the secondary</span>
        <span className="sim-readout-value">{q ? hidden : volts(R.emf)}</span>
      </div>
    </div>
  );

  const pictureCanvas = (
    <canvas
      ref={pictureRef}
      className="sim-canvas sim-picture"
      role="img"
      aria-label={tab === "push" ? "A bar magnet and a coil joined to a centre-zero galvanometer" : tab === "drop" ? "A magnet dropped through a coil on a stand" : "Two coils on an iron ring"}
      onPointerDown={tab === "push" ? onPushDown : undefined}
      onPointerMove={tab === "push" ? onPushMove : undefined}
      onPointerUp={tab === "push" ? onPushUp : undefined}
      onPointerCancel={tab === "push" ? onPushUp : undefined}
      onClick={tab === "ring" ? onRingClick : undefined}
      style={{ cursor: tab === "drop" ? "default" : "pointer" }}
    />
  );
  const graphCanvas = (
    <canvas ref={graphRef} className="sim-canvas" role="img" aria-label={tab === "ring" ? "The current in the primary and the emf in the secondary against time" : "The induced emf against time"} />
  );
  const resultsCanvas = <canvas ref={resultsRef} className="sim-canvas" role="img" aria-label="Average peak emf against the number of turns" />;
  const timeStrip = (
    <TimeControls t={dropTime} end={d ? d.run.end : plannedEnd} step={p.step} onStep={stepDrop} onGo={goToDrop} onStepSize={(v) => s.setParams({ step: v })} />
  );

  if (classView) {
    // The number, then its unit smaller.
    const big = (text: string): ReactNode => {
      const at = text.lastIndexOf(" ");
      return at < 0 ? text : <>{text.slice(0, at)} <small>{text.slice(at + 1)}</small></>;
    };
    let readoutList: TeacherReadout[];
    let line: string | null;
    let bar: ReactNode;
    let controls: ReactNode;
    if (tab === "push") {
      readoutList = [
        { id: "speed", label: "Magnet's speed", value: <>{formatFixed(Math.abs(P.v), 2)} <small>m·s⁻¹</small></> },
        { id: "linkage", label: "Flux linkage NΦ", value: q ? hidden : <>{formatFixed(linkage(P.x, pushMoment(), currentCoil()) * 1000, 2)} <small>mWb</small></> },
        { id: "emf", label: "Induced emf", value: q ? hidden : big(mV(P.emf)) },
      ];
      // A scripted move that is running explains itself from its first frame (its real peak is still 0 then,
      // so the peak is floored at PUSH_NONE to avoid the "not moving" text). Then a hand movement, then the last logged move.
      const running: Observation | null =
        script.current && pushEpisode.current
          ? {
              action: pushEpisode.current.action,
              peak: Math.abs(pushEpisode.current.peak) < PUSH_NONE ? PUSH_NONE : pushEpisode.current.peak,
            }
          : null;
      line = pushExplain(running ?? handMove.current ?? lastPush) ?? "Push the magnet in, pull it out, or slide it yourself, and watch the needle.";
      bar = <>{pushButtons}</>;
      controls = (
        <>
          <div className="em-tm-seg">{speedPicker}</div>
          {pushSettings}
        </>
      );
    } else if (tab === "drop") {
      const mid = d ? (d.run.first.t + d.run.second.t) / 2 : 0;
      readoutList = [
        { id: "time", label: "Time", value: <>{formatFixed(dropTime, 3)} <small>s</small></> },
        { id: "coil", label: "Coil", value: <>{formatNumber(p.dropTurns, 0)} <small>turns</small></> },
        { id: "first", label: "First peak", value: q || !d?.done ? hidden : big(volts(Math.abs(d.run.first.emf))) },
        { id: "second", label: "Second peak", value: q || !d?.done ? hidden : big(volts(Math.abs(d.run.second.emf))) },
      ];
      line = !d || d.t <= 0
        ? "Ready: drop the magnet, N-pole down, and watch the emf as it falls through the coil."
        : d.t >= d.run.end
          ? `Two peaks of opposite sign: ${volts(Math.abs(d.run.first.emf))} as it enters, ${volts(Math.abs(d.run.second.emf))} as it leaves — larger, because it is moving faster.`
          : d.t < mid
            ? "Entering the coil: the flux through it increases, so an emf is induced (Faraday's law)."
            : "Leaving the coil: the flux decreases, so the emf reverses — and the peak is larger, as the magnet is moving faster.";
      bar = (
        <>
          {dropButton}
          {recordButton}
          {pickUpButton}
        </>
      );
      controls = (
        <>
          <div className="em-tm-label">Beside the stand</div>
          <div className="em-tm-seg">
            <Segmented<"drop" | "results">
              small
              label="Beside the stand"
              options={[
                { value: "drop", label: "This drop's emf" },
                { value: "results", label: "Peak emf against N" },
              ]}
              value={dropGraph}
              onChange={setDropGraph}
            />
          </div>
          <div className="em-tm-seg">{turnsPicker}</div>
          {magnetSelect}
          <TeacherSlider
            label="Drop height above the coil"
            unit="cm"
            value={Math.round(p.height * 1000) / 10}
            min={0}
            max={30}
            step={0.5}
            decimals={1}
            affects={[]}
            onChange={(v) => s.setParams({ height: Math.round(v * 10) / 1000 })}
          />
          {slowCheck}
        </>
      );
    } else {
      readoutList = [
        { id: "current", label: "Current in the primary", value: <>{formatFixed(Math.abs(R.current) < 0.005 ? 0 : R.current, 2).replace(/^-/, "−")} <small>A</small></> },
        { id: "emf", label: "emf in the secondary", value: q ? hidden : big(volts(R.emf)) },
      ];
      line =
        p.supply === "ac"
          ? ringExplain({ action: "AC", peak: 0 })
          : lastRing && !/AC supply/.test(lastRing.action)
            ? ringExplain(lastRing)
            : "Close the switch, and watch the galvanometer on the second coil.";
      bar = p.supply === "dc" ? switchButtons : null;
      controls = (
        <>
          <div className="em-tm-seg">{supplyPicker}</div>
          {p.supply === "ac" && (
            <TeacherSlider label="Frequency" unit="Hz" value={p.frequency} min={0.2} max={2} step={0.1} decimals={1} affects={["current", "emf"]} onChange={(v) => s.setParams({ frequency: Math.round(v * 10) / 10 })} />
          )}
        </>
      );
    }
    return (
      <TeacherMode
        tool="faradays-law"
        title="Faraday's Law"
        picture={
          <div className={`em-tm em-tm-${tab}`}>
            <div className="em-tm-box em-tm-picture">{pictureCanvas}</div>
            <div className={`em-tm-box em-tm-graph${tab === "drop" && dropGraph === "results" ? " em-tm-results" : ""}`}>{tab === "drop" && dropGraph === "results" ? resultsCanvas : graphCanvas}</div>
          </div>
        }
        readouts={readoutList}
        now={q ? null : line}
        onClose={closeClassView}
        under={tab === "drop" ? timeStrip : tab === "push" ? positionSlider : undefined}
        bar={
          <>
            {bar}
            {questionButton}
          </>
        }
        controls={
          <>
            <div className="em-tm-seg">{tabs}</div>
            {controls}
          </>
        }
      />
    );
  }

  return (
    <div className="sim-tool induction">
      <div className="sim-controls">{tab === "push" ? pushControls : tab === "drop" ? dropControls : ringControls}</div>
      <div className="sim-main">
        <div className={`sim-board em-board-${tab}`}>
          <div className="sim-canvas-box">{pictureCanvas}</div>
          {tab === "push" && positionSlider}
          {tab === "push" && pushReadouts}
          {tab === "ring" && ringReadouts}
          <div className="sim-canvas-box">{graphCanvas}</div>
          {tab === "drop" && timeStrip}
          {tab === "drop" && dropReadouts}
        </div>
        {tab === "drop" && (
          <div className="panel sim-notes">
            <h3>Average peak emf against N</h3>
            <div className="sim-canvas-box">{resultsCanvas}</div>
          </div>
        )}
        <div className="panel sim-notes">{tab === "push" ? pushNotes : tab === "drop" ? dropNotes : ringNotes}</div>
      </div>
    </div>
  );
}
