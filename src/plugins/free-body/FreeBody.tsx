import { Fragment, useEffect, useRef, useState } from "react";
import { useAppPick } from "../../store/appStore";
import { savePluginFile } from "../host";
import { canvasToPng } from "../png";
import { formatNumber } from "../numbers";
import DecimalInput from "../shared/DecimalInput";
import { useKept } from "../shared/useKept";
import { useWindowSize } from "../shared/useWindowSize";
import { subscriptRuns } from "../shared/canvas";
import Icon from "../../components/Icon";
import Segmented from "../../components/Segmented";
import {
  Body,
  DEFAULT_PRESET,
  DEFAULT_SETTINGS,
  Force,
  ForceKind,
  FreeBodySettings,
  HEADINGS,
  Heading,
  KINDS,
  LabelStyle,
  MAX_BODIES,
  MAX_FORCES,
  PRESETS,
  angleFrom,
  cloneBodies,
  describeNet,
  fileNameFor,
  headingOf,
  isSlanted,
  kindInfo,
  newBody,
  newForce,
  presetById,
} from "./forces";
import { drawFreeBody } from "./drawing";
import "../shared/tool-layout.css";
import "./free-body.css";

const LABEL_STYLES: Array<{ value: LabelStyle; label: string }> = [
  { value: "symbols", label: "Symbols" },
  { value: "words", label: "Words" },
];

/** Text with F_g-style subscripts, as HTML. */
function Sub({ text }: { text: string }) {
  return (
    <>
      {subscriptRuns(text).map(([t, sub], i) => (sub ? <sub key={i}>{t}</sub> : <Fragment key={i}>{t}</Fragment>))}
    </>
  );
}

/** Number entry with +/− buttons, for the sheet's size. */
function NumberField({ label, value, onChange, min, max, step, suffix }: { label: string; value: number; onChange: (v: number) => void; min: number; max: number; step: number; suffix?: string }) {
  const clamp = (n: number) => Math.min(max, Math.max(min, n));
  return (
    <label className="fb-field">
      <span className="fb-field-label">
        {label}
        {suffix ? <span className="muted"> ({suffix})</span> : null}
      </span>
      <span className="fb-number">
        <button className="small" onClick={() => onChange(clamp(value - step))} aria-label={`Decrease ${label}`}>
          −
        </button>
        <DecimalInput label={suffix ? `${label} (${suffix})` : label} value={value} min={min} max={max} decimals={0} onChange={onChange} />
        <button className="small" onClick={() => onChange(clamp(value + step))} aria-label={`Increase ${label}`}>
          +
        </button>
      </span>
    </label>
  );
}

/** One force on an object: what it is, its label, its size and its direction. */
function ForceCard({ force, where, onChange, onRemove }: { force: Force; where: string; onChange: (patch: Partial<Force>) => void; onRemove: () => void }) {
  const { heading, tilt } = headingOf(force.angle);
  const slanted = isSlanted(heading);
  const setHeading = (h: Heading) => onChange({ angle: angleFrom(h, isSlanted(h) ? tilt || 30 : 0) });
  return (
    <div className="fb-force">
      <div className="fb-force-row">
        <select aria-label={`${where}: which force`} value={force.kind} onChange={(e) => onChange({ kind: e.target.value as ForceKind })}>
          {KINDS.map((k) => (
            <option key={k.kind} value={k.kind}>
              {k.name}
            </option>
          ))}
        </select>
        <input
          className="fb-label"
          aria-label={`${where}: label`}
          title="The label in symbols. Type F_g for a subscript, F_{net} for a longer one."
          placeholder={kindInfo(force.kind).symbol}
          value={force.label}
          onChange={(e) => onChange({ label: e.target.value })}
        />
        <button className="small icon-only danger" title="Remove this force" aria-label={`Remove ${where}`} onClick={onRemove}>
          <Icon name="close" size={18} />
        </button>
      </div>
      <div className="fb-force-row">
        <DecimalInput className="fb-size" label={`${where}: size, in N`} value={force.size} min={0} max={1e7} decimals={2} onChange={(n) => onChange({ size: n })} />
        <span className="muted">N</span>
        <select aria-label={`${where}: direction`} value={heading} onChange={(e) => setHeading(e.target.value as Heading)}>
          {HEADINGS.map((h) => (
            <option key={h.heading} value={h.heading}>
              {h.name}
            </option>
          ))}
        </select>
      </div>
      {slanted && (
        <div className="fb-force-row">
          <span className="muted">at</span>
          <DecimalInput className="fb-tilt" label={`${where}: angle to the horizontal, in degrees`} value={tilt} min={1} max={89} decimals={1} onChange={(n) => onChange({ angle: angleFrom(heading, n) })} />
          <span className="muted">° to the horizontal</span>
          <label className="fb-check fb-parts">
            <input type="checkbox" checked={force.components} onChange={(e) => onChange({ components: e.target.checked })} />
            <span>Components</span>
          </label>
        </div>
      )}
    </div>
  );
}

/**
 * Free-body diagrams for a paper or a memo: up to three objects side by
 * side, each a dot with its forces drawn to one scale, starting from a
 * ready-made set-up.
 */
export default function FreeBody() {
  const { showToast } = useAppPick("showToast");
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [s, setS] = useKept<FreeBodySettings>("free-body-diagrams", "diagram", DEFAULT_SETTINGS);
  const [preset, setPreset] = useKept("free-body-diagrams", "preset", DEFAULT_PRESET, (id) => !!presetById(String(id)));
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const size = useWindowSize();

  const set = <K extends keyof FreeBodySettings>(key: K, value: FreeBodySettings[K]) => setS((prev) => ({ ...prev, [key]: value }));
  const setBodies = (fn: (bodies: Body[]) => Body[]) => setS((prev) => ({ ...prev, bodies: fn(prev.bodies) }));
  const setBody = (i: number, patch: Partial<Body>) => setBodies((bs) => bs.map((b, j) => (j === i ? { ...b, ...patch } : b)));
  const setForce = (i: number, k: number, patch: Partial<Force>) =>
    setBodies((bs) => bs.map((b, j) => (j === i ? { ...b, forces: b.forces.map((f, m) => (m === k ? { ...f, ...patch } : f)) } : b)));

  const empty = s.bodies.length === 0;

  useEffect(() => {
    const canvas = canvasRef.current;
    // While a picture is saved the canvas is the file's; the preview comes back after it.
    if (!canvas || empty || busy) return;
    const timer = setTimeout(() => drawFreeBody(canvas, s, true), 90);
    return () => clearTimeout(timer);
  }, [s, empty, busy, size]);

  const load = (id: string) => {
    const p = presetById(id);
    if (!p) return;
    setPreset(id);
    setS((prev) => ({ ...prev, bodies: cloneBodies(p.bodies) }));
  };

  const save = async () => {
    const canvas = canvasRef.current;
    if (!canvas || empty) return;
    setBusy(true);
    setStatus("Saving…");
    try {
      drawFreeBody(canvas, s); // the preview may still be inside its pause
      const bytes = await canvasToPng(canvas);
      const name = fileNameFor(s);
      const outcome = await savePluginFile({ name, extension: "png", label: "PNG image", bytes });
      setStatus(outcome.message);
      if (outcome.ok) showToast(`Saved ${name}`);
    } catch (e) {
      console.error("Free-body diagram save failed", e);
      setStatus(`Could not save the file: ${e}`);
    } finally {
      setBusy(false);
    }
  };

  const about = presetById(preset)?.about;

  return (
    <div className="free-body">
      <div className="fb-controls">
        <div className="panel">
          <div className="row">
            <button className="primary grow" disabled={busy || empty} onClick={() => void save()}>
              {busy ? "Saving…" : "Save PNG…"}
            </button>
            <button onClick={() => load(preset)}>Reset</button>
          </div>
          {status && <div className="fb-status muted">{status}</div>}
          {!empty && (
            <ul className="fb-net">
              {s.bodies.map((b, i) => (
                <li key={i}>
                  <Sub text={describeNet(b)} />
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="panel">
          <h3>Start from</h3>
          <select className="fb-preset" aria-label="Set-up" value={preset} onChange={(e) => load(e.target.value)}>
              {PRESETS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
          </select>
          {about && (
            <p className="muted fb-note tail">
              <Sub text={about} /> Worked out with g = 9,8 m·s⁻². Change any force below.
            </p>
          )}
        </div>

        {s.bodies.map((b, i) => (
          <div className="panel" key={i}>
            <div className="fb-body-head">
              <input className="fb-name" aria-label={`Object ${i + 1}: name`} value={b.name} placeholder={`Object ${i + 1}`} onChange={(e) => setBody(i, { name: e.target.value })} />
              <button className="small icon-only danger" title="Remove this object" aria-label={`Remove object ${i + 1}`} onClick={() => setBodies((bs) => bs.filter((_, j) => j !== i))}>
                <Icon name="close" size={18} />
              </button>
            </div>
            {b.forces.map((f, k) => (
              <ForceCard
                key={k}
                force={f}
                where={`Object ${i + 1}, force ${k + 1}`}
                onChange={(patch) => setForce(i, k, patch)}
                onRemove={() => setBody(i, { forces: b.forces.filter((_, m) => m !== k) })}
              />
            ))}
            <div className="row">
              <button className="small" disabled={b.forces.length >= MAX_FORCES} onClick={() => setBody(i, { forces: [...b.forces, newForce(b)] })}>
                + Force
              </button>
            </div>
          </div>
        ))}
        {s.bodies.length < MAX_BODIES && (
          <div className="row fb-add">
            <button onClick={() => setBodies((bs) => [...bs, newBody(bs.length + 1)])}>+ Object</button>
          </div>
        )}

        <div className="panel">
          <h3>The labels</h3>
          <p className="muted fb-note">
            The question version leaves the sizes out; the memo writes them beside each label.
          </p>
          <div className="row" style={{ marginBottom: 10 }}>
            <button className="small" onClick={() => set("values", false)} aria-pressed={!s.values}>
              Question: no values
            </button>
            <button className="small" onClick={() => set("values", true)} aria-pressed={s.values}>
              Memo: with values
            </button>
          </div>
          <div className="fb-field">
            <span className="fb-field-label">Labels</span>
            <Segmented small label="Labels" options={LABEL_STYLES} value={s.labels} onChange={(v) => set("labels", v)} />
          </div>
          <label className="fb-check">
            <input type="checkbox" checked={s.oneScale} onChange={(e) => set("oneScale", e.target.checked)} />
            <span>One scale for every object</span>
          </label>
          <p className="muted fb-note tail">
            On one scale, the longest force on the sheet sets the length of every arrow, so forces on different objects
            compare. Off, each diagram fills its own box.
          </p>
        </div>

        <div className="panel">
          <h3>The sheet</h3>
          <label className="fb-field">
            <span className="fb-field-label">Title</span>
            <input value={s.title} placeholder="e.g. Question 3.2" onChange={(e) => set("title", e.target.value)} />
          </label>
          <NumberField label="Each diagram" suffix="mm" value={s.panelMm} onChange={(n) => set("panelMm", n)} min={35} max={120} step={5} />
          <label className="fb-check">
            <input type="checkbox" checked={s.colour} onChange={(e) => set("colour", e.target.checked)} />
            <span>A colour for each force</span>
          </label>
          <p className="muted fb-note tail">
            Saved at 300 dpi, {formatNumber(s.panelMm * Math.max(1, s.bodies.length))} mm wide on the page.
          </p>
        </div>
      </div>

      <div className="fb-preview">
        {empty ? (
          <div className="fb-empty muted">
            <b>Nothing to draw yet</b>
            <p>Add an object, or start from a set-up.</p>
          </div>
        ) : (
          <canvas ref={canvasRef} className="fb-canvas" role="img" aria-label="The free-body diagrams" />
        )}
      </div>
    </div>
  );
}
