/**
 * The sample animations' physics (FR-PRJ-06 placeholders). Everything is in metres and seconds,
 * with +y up; `toImage` maps to image pixels (y down). Positions are exact (analytic, or a fine
 * RK4 integration for the pendulum), so the clips double as test fixtures with known answers.
 */

export const W = 960;
export const H = 540;
/** Scene scale: image pixels per metre, the same in every clip. */
export const PX_PER_M = 300;
/** Image x of world x = 0, and image y of the floor (world y = 0). */
export const X0 = 90;
export const FLOOR = 480;
export const G = 9.8;
export const BALL_R = 0.05; // metres

export const toImage = (x: number, y: number): [number, number] => [X0 + PX_PER_M * x, FLOOR - PX_PER_M * y];

export type Thing = 'ball' | 'cart' | 'bob';

export interface SceneFrame {
  /** Centre of the moving object, world metres. */
  x: number;
  y: number;
}

export interface Scene {
  name: string;
  title: string;
  fps: number;
  frames: SceneFrame[];
  thing: Thing;
  /** Metre stick ends in world metres (drawn as a 1 m ruler with 10 cm bands). */
  stick: { a: [number, number]; b: [number, number] };
  /** For the pendulum: the pivot, world metres. */
  pivot?: [number, number];
  /** Known values for checking an analysis. */
  truth: Record<string, number | string>;
}

function frames(fps: number, seconds: number, at: (t: number) => SceneFrame): SceneFrame[] {
  return Array.from({ length: Math.round(fps * seconds) + 1 }, (_, i) => at(i / fps));
}

/** A ball thrown up and to the right from the floor, landing and staying put. */
export function projectile(): Scene {
  const fps = 60;
  const v0 = 5;
  const angle = 55;
  const vx = v0 * Math.cos((angle * Math.PI) / 180);
  const vy = v0 * Math.sin((angle * Math.PI) / 180);
  const y0 = BALL_R;
  const flight = (vy + Math.sqrt(vy * vy + 2 * G * 0)) / G; // back to launch height
  const at = (t: number): SceneFrame => {
    const tt = Math.min(t, flight);
    return { x: 0.1 + vx * tt, y: y0 + vy * tt - 0.5 * G * tt * tt };
  };
  return {
    name: 'projectile',
    title: 'Projectile (animated)',
    fps,
    frames: frames(fps, flight + 0.25, at),
    thing: 'ball',
    stick: { a: [0.6, 0.004], b: [1.6, 0.004] },
    truth: { g: G, ax: 0, ay: -G, vx0: Number(vx.toFixed(6)), vy0: Number(vy.toFixed(6)), launchAngleDeg: angle, speed: v0, flightTime: Number(flight.toFixed(6)) },
  };
}

/** A cart rolling at a steady speed along the floor. */
export function constantVelocity(): Scene {
  const fps = 30;
  const v = 0.6;
  return {
    name: 'constant-velocity',
    title: 'Constant velocity (animated)',
    fps,
    frames: frames(fps, 4, (t) => ({ x: 0.15 + v * t, y: 0.07 })),
    thing: 'cart',
    stick: { a: [0.8, -0.06], b: [1.8, -0.06] },
    truth: { vx: v, vy: 0, ax: 0, ay: 0 },
  };
}

/** A ball dropped from rest, landing and staying put. */
export function freeFall(): Scene {
  const fps = 60;
  const h = 1.3;
  const land = Math.sqrt((2 * (h - BALL_R)) / G);
  const at = (t: number): SceneFrame => {
    const tt = Math.min(t, land);
    return { x: 1.2, y: h - 0.5 * G * tt * tt };
  };
  return {
    name: 'free-fall',
    title: 'Free fall (animated)',
    fps,
    frames: frames(fps, land + 0.3, at),
    thing: 'ball',
    stick: { a: [1.5, 0.0], b: [1.5, 1.0] },
    truth: { g: G, ay: -G, vy0: 0, dropHeight: h, fallTime: Number(land.toFixed(6)) },
  };
}

/**
 * A simple pendulum, L = 0.6 m, released from 25 degrees, solved with the full equation
 * theta'' = -(g / L) sin(theta) (not the small-angle shortcut) by RK4 with 0.1 ms steps.
 */
export function pendulum(): Scene {
  const fps = 60;
  const L = 0.6;
  const theta0 = (25 * Math.PI) / 180;
  const pivot: [number, number] = [1.35, 1.5];
  const seconds = 4;
  const dt = 1e-4;
  const states: { t: number; th: number }[] = [];
  let th = theta0;
  let w = 0;
  const f = (a: number) => -(G / L) * Math.sin(a);
  let lastCross = NaN;
  let firstCross = NaN;
  let crossings = 0;
  for (let i = 0; i * dt <= seconds + 1e-9; i++) {
    const t = i * dt;
    states.push({ t, th });
    const k1t = w, k1w = f(th);
    const k2t = w + (dt / 2) * k1w, k2w = f(th + (dt / 2) * k1t);
    const k3t = w + (dt / 2) * k2w, k3w = f(th + (dt / 2) * k2t);
    const k4t = w + dt * k3w, k4w = f(th + dt * k3t);
    const nth = th + (dt / 6) * (k1t + 2 * k2t + 2 * k3t + k4t);
    const nw = w + (dt / 6) * (k1w + 2 * k2w + 2 * k3w + k4w);
    // Upward zero crossings of theta (moving positively through the bottom) time whole periods.
    if (th < 0 && nth >= 0) {
      const tc = t + dt * (-th / (nth - th));
      if (Number.isNaN(firstCross)) firstCross = tc;
      lastCross = tc;
      crossings++;
    }
    th = nth;
    w = nw;
  }
  const period = crossings > 1 ? (lastCross - firstCross) / (crossings - 1) : NaN;
  const thetaAt = (t: number) => states[Math.min(states.length - 1, Math.round(t / dt))]!.th;
  return {
    name: 'pendulum',
    title: 'Pendulum (animated)',
    fps,
    frames: frames(fps, seconds, (t) => {
      const a = thetaAt(t);
      return { x: pivot[0] + L * Math.sin(a), y: pivot[1] - L * Math.cos(a) };
    }),
    thing: 'bob',
    pivot,
    stick: { a: [0.3, 0.004], b: [1.3, 0.004] },
    truth: {
      g: G,
      length: L,
      amplitudeDeg: 25,
      period: Number(period.toFixed(6)),
      smallAnglePeriod: Number((2 * Math.PI * Math.sqrt(L / G)).toFixed(6)),
    },
  };
}

export const SCENES = [projectile, constantVelocity, freeFall, pendulum];
