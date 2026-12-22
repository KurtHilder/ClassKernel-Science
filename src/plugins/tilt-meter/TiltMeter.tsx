import { useEffect, useRef, useState } from "react";
import Icon from "../../components/Icon";
import { formatFixed } from "../numbers";
import { SensorLayout, SensorMessage, StartStop, useSensor } from "../shared/SensorKit";
import { Vec3, lowPassVec } from "../shared/sensors";
import { sameShape, useKept } from "../shared/useKept";
import { MAX_TRIALS, SMOOTHING, Trial, average, bubble, muFor, rampAngle, trialFor } from "./tilt";
import "./tilt-meter.css";

/** How often the numbers on screen change (the readings come in about 60 times a second). */
const SHOW_MS = 100;
const deg = (a: number) => `${formatFixed(a, 1)}°`;
const two = (n: number) => formatFixed(n, 2);

/** A spirit level: the bubble drifts to the higher edge; the rings are 10° and 20°. */
function Level({ x, y, live }: { x: number; y: number; live: boolean }) {
  const R = 88;
  return (
    <svg className="tm-level" viewBox="0 0 200 200" role="img" aria-label="Spirit level">
      <circle cx="100" cy="100" r={R + 6} className="tm-level-face" />
      <circle cx="100" cy="100" r={(R * 10) / 30} className="tm-level-ring" />
      <circle cx="100" cy="100" r={(R * 20) / 30} className="tm-level-ring" />
      <line x1="100" y1="12" x2="100" y2="188" className="tm-level-ring" />
      <line x1="12" y1="100" x2="188" y2="100" className="tm-level-ring" />
      {live && <circle cx={100 + x * R} cy={100 + y * R} r="15" className="tm-level-bubble" />}
    </svg>
  );
}

/**
 * The tilt meter: the ramp's angle from the phone's accelerometer, with μs =
 * tan θ for each trial and their average.
 */
export default function TiltMeter() {
  const g = useRef<Vec3 | null>(null);
  const largestRef = useRef<number | null>(null);
  // The zero and the trials are kept by the tab, over a reload too: a phone may drop a page while another app is open.
  const [zero, setZero] = useKept<Vec3 | null>("tilt-meter", "zero", null, (v) => v === null || sameShape(v, { x: 0, y: 0, z: 0 }));
  const [shown, setShown] = useState<{ angle: number; x: number; y: number } | null>(null);
  const [largest, setLargest] = useKept<number | null>("tilt-meter", "largest", null, (n) => n === null || typeof n === "number");
  const [trials, setTrials] = useKept<Trial[]>("tilt-meter", "trials", [], (ts) => sameShape(ts, [trialFor(0)]));
  const zeroRef = useRef(zero);
  zeroRef.current = zero;

  const sensor = useSensor("motion", (r) => {
    if (r.withGravity) g.current = lowPassVec(g.current, r.withGravity, SMOOTHING);
  });

  // A few times a second: the angle, the bubble, and the largest angle so far.
  useEffect(() => {
    if (sensor.state !== "running") return;
    const timer = window.setInterval(() => {
      const now = g.current;
      if (!now) return;
      const angle = rampAngle(now, zeroRef.current);
      const b = bubble(now, zeroRef.current);
      setShown({ angle, ...b });
      if (largestRef.current === null || angle > largestRef.current) {
        largestRef.current = angle;
        setLargest(angle);
      }
    }, SHOW_MS);
    return () => window.clearInterval(timer);
  }, [sensor.state]);

  const resetLargest = () => {
    largestRef.current = null;
    setLargest(null);
  };
  const start = () => {
    g.current = null;
    resetLargest();
    setShown(null);
    void sensor.start();
  };
  const keep = () => {
    if (largest === null) return;
    setTrials((ts) => [...ts, trialFor(largest)].slice(-MAX_TRIALS));
    resetLargest();
  };
  const setZeroHere = () => {
    if (!g.current) return;
    setZero({ ...g.current });
    resetLargest();
  };

  const live = sensor.state === "running" && shown !== null;
  const avg = average(trials);

  const notes = (
    <>
      <h3>The friction practical</h3>
      <ol>
        <li>
          Lay the phone flat on the bench, screen up, press <b>Start</b>, then <b>Set zero</b>. This takes out the bench's
          own slope and the phone's camera bump.
        </li>
        <li>Lay it on the ramp the same way round, beside the block's path.</li>
        <li>Raise the ramp slowly and steadily, and stop the moment the block starts to slide.</li>
        <li>
          Press <b>Keep this trial</b>: the largest angle is kept, with μ<sub>s</sub> = tan θ. Lower the ramp and repeat
          for an average.
        </li>
      </ol>
      <p>
        Why tan θ: just before it slips, static friction is at its maximum, μ<sub>s</sub>F<sub>N</sub>, and balances
        mg sin θ, while F<sub>N</sub> = mg cos θ. So μ<sub>s</sub> = sin θ / cos θ = tan θ, whatever the block's mass.
      </p>
    </>
  );

  return (
    <SensorLayout className="tilt-meter" why="The Tilt Meter reads the phone's accelerometer, which laptops don't have." notes={notes}>
      <div className="panel sensor-readout">
        <div className="sensor-big" aria-live="off">{live ? deg(shown.angle) : "—"}</div>
        <div className="sensor-caption">to the horizontal{zero ? ", from the bench" : ""}</div>
        <div className="sensor-mid">tan θ = {live ? two(muFor(shown.angle)) : "—"}</div>
        <Level x={shown?.x ?? 0} y={shown?.y ?? 0} live={live} />
        <StartStop on={sensor.on} busy={sensor.state === "asking"} onStart={start} onStop={sensor.stop} />
        <SensorMessage state={sensor.state} kind="motion" />
      </div>

      <div className="panel">
        <h3>The trials</h3>
        <div className="sensor-stats">
          <span>Largest angle since the last trial</span>
          <b className="tm-largest">{largest === null ? "—" : `${deg(largest)}  (μₛ = ${two(muFor(largest))})`}</b>
        </div>
        <div className="sensor-row tm-trial-buttons">
          <button className="primary" onClick={keep} disabled={largest === null}>
            Keep this trial
          </button>
          <button onClick={resetLargest} disabled={largest === null}>
            Redo this trial
          </button>
        </div>
        {trials.length > 0 && (
          <table className="sensor-trials tm-trials">
            <thead>
              <tr>
                <th>Trial</th>
                <th>θ</th>
                <th>
                  μ<sub>s</sub> = tan θ
                </th>
                <th aria-label="Remove" />
              </tr>
            </thead>
            <tbody>
              {trials.map((t, i) => (
                <tr key={i}>
                  <td>{i + 1}</td>
                  <td>{deg(t.angle)}</td>
                  <td>{two(t.mu)}</td>
                  <td>
                    <button className="small icon-only danger" aria-label={`Remove trial ${i + 1}`} onClick={() => setTrials((ts) => ts.filter((_, j) => j !== i))}>
                      <Icon name="close" size={16} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
            {avg && trials.length > 1 && (
              <tfoot>
                <tr>
                  <td>Average</td>
                  <td>{deg(avg.angle)}</td>
                  <td>{two(avg.mu)}</td>
                  <td />
                </tr>
              </tfoot>
            )}
          </table>
        )}
        {trials.length > 1 && (
          <>
            <p className="muted sensor-note">The average μₛ is the mean of each trial's tan θ.</p>
            <div className="sensor-row tm-trial-buttons">
              <button onClick={() => setTrials([])}>Clear the trials</button>
            </div>
          </>
        )}
      </div>

      <div className="panel">
        <h3>Zero</h3>
        <div className="sensor-row">
          <button onClick={setZeroHere} disabled={sensor.state !== "running"}>
            Set zero on the bench
          </button>
          {zero && <button onClick={() => setZero(null)}>Clear zero</button>}
        </div>
        <p className="muted sensor-note tm-zero-state">
          {zero
            ? "Zeroed: angles are measured from the phone as it lay on the bench."
            : "Not zeroed: angles are measured from the phone's own flat. Zero it on the bench for the best reading."}
        </p>
      </div>
    </SensorLayout>
  );
}
