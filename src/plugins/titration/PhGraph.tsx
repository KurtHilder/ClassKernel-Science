import { useMemo } from "react";
import { formatFixed, formatNumber } from "../numbers";
import { EquivalencePoint, Indicator, Setup, curve } from "./chemistry";
import { Note, Place, placeNotes } from "./notes";
import { BURETTE_CAPACITY, Reading } from "./titrationStore";

/**
 * pH against volume added, drawn as a probe would trace it: only up to the
 * volume run in so far, unless the whole curve is asked for. Equivalence
 * points as dashed lines (when revealed), the indicator's range as a band.
 */
export default function PhGraph({
  setup,
  added,
  currentPH,
  showWhole,
  equivalence,
  indicator,
  readings,
  big = false,
  phone = false,
}: {
  setup: Setup;
  added: number;
  currentPH: number;
  showWhole: boolean;
  equivalence: EquivalencePoint[] | null;
  indicator: Indicator | null;
  readings: Reading[];
  /** Teacher mode: bigger text, a thicker curve, and a gold dot where it is now. */
  big?: boolean;
  /** A narrower picture, in which the writing comes out twice as big. */
  phone?: boolean;
}) {
  const k = phone ? 1.2 : big ? 1.35 : 1;
  const W = phone ? 440 : 640;
  const H = phone ? 340 : 360;
  const left = phone ? 48 : big ? 62 : 52;
  const right = phone ? 14 : 16;
  const top = 16;
  const bottom = phone ? 50 : big ? 54 : 44;
  const plotW = W - left - right;
  const plotH = H - top - bottom;
  const x = (v: number) => left + (v / BURETTE_CAPACITY) * plotW;
  const y = (pH: number) => top + plotH - (pH / 14) * plotH;

  const points = useMemo(() => curve(setup, BURETTE_CAPACITY, 0.1), [setup]);
  const drawn = showWhole ? points : points.filter((p) => p.volume <= added + 1e-9);

  // The notes: at the equivalence points and at the indicator's range.
  const size = 11 * k;
  const shown = (equivalence ?? []).filter((e) => e.volume <= BURETTE_CAPACITY);
  const notes: Note[] = shown.map((e) => {
    const after: Array<Omit<Place, "y">> = [{ x: x(e.volume) + 4, anchor: "start" }];
    const before: typeof after = [{ x: x(e.volume) - 4, anchor: "end" }];
    // Three rows at the top of the line, three at its foot.
    const rows = [0, 1, 2].map((row) => top + 12 * k + row * 1.45 * size).concat([0, 1, 2].map((row) => top + plotH - 6 - row * 1.45 * size));
    return {
      text: `${equivalence!.length > 1 ? `Eq ${e.step}: ` : "Eq: "}${formatFixed(e.volume, 2)} cm³, pH ${formatFixed(e.pH, 1)}`,
      places: (e.volume > BURETTE_CAPACITY * 0.7 ? [...before, ...after] : [...after, ...before]).flatMap((side) => rows.map((y) => ({ ...side, y }))),
    };
  });
  if (indicator) {
    const [above, below] = [y(indicator.high) - 4, y(indicator.low) + 4 + 0.8 * size];
    const [end, start]: Array<Omit<Place, "y">> = [{ x: left + plotW - 6, anchor: "end" }, { x: left + 6, anchor: "start" }];
    notes.push({
      text: `${indicator.name} ${formatNumber(indicator.low, 1)}–${formatNumber(indicator.high, 1)}`,
      places: [{ ...end, y: above }, { ...start, y: above }, { ...end, y: below }, { ...start, y: below }],
    });
  }
  const places = placeNotes(notes, size, {
    curve: points.map((p) => [x(p.volume), y(p.pH)]),
    lines: shown.map((e) => x(e.volume)),
    left,
    right: left + plotW,
  });
  const note = (i: number, colour: string) => (
    <text x={places[i].x} y={places[i].y} textAnchor={places[i].anchor} fontSize={size} fill={colour} stroke="#fff" strokeWidth={3} strokeLinejoin="round" paintOrder="stroke">
      {notes[i].text}
    </text>
  );
  const path = drawn.map((p, i) => `${i === 0 ? "M" : "L"} ${x(p.volume).toFixed(1)} ${y(p.pH).toFixed(1)}`).join(" ");

  return (
    <svg className="ti-graph" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="pH against volume added">
      <rect x={left} y={top} width={plotW} height={plotH} fill="#fff" stroke="#c0c9c0" />
      {/* Gridlines */}
      {Array.from({ length: 15 }, (_, i) => (
        <g key={`y${i}`}>
          <line x1={left} x2={left + plotW} y1={y(i)} y2={y(i)} stroke={i === 7 ? "#9aa3ad" : "#eef1f4"} strokeWidth={1} />
          {i % 2 === 0 && (
            <text x={left - 8} y={y(i) + 4} textAnchor="end" fontSize={12 * k} fill="#414942">
              {i}
            </text>
          )}
        </g>
      ))}
      {Array.from({ length: BURETTE_CAPACITY / 5 + 1 }, (_, i) => (
        <g key={`x${i}`}>
          <line x1={x(i * 5)} x2={x(i * 5)} y1={top} y2={top + plotH} stroke="#eef1f4" strokeWidth={1} />
          {i % 2 === 0 && (
            <text x={x(i * 5)} y={top + plotH + 18 * k} textAnchor="middle" fontSize={12 * k} fill="#414942">
              {i * 5}
            </text>
          )}
        </g>
      ))}
      <text x={left + plotW / 2} y={H - 8 * k} textAnchor="middle" fontSize={13 * k} fill="#1d2733">
        Volume added from the burette (cm³)
      </text>
      <text x={14 * k} y={top + plotH / 2} textAnchor="middle" fontSize={13 * k} fill="#1d2733" transform={`rotate(-90 ${14 * k} ${top + plotH / 2})`}>
        pH
      </text>
      {/* The indicator's range */}
      {indicator && (
        <g>
          <rect x={left} y={y(indicator.high)} width={plotW} height={y(indicator.low) - y(indicator.high)} fill={indicator.baseColour} opacity={0.18} />
          {note(shown.length, "#414942")}
        </g>
      )}
      {/* Equivalence points: all the lines, then the notes over them */}
      {shown.map((e) => (
        <line key={e.step} x1={x(e.volume)} x2={x(e.volume)} y1={top} y2={top + plotH} stroke="#9c2f1f" strokeDasharray="5 4" strokeWidth={1.2} />
      ))}
      {shown.map((e, i) => (
        <g key={e.step}>{note(i, "#9c2f1f")}</g>
      ))}
      {/* The curve */}
      {drawn.length > 1 && <path d={path} fill="none" stroke="#1f5fbf" strokeWidth={2.2 * k} />}
      {/* Recorded readings */}
      {readings.map((r, i) => (
        <g key={i} stroke="#1d2733" strokeWidth={1.4}>
          <line x1={x(r.volume) - 4} x2={x(r.volume) + 4} y1={y(r.pH) - 4} y2={y(r.pH) + 4} />
          <line x1={x(r.volume) - 4} x2={x(r.volume) + 4} y1={y(r.pH) + 4} y2={y(r.pH) - 4} />
        </g>
      ))}
      {/* Where we are */}
      <circle cx={x(added)} cy={y(currentPH)} r={big ? 8 : 5} fill={big ? "#d1ad53" : "#e3399a"} stroke={big ? "#1d2733" : "#fff"} strokeWidth={1.5} />
    </svg>
  );
}
