import { Fragment, useEffect, useRef, useState } from "react";
import { useAppPick } from "../../store/appStore";
import { savePluginFile } from "../host";
import { canvasToPng } from "../png";
import { formatNumber } from "../numbers";
import DecimalInput from "../shared/DecimalInput";
import { useKept } from "../shared/useKept";
import { useWindowSize } from "../shared/useWindowSize";
import { usePhone } from "../shared/usePhone";
import { subscriptRuns } from "../shared/canvas";
import Segmented from "../../components/Segmented";
import { DEFAULT_ENERGY, EnergySettings, describeReaction, fileNameFor, isExothermic, problems } from "./energy";
import { drawEnergy } from "./drawing";
import "../shared/tool-layout.css";
import "./energy-profile.css";

type Kind = "exothermic" | "endothermic";
const KINDS: Array<{ value: Kind; label: string }> = [
  { value: "exothermic", label: "Exothermic" },
  { value: "endothermic", label: "Endothermic" },
];

/** Text with E_a-style subscripts, as HTML. */
function Sub({ text }: { text: string }) {
  return (
    <>
      {subscriptRuns(text).map(([t, sub], i) => (sub ? <sub key={i}>{t}</sub> : <Fragment key={i}>{t}</Fragment>))}
    </>
  );
}

/** Number entry with +/− buttons. */
function NumberField({ label, value, onChange, min, max, step, suffix, decimals = 2 }: { label: string; value: number; onChange: (v: number) => void; min: number; max: number; step: number; suffix?: string; decimals?: number }) {
  const clamp = (n: number) => Math.min(max, Math.max(min, Number(n.toFixed(decimals))));
  return (
    <label className="ep-field">
      <span className="ep-field-label">
        {label}
        {suffix ? <span className="muted"> ({suffix})</span> : null}
      </span>
      <span className="ep-number">
        <button className="small" onClick={() => onChange(clamp(value - step))} aria-label={`Decrease ${label}`}>
          −
        </button>
        <DecimalInput label={suffix ? `${label} (${suffix})` : label} value={value} min={min} max={max} decimals={decimals} onChange={onChange} />
        <button className="small" onClick={() => onChange(clamp(value + step))} aria-label={`Increase ${label}`}>
          +
        </button>
      </span>
    </label>
  );
}

/**
 * Energy profiles for a paper or a memo: the potential energy diagram of an
 * exothermic or endothermic reaction, with Ea and ΔH as arrows and an
 * optional catalysed path.
 */
export default function EnergyProfile() {
  const { showToast } = useAppPick("showToast");
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [s, setS] = useKept<EnergySettings>("energy-profiles", "figure", DEFAULT_ENERGY);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const phone = usePhone();
  const size = useWindowSize();

  const set = <K extends keyof EnergySettings>(key: K, value: EnergySettings[K]) => setS((prev) => ({ ...prev, [key]: value }));
  const wrong = problems(s);

  useEffect(() => {
    const canvas = canvasRef.current;
    // While a picture is saved the canvas is the file's; the preview comes back after it.
    if (!canvas || busy) return;
    const timer = setTimeout(() => drawEnergy(canvas, s, phone ? "phone" : "laptop"), 90);
    return () => clearTimeout(timer);
  }, [s, phone, busy, size]);

  const save = async () => {
    const shown = canvasRef.current;
    if (!shown || wrong.length) return;
    // On a phone the picture on the page is laid out differently from the one to save, which gets a canvas of its own:
    // in the page too, unseen, because a canvas outside it writes its letters a little differently.
    const canvas = phone ? document.createElement("canvas") : shown;
    if (phone) {
      canvas.hidden = true;
      shown.after(canvas);
    }
    setBusy(true);
    setStatus("Saving…");
    try {
      drawEnergy(canvas, s); // the preview may still be inside its pause
      const bytes = await canvasToPng(canvas);
      const name = fileNameFor(s);
      const outcome = await savePluginFile({ name, extension: "png", label: "PNG image", bytes });
      setStatus(outcome.message);
      if (outcome.ok) showToast(`Saved ${name}`);
    } catch (e) {
      console.error("Energy profile save failed", e);
      setStatus(`Could not save the file: ${e}`);
    } finally {
      if (phone) canvas.remove();
      setBusy(false);
    }
  };

  // Exothermic ↔ endothermic: the reactants and products swap energies.
  const setKind = (k: Kind) => {
    if ((k === "exothermic") === isExothermic(s)) return;
    setS((prev) => ({ ...prev, reactants: prev.products, products: prev.reactants }));
  };

  const questionVersion = () => setS((prev) => ({ ...prev, eaArrow: false, dhArrow: false, axisValues: true }));
  const memoVersion = () => setS((prev) => ({ ...prev, eaArrow: true, dhArrow: true, arrowValues: true, axisValues: true }));
  const unit = s.unit.trim() || "kJ";

  return (
    <div className="energy-profile">
      <div className="ep-controls">
        <div className="panel">
          <div className="row">
            <button className="primary grow" disabled={busy || wrong.length > 0} onClick={() => void save()}>
              {busy ? "Saving…" : "Save PNG…"}
            </button>
            <button onClick={() => setS(DEFAULT_ENERGY)}>Reset</button>
          </div>
          {status && <div className="ep-status muted">{status}</div>}
          {wrong.length > 0 ? (
            <ul className="ep-problems" role="alert">
              {wrong.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          ) : (
            <p className="muted ep-note tail">
              <Sub text={describeReaction(s)} />
            </p>
          )}
        </div>

        <div className="panel">
          <h3>The reaction</h3>
          <div className="ep-field">
            <span className="ep-field-label">Type</span>
            <Segmented small label="Type of reaction" options={KINDS} value={isExothermic(s) ? "exothermic" : "endothermic"} onChange={setKind} />
          </div>
          <NumberField label="Reactants" suffix={unit} value={s.reactants} onChange={(n) => set("reactants", n)} min={-100000} max={100000} step={10} />
          <NumberField label="Activated complex" suffix={unit} value={s.peak} onChange={(n) => set("peak", n)} min={-100000} max={100000} step={10} />
          <NumberField label="Products" suffix={unit} value={s.products} onChange={(n) => set("products", n)} min={-100000} max={100000} step={10} />
          <label className="ep-check">
            <input type="checkbox" checked={s.catalysed} onChange={(e) => set("catalysed", e.target.checked)} />
            <span>Catalysed path (dashed)</span>
          </label>
          {s.catalysed && (
            <NumberField label="Catalysed peak" suffix={unit} value={s.catalysedPeak} onChange={(n) => set("catalysedPeak", n)} min={-100000} max={100000} step={10} />
          )}
          <p className="muted ep-note tail">
            The energies are potential energies, read off the vertical axis. A catalyst lowers the activation energy; it
            doesn't change ΔH.
          </p>
        </div>

        <div className="panel">
          <h3>The figure</h3>
          <p className="muted ep-note">
            The question version keeps the energies on the axis and leaves the arrows for the class to add; the memo
            draws them with their values.
          </p>
          <div className="row" style={{ marginBottom: 10 }}>
            <button className="small" onClick={questionVersion}>
              Question: no arrows
            </button>
            <button className="small" onClick={memoVersion}>
              Memo: all marked
            </button>
          </div>
          <label className="ep-check">
            <input type="checkbox" checked={s.eaArrow} onChange={(e) => set("eaArrow", e.target.checked)} />
            <span>
              <Sub text="E_a arrow" />
            </span>
          </label>
          <label className="ep-check">
            <input type="checkbox" checked={s.dhArrow} onChange={(e) => set("dhArrow", e.target.checked)} />
            <span>ΔH arrow</span>
          </label>
          <label className="ep-check">
            <input type="checkbox" checked={s.arrowValues} onChange={(e) => set("arrowValues", e.target.checked)} />
            <span>Values on the arrows</span>
          </label>
          <label className="ep-check">
            <input type="checkbox" checked={s.axisValues} onChange={(e) => set("axisValues", e.target.checked)} />
            <span>Energies on the axis</span>
          </label>
          <label className="ep-check">
            <input type="checkbox" checked={s.complexLabel} onChange={(e) => set("complexLabel", e.target.checked)} />
            <span>Label the activated complex</span>
          </label>
        </div>

        <div className="panel">
          <h3>The labels</h3>
          <label className="ep-field">
            <span className="ep-field-label">Reactants</span>
            <input value={s.reactantsLabel} placeholder="e.g. N_2 + 3H_2" onChange={(e) => set("reactantsLabel", e.target.value)} />
          </label>
          <label className="ep-field">
            <span className="ep-field-label">Products</span>
            <input value={s.productsLabel} placeholder="e.g. 2NH_3" onChange={(e) => set("productsLabel", e.target.value)} />
          </label>
          <p className="muted ep-note">
            Type <code>H_2O</code> for a subscript, <code>E_&#123;a&#125;</code> for a longer one.
          </p>
          <label className="ep-field">
            <span className="ep-field-label">Vertical axis</span>
            <input value={s.yLabel} onChange={(e) => set("yLabel", e.target.value)} />
          </label>
          <label className="ep-field">
            <span className="ep-field-label">Horizontal axis</span>
            <input value={s.xLabel} onChange={(e) => set("xLabel", e.target.value)} />
          </label>
          <label className="ep-field">
            <span className="ep-field-label">Unit on the arrows</span>
            <input value={s.unit} placeholder="kJ" onChange={(e) => set("unit", e.target.value)} />
          </label>
          <p className="muted ep-note tail">
            If you change the unit, change the vertical axis's label to match (for example kJ·mol⁻¹).
          </p>
        </div>

        <div className="panel">
          <h3>The sheet</h3>
          <label className="ep-field">
            <span className="ep-field-label">Title</span>
            <input value={s.title} placeholder="e.g. Question 5.3" onChange={(e) => set("title", e.target.value)} />
          </label>
          <NumberField label="Width" suffix="mm" value={s.widthMm} onChange={(n) => set("widthMm", n)} min={60} max={200} step={5} decimals={0} />
          <label className="ep-field">
            <span className="ep-field-label">Curve colour</span>
            <input type="color" value={s.curveColor} onChange={(e) => set("curveColor", e.target.value)} />
          </label>
          <p className="muted ep-note tail">
            Saved at 300 dpi, {formatNumber(s.widthMm)} mm wide on the page.
            {phone && " On this small screen it is drawn narrower, so that you can read it."}
          </p>
        </div>
      </div>

      <div className="ep-preview">
        <canvas ref={canvasRef} className="ep-canvas" role="img" aria-label="The energy profile" />
      </div>
    </div>
  );
}
