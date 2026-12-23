// Refraction and TIR, for G11 optics: Snell's law at a boundary, the critical
// angle and total internal reflection; the semicircular block practical,
// with readings and the sin–sin graph that gives n; an optical fibre; and a
// prism splitting white light into colours. Aim the ray by dragging it.

import { Fragment, PointerEvent, ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { useAppPick } from "../../store/appStore";
import { savePluginFile } from "../host";
import { canvasToPng, mm } from "../png";
import { formatFixed, formatNumber } from "../numbers";
import { enterFullscreen, restoreWindow } from "../../lib/teachingWindow";
import Icon from "../../components/Icon";
import Segmented from "../../components/Segmented";
import { isNarrow, printCanvas, sizeCanvas } from "../shared/canvas";
import { usePhone } from "../shared/usePhone";
import { Memo, MemoStep, NumberField, Sub } from "../shared/SimControls";
import TeacherMode, { TeacherReadout, TeacherSlider } from "../shared/TeacherMode";
import { keep } from "../shared/useKept";
import { useTouchDrag } from "../shared/useTouchDrag";
import { BlockWay, COLOURS, MEDIA, SETUPS, Setup, blockAngles, blockGradient, blockMemo, criticalAngle, fibreMemo, fibreOf, flatMemo, mediumById, prismMemo, reflectance, snell } from "./optics";
import { APP_H, APP_W, GRAPH_H, GRAPH_W, Look, SMALL_APP_H, SMALL_APP_W, SMALL_GRAPH_H, SMALL_GRAPH_W, SMALL_H, SMALL_W, aimAt, drawGraph, drawScene, graphTitle, onRay, prismDeviations, prismDrawnTir } from "./drawing";
import { FlatGraph, LIMITS, MAX_READINGS, RefractionParams, useRefraction } from "./refractionStore";
import "../shared/sim-controls.css";
import "./refraction.css";

const PRINT_MM_PER_UNIT = 0.15;
const deg = (x: number | null, d = 1) => (x === null ? "—" : `${formatNumber(x, d)}°`);
/** A deviation as its readout shows it: the spread is worked out from these, so that the three agree. */
const shown = (x: number) => Math.round(x * 10) / 10;

const POINTS: Record<Setup, Array<[string, string]>> = {
  flat: [
    ["Refraction", "Light changes direction as it crosses into a medium where its speed is different. The refractive index n = c/v."],
    ["Snell's law", "n_1 sin θ_1 = n_2 sin θ_2, with both angles measured from the normal."],
    ["Towards or away", "Into an optically denser medium (larger n) light bends towards the normal; into a less dense one, away from it."],
    ["The critical angle", "The angle of incidence in the denser medium for which the angle of refraction is 90°: sin θ_c = n_2/n_1."],
    ["Total internal reflection", "When light in the denser medium meets the boundary at more than the critical angle, all of it reflects."],
  ],
  block: [
    ["The practical", "A ray aimed at the centre of a semicircular block crosses the curved side along a radius, so it bends only at the flat face."],
    ["The graph", "sin θ in the air against sin θ in the glass is a straight line through the origin; its gradient is the glass's refractive index."],
    ["The critical angle", "Send the light in through the curved side and increase the angle: at θ_c the refracted ray skims the flat face; beyond it, TIR."],
  ],
  fibre: [
    ["An optical fibre", "A thin glass core inside a cladding with a smaller refractive index."],
    ["Kept in", "Light meets the core's wall at more than the critical angle, so it is totally internally reflected again and again along the fibre."],
    ["Uses", "Endoscopes to see inside the body, and fast, low-loss communication: the internet's long-distance cables."],
  ],
  prism: [
    ["Dispersion", "White light is a mixture of colours. Glass's refractive index is slightly larger for shorter wavelengths, so violet bends more than red."],
    ["The spectrum", "A prism bends each colour by a different amount at both faces, so white light leaves it spread into a spectrum: red, orange, yellow, green, blue, indigo, violet."],
  ],
};

const ASK: Record<Setup, Array<[string, string]>> = {
  flat: [
    ["Why does light bend towards the normal going from air into glass?", "It slows down in the glass (n is larger), so the part of the wavefront that enters first falls behind: the ray bends towards the normal."],
    ["Light goes from air into water. Can it be totally internally reflected?", "No: TIR only happens going into a less dense medium (smaller n). Into water the light always refracts."],
    ["What happens at exactly the critical angle?", "The refracted ray travels along the boundary, at 90° to the normal."],
  ],
  block: [
    ["Why aim the ray at the centre of the block?", "So it crosses the curved surface along a radius, at 0° to the normal, and doesn't bend there."],
    ["Why plot sin θ(air) against sin θ(glass)?", "Snell's law makes it a straight line through the origin, and its gradient is the refractive index."],
  ],
  fibre: [
    ["Why must the cladding's refractive index be smaller than the core's?", "TIR only happens going into a less dense medium; without that, the light would refract out of the core."],
    ["Why does light entering at a steep angle leak out?", "It meets the wall at less than the critical angle, so it refracts out instead of reflecting."],
  ],
  prism: [
    ["Which colour is deviated most, and why?", "Violet: it has the shortest wavelength, so glass's refractive index is largest for it and it bends most."],
    ["Why doesn't a parallel-sided glass block make a spectrum?", "The colours bend apart going in, but bend back by the same amounts coming out, leaving parallel: they overlap again as white."],
  ],
};

export default function Refraction() {
  const { showToast } = useAppPick("showToast");
  const st = useRefraction();
  const { params: p, options: o, readings } = st;
  const q = o.question;
  useEffect(() => keep("refraction", "practical", { blockN: p.blockN, readings }), [p.blockN, readings]);

  const [classView, setClassView] = useState(false);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const sceneRef = useRef<HTMLCanvasElement | null>(null);
  const graphRef = useRef<HTMLCanvasElement | null>(null);
  const classViewRef = useRef(classView);
  classViewRef.current = classView;
  // By the window, not the box: a box is narrow on a laptop too.
  const phone = usePhone();
  const phoneRef = useRef(phone);
  phoneRef.current = phone;
  /** While the ray is being aimed: the angles from before the press, until the finger or the mouse has moved. */
  const aiming = useRef<{ undo: { angle: number; blockAngle: number } | null } | null>(null);

  const lookOf = (screen: boolean): Look => ({ screen, question: useRefraction.getState().options.question });

  const draw = useCallback(() => {
    const s = useRefraction.getState();
    const fit = classViewRef.current;
    const look: Look = { ...lookOf(true), small: phoneRef.current };
    const [sceneW, sceneH] = look.small ? [SMALL_APP_W, SMALL_APP_H[s.params.setup]] : [APP_W, APP_H];
    const scene = sceneRef.current && sizeCanvas(sceneRef.current, sceneW, sceneH, fit);
    if (scene) drawScene(scene, s.params, look);
    const small = look.small || fit || isNarrow(graphRef.current);
    const [smallW, smallH] = look.small ? [SMALL_GRAPH_W, SMALL_GRAPH_H] : [SMALL_W, SMALL_H];
    const graph = graphRef.current && (small ? sizeCanvas(graphRef.current, smallW, smallH, fit) : sizeCanvas(graphRef.current, GRAPH_W, GRAPH_H, false));
    if (graph) drawGraph(graph, { p: s.params, o: s.options, readings: s.readings }, { ...look, values: s.options.values }, small);
  }, []);

  // Redrawn when anything changes, and when the boxes change size.
  useEffect(() => {
    draw();
  });
  useEffect(() => {
    const ro = new ResizeObserver(() => draw());
    if (sceneRef.current?.parentElement) ro.observe(sceneRef.current.parentElement);
    if (graphRef.current?.parentElement) ro.observe(graphRef.current.parentElement);
    return () => ro.disconnect();
  }, [classView, draw]);

  // ---------- aiming the ray by dragging ----------

  const aim = (e: PointerEvent<HTMLCanvasElement>) => {
    const s = useRefraction.getState().params;
    if (s.setup !== "flat" && s.setup !== "block") return false;
    const r = e.currentTarget.getBoundingClientRect();
    const a = aimAt({ setup: s.setup, way: s.way }, phoneRef.current, (e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height);
    if (a === null) return false;
    st.setParams(s.setup === "flat" ? { angle: a } : { blockAngle: a });
    return true;
  };
  const onDown = (e: PointerEvent<HTMLCanvasElement>) => {
    if (aiming.current && !e.isPrimary) return;
    const s = useRefraction.getState().params;
    const { angle, blockAngle } = s;
    const r = e.currentTarget.getBoundingClientRect();
    if (phoneRef.current && !onRay(s, (e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height)) return;
    if (aim(e)) {
      aiming.current = { undo: { angle, blockAngle } };
      e.currentTarget.setPointerCapture(e.pointerId);
    }
  };
  const onMove = (e: PointerEvent<HTMLCanvasElement>) => {
    if (aiming.current && aim(e)) aiming.current.undo = null;
  };
  const onUp = () => {
    aiming.current = null;
  };
  // Two fingers that zoom don't aim: the first one's press is taken back.
  const twoFingers = () => {
    if (aiming.current?.undo) st.setParams(aiming.current.undo);
    aiming.current = null;
  };
  useTouchDrag(sceneRef, () => aiming.current !== null, twoFingers, classView);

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
      if (what === "picture") drawScene(ctx, p, look);
      else drawGraph(ctx, { p, o, readings }, { ...look, values: o.values });
      const bytes = await canvasToPng(canvas);
      const name = `refraction_${p.setup}${what === "graph" ? "_graph" : ""}.png`;
      const outcome = await savePluginFile({ name, extension: "png", label: "PNG image", bytes });
      setStatus(outcome.message);
      if (outcome.ok) showToast(`Saved ${name}`);
    } catch (e) {
      console.error("Refraction picture save failed", e);
      setStatus(`Could not save the picture: ${e}`);
    } finally {
      setBusy(false);
    }
  };

  // ---------- what to show, set-up by set-up ----------

  const set = (patch: Partial<RefractionParams>) => st.setParams(patch);
  let readoutList: TeacherReadout[];
  let now: string;
  let steps: MemoStep[];
  if (p.setup === "flat") {
    const n1 = mediumById(p.top).n;
    const n2 = mediumById(p.bottom).n;
    const t2 = snell(n1, n2, p.angle);
    const c = criticalAngle(n1, n2);
    readoutList = [
      { id: "incidence", label: <Sub text="Angle of incidence, θ_1" />, value: deg(p.angle, 0) },
      { id: "refraction", label: <Sub text="Angle of refraction, θ_2" />, value: q ? "?" : t2 === null ? "none: TIR" : deg(t2) },
      { id: "critical", label: <Sub text="Critical angle, θ_c" />, value: q ? "?" : c === null ? "none" : deg(c) },
      { id: "reflected", label: "Light reflected", value: q ? "?" : `${formatNumber(reflectance(n1, n2, p.angle) * 100, 0)} %` },
    ];
    const speed = n2 > n1 ? "slows down" : n2 < n1 ? "speeds up" : "doesn't change speed";
    const bend = n2 > n1 ? " and bends towards the normal" : n2 < n1 ? " and bends away from the normal" : ", so it doesn't bend";
    const towards = p.angle === 0 ? `${speed} ${n1 === n2 ? "and" : "but"} goes straight on, along the normal` : `${speed}${bend}`;
    now =
      t2 === null
        ? `The light meets the boundary at ${deg(p.angle, 0)}, more than the critical angle of ${deg(c)}: none of it can get out, so all of it reflects. That is total internal reflection.`
        : `Going from ${mediumById(p.top).name.toLowerCase()} into ${mediumById(p.bottom).name.toLowerCase()}, the light ${towards}: θ_2 = ${deg(t2)}.${n1 === n2 ? "" : " A little of it reflects at the same angle as it arrived."}${c !== null ? ` Past θ_c = ${deg(c)} it would all reflect.` : ""}`;
    steps = flatMemo(n1, n2, p.angle);
  } else if (p.setup === "block") {
    const a = blockAngles(p.way, p.blockN, p.blockAngle);
    const g = blockGradient(readings);
    const c = criticalAngle(p.blockN, 1)!;
    readoutList = [
      { id: "glass", label: <Sub text="Angle in the glass, θ_{glass}" />, value: p.way === "curved" ? deg(a.glass, 0) : q ? "?" : deg(a.glass) },
      { id: "air", label: <Sub text="Angle in the air, θ_{air}" />, value: p.way === "flat" ? deg(a.air, 0) : q ? "?" : a.air === null ? "none: TIR" : deg(a.air) },
      { id: "gradient", label: "n from the graph", value: q || g === null ? (q ? "?" : "—") : formatNumber(g, 2) },
      { id: "critical", label: <Sub text="Critical angle, θ_c" />, value: q ? "?" : deg(c) },
    ];
    now =
      p.way === "flat" && p.blockAngle === 0
        ? "The ray enters the flat face at 0° and goes straight through, without bending. Read both angles off the protractor for each angle of incidence."
        : p.way === "flat"
        ? `The ray enters the flat face at ${deg(a.air, 0)} and bends towards the normal, to ${deg(a.glass)} in the glass; it leaves through the curved side along a radius, without bending. Read both angles off the protractor for each angle of incidence.`
        : a.air === null
          ? `Inside the glass the light meets the flat face at ${deg(a.glass, 0)}, more than the critical angle of ${deg(c)}: it is totally internally reflected back through the block.`
          : `Inside the glass the light meets the flat face at ${deg(a.glass, 0)} and ${p.blockAngle === 0 ? "goes straight through into the air" : `bends away from the normal into the air, at ${deg(a.air)}`}. Turn it towards ${deg(c)}, the critical angle, and the refracted ray swings round to skim the face.`;
    steps = blockMemo(p.blockN, readings);
  } else if (p.setup === "fibre") {
    const f = fibreOf(p.entry, p.core, p.cladding);
    readoutList = [
      { id: "wall", label: "Angle at the wall, θ", value: p.entry === 0 ? "—" : deg(f.wall) },
      { id: "critical", label: <Sub text="Critical angle, θ_c" />, value: q ? "?" : deg(f.critical) },
      { id: "acceptance", label: "Acceptance angle", value: q ? "?" : deg(f.acceptance) },
      { id: "light", label: "The light", value: q ? "?" : f.trapped || p.entry === 0 ? "kept in" : "leaks out" },
    ];
    now =
      p.entry === 0
        ? "The light goes straight along the axis and never meets the wall."
        : f.critical === null
        ? "The cladding isn't optically less dense than the core, so there is no critical angle: the light leaks straight out of the core."
        : f.trapped
          ? `Inside the core the light meets the wall at ${deg(f.wall)}, more than the critical angle of ${deg(f.critical)}, so it is totally internally reflected each time it hits the wall: it zigzags all the way along.`
          : `Entering at ${deg(p.entry, 0)}, the light meets the wall at only ${deg(f.wall)}, less than the critical angle of ${deg(f.critical)}: it refracts out into the cladding and is lost${snell(p.core, 1, f.wall) === null ? " (at the cladding's outer edge it is totally internally reflected, but in a real fibre the coating round it absorbs it)" : ""}. Light entering at up to ${deg(f.acceptance)} is kept in.`;
    steps = fibreMemo(p.entry, p.core, p.cladding);
  } else {
    const devs = prismDeviations(p);
    const red = devs.find((x) => x.name === "red");
    const violet = devs.find((x) => x.name === "violet");
    const one = devs.length === 1 ? devs[0] : null;
    readoutList = one
      ? [
          { id: "incidence", label: "Angle of incidence", value: deg(p.incidence, 0) },
          { id: "deviation", label: `Deviation of ${one.name}`, value: q ? "?" : deg(one.dev) },
        ]
      : [
          { id: "incidence", label: "Angle of incidence", value: deg(p.incidence, 0) },
          { id: "red", label: "Red deviated by", value: q ? "?" : deg(red?.dev ?? null) },
          { id: "violet", label: "Violet deviated by", value: q ? "?" : deg(violet?.dev ?? null) },
          { id: "spread", label: "Spread", value: q ? "?" : red?.dev != null && violet?.dev != null && red.tir === violet.tir ? deg(shown(violet.dev) - shown(red.dev)) : "—" },
        ];
    // How much is totally internally reflected: in real glass, and as drawn (the bigger spread moves the limits).
    const howMuch = (n: number) => (n === 0 ? "none" : n === devs.length ? "all" : "some");
    const real = howMuch(devs.filter((x) => x.tir).length);
    const drawn = howMuch(prismDrawnTir(p));
    const bigger = "The spread is drawn 4 times bigger than it really is, so in the picture";
    if (one)
      now =
        drawn !== real
          ? `${bigger} the ${one.name} ray ${drawn === "all" ? "is totally internally reflected at" : "leaves through"} the second face. In real glass it ${real === "all" ? "is totally internally reflected there and leaves through the bottom" : "leaves through the second face"}, deviated by ${deg(one.dev)}.`
          : real === "all"
            ? `At this angle the ${one.name} ray is totally internally reflected at the prism's second face: it leaves through the bottom, deviated by ${deg(one.dev)}.`
            : `Light of one colour isn't split: the ${one.name} ray bends at both faces and is deviated by ${deg(one.dev)}.`;
    else {
      const spectrum = `Violet is deviated most (${deg(violet?.dev ?? null)}), red least (${deg(red?.dev ?? null)}): a spectrum.`;
      const inPicture = { none: "no colour is totally internally reflected", some: "some colours are totally internally reflected at the second face and others are not", all: "all the colours are totally internally reflected at the second face" }[drawn];
      const inGlass = {
        none: `all the colours leave through the second face. ${spectrum}`,
        some: "some colours are totally internally reflected there and leave through the bottom; the others go straight out.",
        all: "all of them are totally internally reflected there: the light leaves through the bottom without a spectrum.",
      }[real];
      now =
        drawn !== real
          ? `${bigger} ${inPicture}. In real glass ${inGlass}`
          : real === "all"
            ? "At this angle all the light is totally internally reflected at the prism's second face: it leaves through the bottom without a spectrum."
            : real === "some"
              ? "At this angle some colours are totally internally reflected at the second face and leave through the bottom; the others go straight out."
              : `White light enters the prism and each colour bends by a slightly different amount, because glass's refractive index is larger for shorter wavelengths. ${spectrum}`;
    }
    steps = prismMemo(p.incidence, 1, real);
  }

  const model =
    "Refractive indices are the usual ones for yellow light (air 1,00, water 1,33, Perspex 1,49, glass 1,50, diamond 2,42). How bright the reflected ray is drawn comes from Fresnel's equations. The prism is crown glass, its refractive index from Cauchy's formula; block readings are read to the nearest degree, as off a protractor.";

  // ---------- controls ----------

  const setupPicker = <Segmented<Setup> label="The set-up" options={SETUPS.map((s) => ({ value: s.id, label: s.name }))} value={p.setup} onChange={(v) => set({ setup: v })} />;
  const questionButton = (
    <button onClick={() => st.setOptions({ question: !q })}>
      <Icon name={q ? "visibility" : "quiz"} size={20} /> {q ? "Show the answers" : "Question mode"}
    </button>
  );
  const blocked = p.setup === "block" && blockAngles(p.way, p.blockN, p.blockAngle).air === null;
  const recordButton = (
    <button className="primary" disabled={readings.length >= MAX_READINGS || blocked} onClick={st.record} title={blocked ? "No refracted ray to read: it is totally internally reflected" : "Read both angles into the table"}>
      <Icon name="add" size={20} /> Record a reading
    </button>
  );
  const mediumSelect = (which: "top" | "bottom") => (
    <label className="rf-field">
      <span>{which === "top" ? "The light starts in" : "and goes into"}</span>
      <select className="sim-select" aria-label={which === "top" ? "The light starts in" : "It goes into"} value={p[which]} onChange={(e) => set({ [which]: e.target.value })}>
        {MEDIA.map((m) => (
          <option key={m.id} value={m.id}>
            {m.name} (n = {formatFixed(m.n, 2)})
          </option>
        ))}
      </select>
    </label>
  );
  const wayPicker = (
    <Segmented<BlockWay>
      label="The light enters"
      options={[
        { value: "flat", label: "The flat face" },
        { value: "curved", label: "The curved side" },
      ]}
      value={p.way}
      onChange={(v) => set({ way: v })}
    />
  );
  const lightSelect = (
    <select className="sim-select" aria-label="The light" value={p.light} onChange={(e) => set({ light: e.target.value })}>
      <option value="white">White light</option>
      {COLOURS.map((c) => (
        <option key={c.name} value={c.name}>
          {c.name[0].toUpperCase() + c.name.slice(1)} light ({c.nm} nm)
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
  const flatGraphPicker =
    p.setup === "flat" ? (
      <Segmented<FlatGraph>
        small
        label="The graph"
        options={[
          { value: "angles", label: "θ₂ against θ₁" },
          { value: "sines", label: "sin θ₂ against sin θ₁" },
        ]}
        value={o.flatGraph}
        onChange={(v) => st.setOptions({ flatGraph: v })}
      />
    ) : undefined;

  /** The set-up's sliders: the same settings as big sliders in teacher mode, or number fields beside the options. */
  const settings = (teacher: boolean) => {
    const field = (cfg: { label: string; unit: string; value: number; min: number; max: number; step: number; decimals: number; affects: string[]; onChange: (v: number) => void }) =>
      teacher ? <TeacherSlider key={cfg.label} {...cfg} /> : <NumberField key={cfg.label} {...cfg} slider />;
    if (p.setup === "flat")
      return (
        <>
          {mediumSelect("top")}
          {mediumSelect("bottom")}
          {field({ label: "Angle of incidence", unit: "°", value: p.angle, min: 0, max: 89, step: 1, decimals: 0, affects: ["incidence", "refraction", "reflected"], onChange: (v) => set({ angle: Math.round(v) }) })}
        </>
      );
    if (p.setup === "block")
      return (
        <>
          {wayPicker}
          {field({ label: p.way === "flat" ? "Angle in the air" : "Angle in the glass", unit: "°", value: p.blockAngle, min: 0, max: 89, step: 1, decimals: 0, affects: ["glass", "air"], onChange: (v) => set({ blockAngle: Math.round(v) }) })}
          {field({ label: "The block's refractive index", unit: "", value: p.blockN, min: LIMITS.blockN[0], max: LIMITS.blockN[1], step: 0.01, decimals: 2, affects: ["glass", "air", "critical"], onChange: (v) => set({ blockN: v }) })}
        </>
      );
    if (p.setup === "fibre")
      return (
        <>
          {field({ label: "Entry angle", unit: "°", value: p.entry, min: 0, max: 80, step: 1, decimals: 0, affects: ["wall", "light"], onChange: (v) => set({ entry: Math.round(v) }) })}
          {field({ label: "The core's n", unit: "", value: p.core, min: LIMITS.core[0], max: LIMITS.core[1], step: 0.01, decimals: 2, affects: ["wall", "critical", "acceptance", "light"], onChange: (v) => set({ core: v }) })}
          {field({ label: "The cladding's n", unit: "", value: p.cladding, min: LIMITS.cladding[0], max: LIMITS.cladding[1], step: 0.01, decimals: 2, affects: ["critical", "acceptance", "light"], onChange: (v) => set({ cladding: v }) })}
        </>
      );
    return (
      <>
        {lightSelect}
        {field({ label: "Angle of incidence", unit: "°", value: p.incidence, min: LIMITS.incidence[0], max: LIMITS.incidence[1], step: 1, decimals: 0, affects: ["incidence", "red", "violet", "spread", "deviation"], onChange: (v) => set({ incidence: Math.round(v) }) })}
        {check("Draw the colours' spread 4 times bigger", p.spread, (v) => set({ spread: v }))}
      </>
    );
  };

  const picture = (
    <canvas
      ref={sceneRef}
      className={`sim-canvas sim-picture rf-${p.setup}${p.setup === "flat" || p.setup === "block" ? " rf-aim" : ""}`}
      role="img"
      aria-label={`${SETUPS.find((s) => s.id === p.setup)!.name}: a ray of light refracting${p.setup === "flat" || p.setup === "block" ? ". Drag to aim the ray." : ""}`}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onUp}
    />
  );
  const graph = <canvas ref={graphRef} className="sim-canvas" role="img" aria-label={`${graphTitle({ p, o })} graph`} />;

  const readingsTable = (
    <div className="panel rf-readings">
      <h3>Readings</h3>
      {readings.length ? (
        <div className="rf-table-box">
          <table className="data rf-table">
            <thead>
              <tr>
                <th>Reading</th>
                <th>θ (air)</th>
                <th>θ (glass)</th>
                <th>sin θ (air)</th>
                <th>sin θ (glass)</th>
                {!q && <th>n</th>}
              </tr>
            </thead>
            <tbody>
              {readings.map((r, i) => (
                <tr key={i}>
                  <td>{i + 1}</td>
                  <td>{r.air}°</td>
                  <td>{r.glass}°</td>
                  <td>{formatNumber(Math.sin((r.air * Math.PI) / 180), 3)}</td>
                  <td>{formatNumber(Math.sin((r.glass * Math.PI) / 180), 3)}</td>
                  {!q && <td>{r.glass > 0 ? formatNumber(Math.sin((r.air * Math.PI) / 180) / Math.sin((r.glass * Math.PI) / 180), 2) : "—"}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="muted">No readings yet. Set an angle, press Record a reading, and repeat for five or six angles.</p>
      )}
    </div>
  );

  if (classView) {
    return (
      <TeacherMode
        tool="refraction"
        title="Refraction and TIR"
        picture={picture}
        graph={graph}
        graphPicker={flatGraphPicker}
        readouts={readoutList}
        now={q ? null : <Sub text={now} />}
        onClose={closeClassView}
        bar={
          <>
            {p.setup === "block" && recordButton}
            {p.setup === "block" && (
              <button disabled={!readings.length} onClick={st.clear}>
                <Icon name="delete" size={20} /> Clear the readings
              </button>
            )}
            {questionButton}
          </>
        }
        controls={
          <>
            <div className="rf-setups">{setupPicker}</div>
            {settings(true)}
          </>
        }
      />
    );
  }

  return (
    <div className="sim-tool refraction">
      <div className="sim-controls">
        <div className="panel">
          {p.setup === "block" && (
            <div className="row sim-row">
              {recordButton}
              <button disabled={!readings.length} onClick={st.undo}>
                <Icon name="undo" size={20} /> Take back the last
              </button>
            </div>
          )}
          <div className="row sim-row">
            {questionButton}
            <button onClick={openClassView} title="Teacher mode: the rays big, with the graph and the controls beside them">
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
          <h3>The set-up</h3>
          {setupPicker}
          {settings(false)}
          {(p.setup === "flat" || p.setup === "block") && <p className="muted sim-note">{phone ? "Or drag the ray box in the picture." : "Or drag on the picture to aim the ray."}</p>}
          {p.setup === "block" && (
            <button className="small" disabled={!readings.length} onClick={st.clear}>
              <Icon name="delete" size={18} /> Clear the readings
            </button>
          )}
        </div>

        <div className="panel">
          <h3>Show</h3>
          {check("Numbers on the graph's axes", o.values, (v) => st.setOptions({ values: v }))}
        </div>
      </div>

      <div className="sim-main">
        <div className="sim-board">
          <div className="sim-canvas-box">{picture}</div>
          {flatGraphPicker && <div className="sim-seg rf-graph-picker">{flatGraphPicker}</div>}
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

        {p.setup === "block" && readingsTable}

        <div className="panel sim-notes">
          {q ? (
            <p className="muted sim-hidden">Question mode: the angles of refraction, the critical angle, the verdicts and the working are hidden. Switch them back on to show them.</p>
          ) : (
            <>
              <h3>What is happening</h3>
              <p className="sim-now">
                <Sub text={now} />
              </p>
              <h3>Key points</h3>
              <dl className="sim-steps">
                {POINTS[p.setup].map(([k, v]) => (
                  <Fragment key={k}>
                    <dt>{k}</dt>
                    <dd>
                      <Sub text={v} />
                    </dd>
                  </Fragment>
                ))}
              </dl>
              <details className="rf-working">
                <summary>The working</summary>
                <Memo steps={steps} />
              </details>
            </>
          )}
          <h3>Ask the class</h3>
          <ul className="rf-ask">
            {ASK[p.setup].map(([qn, a]) => (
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
