import { useEffect, useMemo, useRef, useState } from "react";
import { useAppPick } from "../../store/appStore";
import { savePluginFile } from "../host";
import { canvasToPng } from "../png";
import { formatFixed, formatNumber, formatSigFigs } from "../numbers";
import {
  DEFAULT_PLOT,
  PlotSettings,
  Reading,
  computePlotLayout,
  drawPlot,
  fileNameFor,
  gradientUnit,
  hasPairs,
  parseReading,
  parseReadings,
} from "./plot";
import { drawPhonePlot } from "./phonePlot";
import DecimalInput from "../shared/DecimalInput";
import { useKept } from "../shared/useKept";
import { usePhone } from "../shared/usePhone";
import Icon from "../../components/Icon";
import "../shared/tool-layout.css";
import "./practical-graph.css";

/** A row of the readings table, kept as text so half-typed numbers survive. */
interface Row {
  x: string;
  y: string;
}

const BLANK_ROWS: Row[] = Array.from({ length: 6 }, () => ({ x: "", y: "" }));

/** A practical to start from, so the empty sheet can show what the tool does: Ohm's law for a resistor of about 5 Ω. */
const EXAMPLE = {
  rows: [
    ["0,10", "0,55"],
    ["0,20", "0,98"],
    ["0,30", "1,53"],
    ["0,40", "1,97"],
    ["0,50", "2,55"],
    ["0,60", "3,01"],
  ].map(([x, y]) => ({ x, y })),
  labels: { title: "Potential difference against current", xLabel: "Current", xUnit: "A", yLabel: "Potential difference", yUnit: "V" },
};

function rowsToReadings(rows: Row[]): Reading[] {
  const out: Reading[] = [];
  for (const r of rows) {
    if (!r.x.trim() || !r.y.trim()) continue;
    const x = parseReading(r.x);
    const y = parseReading(r.y);
    if (x !== null && y !== null) out.push({ x, y });
  }
  return out;
}

/** Something is typed, but it isn't a number. */
const unreadable = (text: string) => text.trim() !== "" && parseReading(text) === null;

function TextField({
  label,
  value,
  onChange,
  placeholder,
  width,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  width?: number;
}) {
  return (
    <label className="pg-field">
      <span className="pg-field-label">{label}</span>
      <input
        value={value}
        placeholder={placeholder}
        style={width ? { width } : undefined}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}

function CheckField({ label, checked, onChange }: { label: string; checked: boolean; onChange: (on: boolean) => void }) {
  return (
    <label className="pg-check">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>{label}</span>
    </label>
  );
}

/**
 * Practical graph plotter. Readings in, a plotted graph out — with the least-
 * squares line and, most of the point of the exercise, its gradient.
 */
export default function PracticalGraph() {
  const { showToast } = useAppPick("showToast");
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [rows, setRows] = useKept<Row[]>("plot-data", "readings", BLANK_ROWS);
  const [v, setV] = useKept<PlotSettings>("plot-data", "sheet", DEFAULT_PLOT);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const phone = usePhone();

  const set = <K extends keyof PlotSettings>(key: K, value: PlotSettings[K]) =>
    setV((prev) => ({ ...prev, [key]: value }));

  const readings = useMemo(() => rowsToReadings(rows), [rows]);
  const layout = useMemo(() => computePlotLayout(readings, v), [readings, v]);
  const fit = layout.fit;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || layout.tooLarge) return;
    const timer = setTimeout(() => (phone ? drawPhonePlot : drawPlot)(canvas, readings, v), 90);
    return () => clearTimeout(timer);
  }, [readings, v, phone, layout.tooLarge]);

  const setRow = (i: number, patch: Partial<Row>) =>
    setRows((prev) => {
      const next = prev.map((r, j) => (j === i ? { ...r, ...patch } : r));
      // Always keep a spare row at the bottom to type into.
      const last = next[next.length - 1];
      if (last.x.trim() || last.y.trim()) next.push({ x: "", y: "" });
      return next;
    });

  const removeRow = (i: number) =>
    setRows((prev) => {
      const next = prev.filter((_, j) => j !== i);
      return next.length ? next : [{ x: "", y: "" }];
    });

  // Paste a whole column pair straight from a spreadsheet.
  const handlePaste = (e: React.ClipboardEvent) => {
    const text = e.clipboardData.getData("text").trim(); // one cell from a spreadsheet ends in a new line too
    if (!/[\n\t;]/.test(text)) return; // a single value — let it paste normally
    e.preventDefault();
    if (!hasPairs(text)) {
      setStatus("Nothing pasted: each line needs two numbers, x then y, with a tab or ; between them");
      return;
    }
    const parsed = parseReadings(text);
    const shown = (n: number) => String(n).replace(".", ",").replace("-", "−");
    setRows([...parsed.map((p) => ({ x: shown(p.x), y: shown(p.y) })), { x: "", y: "" }]);
    const left = text.split(/\r?\n/).filter((line) => line.trim()).length - parsed.length;
    setStatus(
      `Read ${parsed.length} ${parsed.length === 1 ? "pair" : "pairs"} from the clipboard` +
        (left ? `; left out ${left} ${left === 1 ? "line that isn't" : "lines that aren't"} two numbers` : ""),
    );
  };

  const save = async () => {
    const shown = canvasRef.current;
    if (!shown || layout.tooLarge || layout.empty) return;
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
      drawPlot(canvas, readings, v); // the preview may still be inside its pause
      const bytes = await canvasToPng(canvas);
      const outcome = await savePluginFile({
        name: fileNameFor(v),
        extension: "png",
        label: "PNG image",
        bytes,
      });
      setStatus(outcome.message);
      if (outcome.ok) showToast(`Saved ${fileNameFor(v)}`);
    } catch (e) {
      console.error("Practical graph save failed", e);
      setStatus(`Could not save the file: ${e}`);
    } finally {
      if (phone) canvas.remove();
      setBusy(false);
    }
  };

  const clear = () => {
    setRows(BLANK_ROWS);
    setStatus("");
  };

  const reset = () => {
    clear();
    setV(DEFAULT_PLOT);
  };

  // The example's labels go only where none are typed yet.
  const loadExample = () => {
    setRows([...EXAMPLE.rows, { x: "", y: "" }]);
    setV((prev) => {
      const next = { ...prev };
      for (const [key, text] of Object.entries(EXAMPLE.labels) as Array<[keyof typeof EXAMPLE.labels, string]>) if (!next[key].trim()) next[key] = text;
      return next;
    });
    setStatus("An example: Ohm's law. Clear it, or type over it.");
  };

  const gradientUnitText = gradientUnit(v.yUnit, v.xUnit);

  return (
    <div className="practical-graph">
      <div className="pg-controls">
        <div className="panel">
          <div className="row">
            <button className="primary grow" disabled={busy || layout.empty || layout.tooLarge} onClick={() => void save()}>
              {busy ? "Saving…" : "Save PNG…"}
            </button>
            <button onClick={clear}>Clear</button>
            <button onClick={reset}>Reset</button>
          </div>
          {status && <div className="pg-status muted">{status}</div>}
          <p className="muted pg-note">
            {layout.empty
              ? "Type or paste your readings below — two columns, x then y."
              : `${readings.length} readings · saved at 300 dpi, ${formatNumber(v.widthMm)} × ${formatNumber(v.heightMm)} mm on the page.${phone ? " On this small screen it is drawn narrower, so that you can read it." : ""}`}
          </p>
        </div>

        <div className="panel">
          <h3>Readings</h3>
          <p className="muted pg-note">
            Paste two columns straight from a spreadsheet, or type them in. They stay until you close this tab.
          </p>
          <table className="data pg-table" onPaste={handlePaste}>
            <thead>
              <tr>
                <th>{v.xLabel || "x"}</th>
                <th>{v.yLabel || "y"}</th>
                <th style={{ width: 36 }}>
                  <span className="sr-only">Remove</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i}>
                  <td>
                    <input inputMode="decimal" aria-label={`Reading ${i + 1}, ${v.xLabel || "x"}`} aria-invalid={unreadable(r.x) || undefined} value={r.x} onChange={(e) => setRow(i, { x: e.target.value })} />
                  </td>
                  <td>
                    <input inputMode="decimal" aria-label={`Reading ${i + 1}, ${v.yLabel || "y"}`} aria-invalid={unreadable(r.y) || undefined} value={r.y} onChange={(e) => setRow(i, { y: e.target.value })} />
                  </td>
                  <td>
                    <button className="small icon-only danger" title="Remove this reading" aria-label="Remove this reading" onClick={() => removeRow(i)}>
                      <Icon name="close" size={18} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {rows.some((r) => unreadable(r.x) || unreadable(r.y)) && (
            <p className="pg-problem" role="alert">
              A reading outlined in red isn't a number, so it isn't plotted.
            </p>
          )}
        </div>

        <div className="panel">
          <h3>The line</h3>
          <CheckField label="Draw the line of best fit" checked={v.showFit} onChange={(on) => set("showFit", on)} />
          <CheckField
            label="Force it through the origin"
            checked={v.throughOrigin}
            onChange={(on) => set("throughOrigin", on)}
          />
          <CheckField label="Print the gradient under the graph" checked={v.showStats} onChange={(on) => set("showStats", on)} />
          {fit ? (
            <dl className="pg-stats">
              <div>
                <dt>Gradient</dt>
                <dd>
                  {formatSigFigs(fit.gradient).replace(/^-/, "−")} {gradientUnitText}
                </dd>
              </div>
              <div>
                <dt>y-intercept</dt>
                <dd>
                  {fit.throughOrigin ? "0 (forced)" : `${formatSigFigs(fit.intercept).replace(/^-/, "−")} ${v.yUnit}`}
                </dd>
              </div>
              <div>
                <dt
                  title={
                    fit.throughOrigin
                      ? "Measured about zero, the convention for a line forced through the origin — it reads higher than an ordinary R²."
                      : "How much of the spread the line accounts for."
                  }
                >
                  R²
                </dt>
                <dd>{formatFixed(fit.r2, 4)}</dd>
              </div>
            </dl>
          ) : (
            <p className="muted pg-note tail">
              {v.showFit ? "Two readings at different x values will give a line." : "The line is switched off."}
            </p>
          )}
        </div>

        <div className="panel">
          <h3>Labels</h3>
          <TextField label="Title" value={v.title} onChange={(t) => set("title", t)} placeholder="e.g. Force vs extension" />
          <TextField label="x-axis" value={v.xLabel} onChange={(t) => set("xLabel", t)} placeholder="e.g. Extension" />
          <TextField label="x unit" value={v.xUnit} onChange={(t) => set("xUnit", t)} placeholder="m" width={90} />
          <TextField label="y-axis" value={v.yLabel} onChange={(t) => set("yLabel", t)} placeholder="e.g. Force" />
          <TextField label="y unit" value={v.yUnit} onChange={(t) => set("yUnit", t)} placeholder="N" width={90} />
        </div>

        <div className="panel">
          <h3>The sheet</h3>
          <CheckField label="Start both axes at zero" checked={v.startAtZero} onChange={(on) => set("startAtZero", on)} />
          <CheckField label="Show gridlines" checked={v.showGrid} onChange={(on) => set("showGrid", on)} />
          <label className="pg-field">
            <span className="pg-field-label">Width (mm)</span>
            <DecimalInput min={60} max={250} value={v.widthMm} width={90} onChange={(n) => set("widthMm", n)} />
          </label>
          <label className="pg-field">
            <span className="pg-field-label">Height (mm)</span>
            <DecimalInput min={50} max={250} value={v.heightMm} width={90} onChange={(n) => set("heightMm", n)} />
          </label>
          <label className="pg-field">
            <span className="pg-field-label">Points</span>
            <input type="color" value={v.pointColor} onChange={(e) => set("pointColor", e.target.value)} />
          </label>
          <label className="pg-field">
            <span className="pg-field-label">Best-fit line</span>
            <input type="color" value={v.lineColor} onChange={(e) => set("lineColor", e.target.value)} />
          </label>
        </div>
      </div>

      <div className="pg-preview">
        {layout.empty ? (
          <div className="pg-empty muted">
            <b>No readings yet</b>
            <p>Type a pair into the table, or paste two columns from a spreadsheet.</p>
            <button onClick={loadExample}>
              <Icon name="show_chart" size={20} /> Try an example
            </button>
          </div>
        ) : (
          <canvas ref={canvasRef} className="pg-canvas" role="img" aria-label={`${v.title || "Graph"}: ${v.yLabel || "y"} against ${v.xLabel || "x"}, ${readings.length} readings`} />
        )}
      </div>
    </div>
  );
}
