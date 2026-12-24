// Teacher mode: what "Show to class" opens in the newer simulations. The
// animation as big as the screen allows, beside one sheet holding a live graph,
// big readouts, PhET-sized sliders and a line saying what is happening. Two
// layouts, with a switch on the class bar: the sheet down the left (the
// default), or two floating panels over a full-screen animation that can be
// dragged (or moved with the arrow keys) and folded away.
//
// Cause and effect, made visible: a slider names the readouts it changes, and
// moving it underlines those readouts in gold for a moment, so the class sees
// which numbers a change touched.
//
// Each tool passes in its own canvases, readouts and controls; this owns the
// layout, the remembered panel places, the gold flash and Escape. Styles in
// teacher-mode.css.

import { ButtonHTMLAttributes, PointerEvent as ReactPointerEvent, ReactNode, createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import Icon from "../../components/Icon";
import Segmented from "../../components/Segmented";
import { formatNumber } from "../numbers";
import {
  LAYOUT_KEY,
  PLACES_KEY,
  PanelId,
  PanelPlace,
  PanelPlaces,
  TeacherLayout,
  clampPlace,
  load,
  nudge,
  save,
  validLayout,
  validPlaces,
} from "./teacher-layout";
import "./teacher-mode.css";

/** Narrower than this, the sheet goes under the animation and there are no floating panels. */
const NARROW = "(max-width: 899px)";

export interface TeacherReadout {
  /** Named by the sliders that change it. */
  id: string;
  label: ReactNode;
  value: ReactNode;
}

const FlashContext = createContext<(ids: string[]) => void>(() => {});

/** Underlines these readouts in gold for a moment: for a control that isn't a TeacherSlider. */
export function useTeacherFlash(): (ids: string[]) => void {
  return useContext(FlashContext);
}

/** A big slider with its value beside its label ("Voltage 6,0 V"), flashing the readouts it changes. */
/** A button that also flashes the readouts it changes: for a change made in one step, such as adding a substance. */
export function TeacherButton({ affects, onClick, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { affects: string[] }) {
  const flash = useTeacherFlash();
  return (
    <button
      {...rest}
      onClick={(e) => {
        onClick?.(e);
        flash(affects);
      }}
    />
  );
}

export function TeacherSlider({
  label,
  unit,
  value,
  min,
  max,
  step,
  decimals = 0,
  log = false,
  format,
  affects,
  onChange,
}: {
  label: string;
  unit: string;
  value: number;
  min: number;
  max: number;
  /** With `log`, a step of the slider in powers of ten (0,01 is about 2 %). */
  step: number;
  decimals?: number;
  /** The thumb moves on a log scale, for a quantity across several powers of ten, such as a concentration. */
  log?: boolean;
  /** The value as shown, in place of `decimals`. */
  format?: (v: number) => string;
  /** The readouts this slider changes. */
  affects: string[];
  onChange: (v: number) => void;
}) {
  const flash = useTeacherFlash();
  const [changed, setChanged] = useState(false);
  const timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const at = (v: number) => (log ? Math.log10(Math.max(v, 1e-12)) : v);
  const [lo, hi, pos] = [at(min), at(max), at(value)];
  const fill = hi > lo ? ((pos - lo) / (hi - lo)) * 100 : 0;
  return (
    <label className={`tm-slider ${changed ? "tm-changed" : ""}`}>
      <span className="tm-slider-head">
        <span className="tm-slider-label">{label}</span>
        <span className="tm-slider-value">
          {(format ? format(value) : formatNumber(value, decimals)).replace(/^-/, "−")}
          {unit && (unit === "°" ? unit : ` ${unit}`)}
        </span>
      </span>
      <input
        type="range"
        min={lo}
        max={hi}
        step={step}
        value={pos}
        style={{ ["--fill" as string]: `${fill}%` }}
        onChange={(e) => {
          const p = parseFloat(e.target.value);
          onChange(log ? Number((10 ** p).toPrecision(3)) : p);
          flash(affects);
          setChanged(true);
          window.clearTimeout(timer.current);
          timer.current = window.setTimeout(() => setChanged(false), 900);
        }}
      />
    </label>
  );
}

function useNarrow(): boolean {
  const [narrow, setNarrow] = useState(() => typeof window !== "undefined" && window.matchMedia?.(NARROW).matches === true);
  useEffect(() => {
    const m = window.matchMedia?.(NARROW);
    if (!m) return;
    const on = () => setNarrow(m.matches);
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  return narrow;
}

/** The canvases size themselves to their boxes on a resize: tell them the boxes moved. */
function relayout() {
  requestAnimationFrame(() => window.dispatchEvent(new Event("resize")));
}

function FloatPanel({
  id,
  title,
  place,
  onPlace,
  children,
}: {
  id: PanelId;
  title: string;
  place: PanelPlace;
  onPlace: (id: PanelId, p: PanelPlace, done: boolean) => void;
  children: ReactNode;
}) {
  const drag = useRef<{ dx: number; dy: number } | null>(null);
  const [grabbing, setGrabbing] = useState(false);
  const down = (e: ReactPointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest("button")) return;
    drag.current = { dx: e.clientX - place.x, dy: e.clientY - place.y };
    setGrabbing(true);
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const move = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!drag.current) return;
    onPlace(id, clampPlace({ ...place, x: e.clientX - drag.current.dx, y: e.clientY - drag.current.dy }, window.innerWidth, window.innerHeight), false);
  };
  const up = () => {
    if (!drag.current) return;
    drag.current = null;
    setGrabbing(false);
    onPlace(id, place, true);
  };
  return (
    <section className={`tm-float ${place.collapsed ? "tm-collapsed" : ""}`} style={{ left: place.x, top: place.y, maxHeight: `calc(100vh - ${place.y + 88}px)` }} aria-label={title} data-panel={id}>
      <div
        className={`tm-float-head ${grabbing ? "tm-grabbing" : ""}`}
        tabIndex={0}
        role="group"
        aria-label={`${title}: drag to move, or use the arrow keys`}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onKeyDown={(e) => {
          const next = nudge(place, e.key, window.innerWidth, window.innerHeight);
          if (!next) return;
          e.preventDefault();
          onPlace(id, next, true);
        }}
      >
        <Icon name="open_with" size={18} />
        <span className="tm-float-title">{title}</span>
        <button
          className="small icon-only tm-fold"
          aria-expanded={!place.collapsed}
          aria-label={place.collapsed ? `Show the ${title.toLowerCase()}` : `Fold away the ${title.toLowerCase()}`}
          title={place.collapsed ? "Show" : "Fold away"}
          onClick={() => onPlace(id, { ...place, collapsed: !place.collapsed }, true)}
        >
          <Icon name={place.collapsed ? "add" : "remove"} size={20} />
        </button>
      </div>
      {!place.collapsed && <div className="tm-float-body">{children}</div>}
    </section>
  );
}

/**
 * The line's height, held steady while a run changes its words by itself (melting, then a liquid
 * warming, then boiling): it keeps the tallest height it has reached, so the controls under it
 * don't jump about under the teacher's finger. After anything the teacher does (a click, a key,
 * a slider) and when the window changes size, it fits its words again.
 */
function useSteadyHeight() {
  const ref = useRef<HTMLParagraphElement>(null);
  const held = useRef({ el: null as HTMLElement | null, h: 0 });
  const fit = useCallback((fresh: boolean) => {
    const el = ref.current;
    if (!el) return;
    if (fresh || held.current.el !== el) held.current = { el, h: 0 };
    el.style.minHeight = "";
    held.current.h = Math.max(held.current.h, el.getBoundingClientRect().height);
    el.style.minHeight = `${held.current.h}px`;
  }, []);
  useLayoutEffect(() => fit(false));
  useEffect(() => {
    let frame = 0;
    // A frame later, once the change has redrawn the line.
    const free = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => fit(true));
    };
    const events = ["click", "keyup", "input", "change", "resize"];
    for (const e of events) window.addEventListener(e, free);
    return () => {
      cancelAnimationFrame(frame);
      for (const e of events) window.removeEventListener(e, free);
    };
  }, [fit]);
  return ref;
}

export default function TeacherMode({
  tool,
  title,
  picture,
  graph,
  graphPicker,
  readouts,
  controls,
  now,
  bar,
  under,
  onClose,
}: {
  /** The tool's id, to remember where its floating panels sit. */
  tool: string;
  title: string;
  /** The animation's canvas: sized to fill its box. */
  picture: ReactNode;
  /** The graph's canvas, if there is one now. */
  graph?: ReactNode;
  /** Which graph to show, above it. */
  graphPicker?: ReactNode;
  readouts: TeacherReadout[];
  controls: ReactNode;
  /** One line on what is happening; null in Question mode. */
  now?: ReactNode;
  /** The class bar's own buttons (Run, Question mode…); the layout switch and Close are added. */
  bar: ReactNode;
  /** Under the picture, if anything: the time controls, to step through the run. */
  under?: ReactNode;
  onClose: () => void;
}) {
  const narrow = useNarrow();
  const [chosen, setChosen] = useState<TeacherLayout>(() => validLayout(load(LAYOUT_KEY)));
  const layout: TeacherLayout = narrow ? "side" : chosen;
  const [places, setPlaces] = useState<PanelPlaces>(() => validPlaces(load(PLACES_KEY(tool)), window.innerWidth, window.innerHeight));
  const [flashing, setFlashing] = useState<{ ids: Set<string>; n: number }>({ ids: new Set(), n: 0 });

  const flash = useCallback((ids: string[]) => setFlashing((f) => ({ ids: new Set(ids), n: f.n + 1 })), []);
  const nowRef = useSteadyHeight();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  // The keyboard goes to teacher mode as it opens, stays in it while Tab goes round, and goes back to Show to class.
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    box.current?.focus({ preventScroll: true });
    const onTab = (e: KeyboardEvent) => {
      const dialogs = document.querySelectorAll("[aria-modal='true']");
      if (e.key !== "Tab" || !box.current || dialogs[dialogs.length - 1] !== box.current) return; // a message on top looks after its own
      const at = document.activeElement;
      const stops = Array.from(box.current.querySelectorAll<HTMLElement>("button, input, select, textarea, summary, a[href], [tabindex='0']")).filter(
        (el) => !el.matches(":disabled, [tabindex='-1']") && el.getClientRects().length > 0,
      );
      const leaving = !box.current.contains(at) || at === stops[e.shiftKey ? 0 : stops.length - 1] || (e.shiftKey && at === box.current);
      if (!stops.length || !leaving) return;
      e.preventDefault();
      stops[e.shiftKey ? stops.length - 1 : 0].focus();
    };
    window.addEventListener("keydown", onTab);
    return () => {
      window.removeEventListener("keydown", onTab);
      // The tool's page is drawn again after this, with a new button.
      requestAnimationFrame(() => document.querySelector<HTMLElement>("button[title^='Teacher mode']")?.focus({ preventScroll: true }));
    };
  }, []);

  useEffect(() => {
    const onResize = () => setPlaces((p) => validPlaces(p, window.innerWidth, window.innerHeight));
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  useEffect(relayout, [layout, places.data.collapsed, places.controls.collapsed]);

  const choose = (v: TeacherLayout) => {
    setChosen(v);
    save(LAYOUT_KEY, v);
  };
  const place = (id: PanelId, p: PanelPlace, done: boolean) => {
    setPlaces((all) => {
      const next = { ...all, [id]: p };
      if (done) save(PLACES_KEY(tool), next);
      return next;
    });
  };

  const data = (
    <>
      {graphPicker && <div className="tm-graph-picker">{graphPicker}</div>}
      {graph && <div className="tm-graph-box">{graph}</div>}
      {readouts.length > 0 && (
        <div className="tm-readouts">
          {readouts.map((r) => {
            const on = flashing.ids.has(r.id);
            return (
              <div key={`${r.id}-${on ? flashing.n : 0}`} className={`tm-readout ${on ? "tm-flash" : ""}`} data-readout={r.id}>
                <span className="tm-readout-label">{r.label}</span>
                <span className="tm-readout-value">{r.value}</span>
              </div>
            );
          })}
        </div>
      )}
    </>
  );
  const nowLine = now ? (
    <p ref={nowRef} className="tm-now" aria-live="polite">
      {now}
    </p>
  ) : null;

  return (
    <FlashContext.Provider value={flash}>
      <div ref={box} tabIndex={-1} className={`teacher-mode tm-${layout}`} role="dialog" aria-modal="true" aria-label={`${title}: teacher mode`}>
        {layout === "side" ? (
          <>
            <aside className="tm-sheet">
              <h2 className="tm-title">{title}</h2>
              {data}
              {nowLine}
              <div className="tm-controls">{controls}</div>
            </aside>
            <div className="tm-stage">
              <div className="tm-picture-box">{picture}</div>
              {under && <div className="tm-under">{under}</div>}
            </div>
          </>
        ) : (
          <>
            <div className="tm-stage">
              <div className="tm-picture-box">{picture}</div>
              {under && <div className="tm-under">{under}</div>}
            </div>
            <FloatPanel id="data" title="Graph and readouts" place={places.data} onPlace={place}>
              {data}
              {nowLine}
            </FloatPanel>
            <FloatPanel id="controls" title="Controls" place={places.controls} onPlace={place}>
              <div className="tm-controls">{controls}</div>
            </FloatPanel>
          </>
        )}
        <div className="tm-bar">
          {bar}
          {!narrow && (
            <Segmented<TeacherLayout>
              small
              label="Layout"
              options={[
                { value: "side", label: "Side panel", icon: "dock_to_left" },
                { value: "floating", label: "Floating", icon: "open_with" },
              ]}
              value={layout}
              onChange={choose}
            />
          )}
          <button onClick={onClose} title="Back to the controls (Esc)" aria-label="Close teacher mode">
            <Icon name="close" size={20} /> Close
          </button>
        </div>
      </div>
    </FlashContext.Provider>
  );
}
