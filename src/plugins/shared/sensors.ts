// A phone's motion sensors and compass, as a web page can read them: the
// permission an iPhone asks for, the events, keeping the screen awake while a
// tool runs, and telling a phone from a laptop. Shared by the phone-sensor
// tools (the tilt meter, the motion sensor and the compass).
//
// What a browser offers (2026): motion and orientation everywhere (an iPhone
// first asks, after a tap), a compass heading (direction only), and nothing for
// the light sensor, the magnetometer's strength or the barometer.

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/** One reading of the accelerometer, in m·s⁻², along the phone's axes: x to the right, y to the top, z out of the screen. */
export interface MotionReading {
  /** ms, from the event (performance.now's clock). */
  t: number;
  /** Including gravity: lying still, about 9,8 along whichever axis points up. */
  withGravity: Vec3 | null;
  /** Without gravity (the phone works it out with its gyroscope); null on phones without one. */
  linear: Vec3 | null;
}

export interface HeadingReading {
  t: number;
  /** Degrees clockwise from magnetic north, 0 to 360. */
  heading: number;
  /** ± degrees, when the phone says (an iPhone does); null otherwise. */
  accuracy: number | null;
}

export type SensorKind = "motion" | "heading";

export const vecLength = (v: Vec3) => Math.hypot(v.x, v.y, v.z);

function vec(v: DeviceMotionEventAcceleration | null | undefined): Vec3 | null {
  if (!v || v.x == null || v.y == null || v.z == null) return null;
  if (!Number.isFinite(v.x) || !Number.isFinite(v.y) || !Number.isFinite(v.z)) return null;
  return { x: v.x, y: v.y, z: v.z };
}

type Answer = "granted" | "denied";
/** Safari on an iPhone or iPad: a static requestPermission() on the event's class. */
function permissionAsker(cls: unknown): (() => Promise<Answer>) | null {
  const fn = (cls as { requestPermission?: () => Promise<Answer> } | undefined)?.requestPermission;
  return typeof fn === "function" ? () => fn.call(cls) : null;
}

/** Can this browser report motion at all? (A laptop's browser often says yes and then sends nothing.) */
export function sensorsSupported(kind: SensorKind): boolean {
  if (typeof window === "undefined") return false;
  return kind === "motion" ? "DeviceMotionEvent" in window : "DeviceOrientationEvent" in window;
}

/**
 * Ask for the motion sensors, where the browser asks (an iPhone: a pop-up, and
 * only from a tap, so call this straight from the button's click). Elsewhere
 * the answer is yes without a question.
 */
export async function askForSensors(kind: SensorKind): Promise<"granted" | "denied" | "unsupported"> {
  if (!sensorsSupported(kind)) return "unsupported";
  // Both asked at once, inside the tap: an iPhone keeps them as one permission.
  const askers = [permissionAsker(window.DeviceMotionEvent), permissionAsker(window.DeviceOrientationEvent)].filter(
    (a): a is () => Promise<Answer> => a !== null,
  );
  if (!askers.length) return "granted";
  const answers = await Promise.all(askers.map((ask) => ask().catch(() => "denied" as const)));
  return answers.includes("granted") ? "granted" : "denied";
}

/** Every accelerometer reading until the returned function is called. */
export function listenToMotion(onReading: (r: MotionReading) => void): () => void {
  const handler = (e: DeviceMotionEvent) => {
    onReading({ t: e.timeStamp, withGravity: vec(e.accelerationIncludingGravity), linear: vec(e.acceleration) });
  };
  window.addEventListener("devicemotion", handler);
  return () => window.removeEventListener("devicemotion", handler);
}

/** Heading from an orientation event: an iPhone's own compass heading, or an absolute alpha (anticlockwise from north). */
export function headingFrom(e: { alpha: number | null; absolute?: boolean; webkitCompassHeading?: number; webkitCompassAccuracy?: number }, absoluteEvent: boolean): HeadingReading | null {
  if (typeof e.webkitCompassHeading === "number" && Number.isFinite(e.webkitCompassHeading) && e.webkitCompassHeading >= 0) {
    const acc = e.webkitCompassAccuracy;
    return { t: 0, heading: e.webkitCompassHeading % 360, accuracy: typeof acc === "number" && acc >= 0 ? acc : null };
  }
  if ((absoluteEvent || e.absolute) && e.alpha != null && Number.isFinite(e.alpha)) {
    return { t: 0, heading: (360 - e.alpha) % 360, accuracy: null };
  }
  return null;
}

/**
 * Every compass heading until the returned function is called: Chrome sends
 * them as "deviceorientationabsolute", Safari as webkitCompassHeading on
 * "deviceorientation".
 */
export function listenToHeading(onReading: (r: HeadingReading) => void): () => void {
  let absoluteSeen = false;
  const onAbsolute = (e: Event) => {
    const h = headingFrom(e as DeviceOrientationEvent, true);
    if (!h) return;
    absoluteSeen = true;
    onReading({ ...h, t: e.timeStamp });
  };
  const onOrientation = (e: Event) => {
    if (absoluteSeen) return;
    const h = headingFrom(e as DeviceOrientationEvent, false);
    if (h) onReading({ ...h, t: e.timeStamp });
  };
  const hasAbsolute = "ondeviceorientationabsolute" in window;
  if (hasAbsolute) window.addEventListener("deviceorientationabsolute", onAbsolute);
  window.addEventListener("deviceorientation", onOrientation);
  return () => {
    if (hasAbsolute) window.removeEventListener("deviceorientationabsolute", onAbsolute);
    window.removeEventListener("deviceorientation", onOrientation);
  };
}

/**
 * Keep the screen from going dark while a tool runs (a phone on a ramp isn't
 * touched). Asked again when the page comes back into view, since the browser
 * lets go when it's hidden. Returns the function that lets go.
 */
export function keepScreenOn(): () => void {
  let lock: WakeLockSentinel | null = null;
  let wanted = true;
  const ask = async () => {
    if (!wanted || document.visibilityState !== "visible" || !("wakeLock" in navigator)) return;
    try {
      const got = await navigator.wakeLock.request("screen");
      if (wanted) lock = got;
      else await got.release(); // stopped while the browser was asked
    } catch {
      // Not offered (an old browser, low battery): the screen may sleep, nothing worse.
    }
  };
  const onVisible = () => void ask();
  document.addEventListener("visibilitychange", onVisible);
  void ask();
  return () => {
    wanted = false;
    document.removeEventListener("visibilitychange", onVisible);
    void lock?.release().catch(() => undefined);
    lock = null;
  };
}

/** A touch screen without a mouse: a phone or a tablet, where the sensors are. */
export function looksLikeAPhone(): boolean {
  if (typeof window === "undefined" || !window.matchMedia) return false;
  return window.matchMedia("(pointer: coarse)").matches && window.matchMedia("(hover: none)").matches;
}

// ---------- small maths the tools share ----------

/** Smooth a reading towards the next: k near 0 is steady, 1 follows every jitter. */
export function lowPass(prev: number | null, next: number, k: number): number {
  return prev === null ? next : prev + k * (next - prev);
}

export function lowPassVec(prev: Vec3 | null, next: Vec3, k: number): Vec3 {
  if (!prev) return next;
  return { x: prev.x + k * (next.x - prev.x), y: prev.y + k * (next.y - prev.y), z: prev.z + k * (next.z - prev.z) };
}

/** The angle between two directions, in degrees (0 to 180). */
export function angleBetween(a: Vec3, b: Vec3): number {
  const la = vecLength(a);
  const lb = vecLength(b);
  if (la === 0 || lb === 0) return 0;
  const cos = (a.x * b.x + a.y * b.y + a.z * b.z) / (la * lb);
  return (Math.acos(Math.max(-1, Math.min(1, cos))) * 180) / Math.PI;
}
