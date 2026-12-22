import { Page } from "@playwright/test";

// Made-up sensor readings for the phone-sensor tools, for the browser tests and the
// guide's pictures: a laptop has no accelerometer or compass, so these send the
// events a phone would, about 60 a second. Each call replaces the last stream.

/** A phone tilted `deg` degrees up a ramp, its top end raised, as the accelerometer reports it. */
export async function tiltTo(page: Page, deg: number) {
  await page.evaluate((deg) => {
    const w = window as unknown as { feed?: number };
    clearInterval(w.feed);
    const r = (deg * Math.PI) / 180;
    w.feed = window.setInterval(() => {
      const g = { x: 0, y: 9.81 * Math.sin(r), z: 9.81 * Math.cos(r) };
      window.dispatchEvent(new DeviceMotionEvent("devicemotion", { accelerationIncludingGravity: g, acceleration: { x: 0, y: 0, z: 0 }, interval: 16 }));
    }, 16);
  }, deg);
}

/** A phone lying flat in a lift, feeling `g` (m·s⁻²) of gravity plus the lift's acceleration, give or take `jitter`. */
export async function feel(page: Page, g: number, jitter = 0) {
  await page.evaluate(([g, jitter]) => {
    const w = window as unknown as { feed?: number };
    clearInterval(w.feed);
    w.feed = window.setInterval(() => {
      const z = g + (Math.random() - 0.5) * jitter;
      window.dispatchEvent(new DeviceMotionEvent("devicemotion", { accelerationIncludingGravity: { x: 0, y: 0, z }, acceleration: { x: 0, y: 0, z: z - 9.8 }, interval: 16 }));
    }, 16);
  }, [g, jitter]);
}

/** A phone lying flat whose top points `heading` degrees clockwise of magnetic north (Chrome's absolute orientation). */
export async function headTo(page: Page, heading: number) {
  await page.evaluate((heading) => {
    const w = window as unknown as { feed?: number };
    clearInterval(w.feed);
    w.feed = window.setInterval(() => {
      window.dispatchEvent(new DeviceOrientationEvent("deviceorientationabsolute", { alpha: (360 - heading) % 360, beta: 0, gamma: 0, absolute: true }));
    }, 16);
  }, heading);
}

/** Stop the readings, as if the phone had gone quiet. */
export async function stopFeeding(page: Page) {
  await page.evaluate(() => clearInterval((window as unknown as { feed?: number }).feed));
}

/**
 * In place of the microphone, a pure tone (1 000 Hz to start) whose pitch the
 * test sets with `pitchTo`. Takes effect from the next page load.
 */
export async function fakeTone(page: Page) {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      const ctx = new AudioContext();
      const tone = ctx.createOscillator();
      tone.frequency.value = 1000;
      const out = ctx.createMediaStreamDestination();
      tone.connect(out);
      tone.start();
      (window as unknown as { tone: OscillatorNode }).tone = tone;
      return out.stream;
    };
  });
}

type Asked = "microphone" | "sensors" | "screen";

/**
 * A browser that asks before it switches anything on, as an iPhone does: the microphone, the motion sensors and compass,
 * and the lock that keeps the screen on all wait until the test calls `allow`. `stillOn` lists what the page has on.
 * Takes effect from the next page load.
 */
export async function askFirst(page: Page) {
  await page.addInitScript(() => {
    const answers: Record<string, () => void> = {};
    const answer = (asked: string) => new Promise<void>((resolve) => (answers[asked] = resolve));
    const [microphone, sensors, screen] = [answer("microphone"), answer("sensors"), answer("screen")];

    const tracks: MediaStreamTrack[] = [];
    navigator.mediaDevices.getUserMedia = async () => {
      await microphone;
      const { stream } = new AudioContext().createMediaStreamDestination();
      tracks.push(...stream.getTracks());
      return stream;
    };

    for (const event of [DeviceMotionEvent, DeviceOrientationEvent]) {
      Object.assign(event, { requestPermission: () => sensors.then(() => "granted") });
    }
    let listeners: Array<{ type: string; listener: unknown }> = [];
    const add = window.addEventListener.bind(window) as (type: string, listener: unknown, ...rest: unknown[]) => void;
    const remove = window.removeEventListener.bind(window) as typeof add;
    window.addEventListener = (type: string, listener: unknown, ...rest: unknown[]) => {
      if (type.startsWith("device")) listeners.push({ type, listener });
      add(type, listener, ...rest);
    };
    window.removeEventListener = (type: string, listener: unknown, ...rest: unknown[]) => {
      listeners = listeners.filter((l) => l.type !== type || l.listener !== listener);
      remove(type, listener, ...rest);
    };

    let locks = 0;
    navigator.wakeLock.request = async () => {
      await screen;
      locks++;
      return { release: async () => void locks-- } as unknown as WakeLockSentinel;
    };

    Object.assign(window, {
      allow: (asked: string) => answers[asked](),
      stillOn: () => [
        ...tracks.filter((t) => t.readyState === "live").map(() => "microphone"),
        ...listeners.map((l) => l.type),
        ...Array<string>(locks).fill("screen"),
      ],
    });
  });
}

/** The answer `askFirst` waits for: yes. Then half a second for the page to act on it. */
export async function allow(page: Page, ...asked: Asked[]) {
  await page.evaluate((asked) => asked.forEach((window as unknown as { allow: (asked: string) => void }).allow), asked);
  await page.waitForTimeout(500);
}

/** What the page has on, after `askFirst`: each open microphone, each listener for a sensor, and "screen" (kept on). */
export async function stillOn(page: Page): Promise<string[]> {
  return page.evaluate(() => (window as unknown as { stillOn: () => string[] }).stillOn());
}

export async function pitchTo(page: Page, hz: number) {
  await page.evaluate((hz) => ((window as unknown as { tone: OscillatorNode }).tone.frequency.value = hz), hz);
}

/**
 * The fake tone as a buzzer swung in a circle, heard by a phone standing still:
 * `seconds` of a 1 000 Hz buzzer moving at `speed` (m·s⁻¹), one turn a second.
 */
export async function swingTone(page: Page, speed: number, seconds: number) {
  await page.evaluate(([speed, seconds]) => {
    const tone = (window as unknown as { tone: OscillatorNode }).tone;
    const ctx = tone.context;
    const steps = Math.round(seconds * 100);
    const curve = new Float32Array(steps);
    for (let i = 0; i < steps; i++) curve[i] = (1000 * 340) / (340 - speed * Math.sin((2 * Math.PI * i) / 100));
    tone.frequency.setValueCurveAtTime(curve, ctx.currentTime, seconds);
  }, [speed, seconds]);
}
