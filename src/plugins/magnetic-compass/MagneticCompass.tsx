import { useEffect, useRef, useState } from "react";
import { SensorLayout, SensorMessage, StartStop, useSensor } from "../shared/SensorKit";
import { NO_SWINGS, POOR_ACCURACY, Smoothed, Swings, compassPoint, describeSwing, headingOf, needleSwing, smoothHeading, trackSwings } from "./compass";
import "./magnetic-compass.css";

const SHOW_MS = 100;

/**
 * The dial, fixed to the phone (its top is up): the needle points along the
 * field it feels, red end to magnetic north. A dashed line shows where it
 * pointed at zero, and the swing since is shaded.
 */
function Dial({ heading, zero }: { heading: number | null; zero: number | null }) {
  const needle = heading === null ? null : -heading; // degrees clockwise from the phone's top
  const zeroAt = zero === null ? null : -zero;
  const ticks = Array.from({ length: 36 }, (_, i) => i * 10);
  const arc = (() => {
    if (needle === null || zeroAt === null || heading === null || zero === null) return null;
    const swing = needleSwing(heading, zero);
    if (Math.abs(swing) < 0.5) return null;
    const r = 70;
    const p = (deg: number) => {
      const a = ((deg - 90) * Math.PI) / 180;
      return `${100 + r * Math.cos(a)} ${100 + r * Math.sin(a)}`;
    };
    return `M100 100 L${p(zeroAt)} A${r} ${r} 0 ${Math.abs(swing) > 180 ? 1 : 0} ${swing > 0 ? 1 : 0} ${p(zeroAt + swing)} Z`;
  })();
  return (
    <svg className="mc-dial" viewBox="0 0 200 200" role="img" aria-label="Compass needle">
      <circle cx="100" cy="100" r="94" className="mc-face" />
      {ticks.map((d) => (
        <line key={d} x1="100" y1={d % 90 === 0 ? 10 : 12} x2="100" y2={d % 90 === 0 ? 24 : 18} transform={`rotate(${d} 100 100)`} className={d % 90 === 0 ? "mc-tick-big" : "mc-tick"} />
      ))}
      {arc && <path d={arc} className="mc-swing" />}
      {zeroAt !== null && <line x1="100" y1="100" x2="100" y2="22" transform={`rotate(${zeroAt} 100 100)`} className="mc-zero" />}
      {needle !== null && (
        <g transform={`rotate(${needle} 100 100)`}>
          <polygon points="100,24 108,100 92,100" className="mc-north" />
          <polygon points="100,176 108,100 92,100" className="mc-south" />
        </g>
      )}
      <circle cx="100" cy="100" r="6" className="mc-pin" />
    </svg>
  );
}

/** The compass for Oersted's experiment: the needle's swing when a current flows near it. */
export default function MagneticCompass() {
  const sm = useRef<Smoothed | null>(null);
  const accuracy = useRef<number | null>(null);
  const [heading, setHeading] = useState<number | null>(null);
  const [zero, setZero] = useState<number | null>(null);
  const [swings, setSwings] = useState<Swings>(NO_SWINGS);
  const zeroRef = useRef(zero);
  zeroRef.current = zero;

  const sensor = useSensor("heading", (r) => {
    sm.current = smoothHeading(sm.current, r.heading);
    accuracy.current = r.accuracy;
  });

  useEffect(() => {
    if (sensor.state !== "running") return;
    const timer = window.setInterval(() => {
      if (!sm.current) return;
      const h = headingOf(sm.current);
      setHeading(h);
      if (zeroRef.current !== null) setSwings((s) => trackSwings(s, needleSwing(h, zeroRef.current as number)));
    }, SHOW_MS);
    return () => window.clearInterval(timer);
  }, [sensor.state]);

  const start = () => {
    sm.current = null;
    setHeading(null);
    void sensor.start();
  };
  const setZeroHere = () => {
    if (heading === null) return;
    setZero(heading);
    setSwings(NO_SWINGS);
  };

  const live = sensor.state === "running" && heading !== null;
  const swing = live && zero !== null ? needleSwing(heading, zero) : null;
  const poor = accuracy.current !== null && accuracy.current > POOR_ACCURACY;

  const notes = (
    <>
      <h3>Oersted's experiment</h3>
      <ol>
        <li>Keep steel, magnets and other phones away. Lay the phone flat on the bench and press <b>Start</b>.</li>
        <li>
          Turn the phone until the needle points to its top, then lay a straight wire north–south across it (on top of
          the screen, or under the phone). Press <b>Set zero</b>.
        </li>
        <li>
          Switch on the current for a moment (a low-voltage supply, a few amperes, with a resistor or a rheostat: the wire
          gets warm). The needle swings.
        </li>
        <li>Reverse the current: it swings the other way. Move the wire from above the phone to below it: the other way again.</li>
      </ol>
      <p>
        Use the right-hand rule: thumb along the current, fingers curl the way the field goes round the wire. With the
        current flowing north above the phone, the field under the wire points west, so the needle's north end swings
        west.
      </p>
      <p className="muted">
        A phone's compass is near its top, and it settles its heading over a moment or two, so hold the current on long
        enough for the needle to come to rest.
      </p>
    </>
  );

  return (
    <SensorLayout className="magnetic-compass" why="The Magnetic Compass reads the phone's compass, which laptops don't have." notes={notes}>
      <div className="panel sensor-readout">
        {zero === null ? (
          <>
            <div className="sensor-big mc-reading">{live ? `${Math.round(heading)}°` : "—"}</div>
            <div className="sensor-caption">
              {live ? `the phone's top points ${compassPoint(heading)} of magnetic north` : "heading from magnetic north"}
            </div>
          </>
        ) : (
          <>
            <div className="sensor-big mc-reading mc-swing-reading">{swing === null ? "—" : describeSwing(swing)}</div>
            <div className="sensor-caption">the needle's swing since zero</div>
          </>
        )}
        <Dial heading={live ? heading : null} zero={zero} />
        <div className="sensor-caption">The dial turns with the phone: up is the phone's top.</div>
        {poor && (
          <p className="sensor-problem" role="status">
            The phone says its compass needs calibrating: move it slowly in a figure of eight a few times.
          </p>
        )}
        <StartStop on={sensor.on} busy={sensor.state === "asking"} onStart={start} onStop={sensor.stop} />
        <SensorMessage state={sensor.state} kind="heading" />
      </div>

      <div className="panel">
        <h3>Zero and swings</h3>
        <div className="sensor-row">
          <button className="primary" onClick={setZeroHere} disabled={!live}>
            Set zero
          </button>
          {zero !== null && <button onClick={() => setSwings(NO_SWINGS)}>Reset the largest swings</button>}
          {zero !== null && <button onClick={() => setZero(null)}>Clear zero</button>}
        </div>
        {zero !== null && (
          <div className="sensor-stats mc-swings">
            <span>Largest swing clockwise</span>
            <b>{Math.round(swings.clockwise)}°</b>
            <span>Largest swing anticlockwise</span>
            <b>{Math.round(swings.anticlockwise)}°</b>
          </div>
        )}
        <p className="muted sensor-note">
          The phone feels the direction of the field, not its strength: a browser can't read the magnetometer's
          microtesla. A bigger current, or the wire closer, swings the needle further.
        </p>
      </div>
    </SensorLayout>
  );
}
