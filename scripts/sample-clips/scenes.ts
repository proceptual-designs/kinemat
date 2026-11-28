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
/** The pendulum bob's radius, metres. */
export const BOB_R = 0.04;

export const toImage = (x: number, y: number): [number, number] => [X0 + PX_PER_M * x, FLOOR - PX_PER_M * y];

export type Thing = 'ball' | 'cart' | 'bob' | 'carts';

/** A cart drawn in a scene: width and height in metres, colour, and a label (its mass). */
export interface CartLook {
  w: number;
  h: number;
  colour: string;
  label: string;
}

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
  /** For the pendulum: the pivot, world metres, and the length to label (pivot to centre of mass). */
  pivot?: [number, number];
  length?: number;
  /** A second moving object (the collision): its centre each frame, and how both carts look. */
  frames2?: SceneFrame[];
  carts?: [CartLook, CartLook];
  /** Known values for checking an analysis. */
  truth: Record<string, number | string>;
}

function frames(fps: number, seconds: number, at: (t: number) => SceneFrame): SceneFrame[] {
  return Array.from({ length: Math.round(fps * seconds) + 1 }, (_, i) => at(i / fps));
}

/** The frame's left and right edges in world metres (x = 0 is 90 px in from the left). */
export const LEFT_EDGE = -X0 / PX_PER_M;
export const RIGHT_EDGE = (W - X0) / PX_PER_M;

/**
 * A ball resting on the floor for half a second, then thrown at 5 m/s, 55 degrees above the
 * horizontal. It lands, bounces once (vertical coefficient of restitution 0.75, no horizontal
 * loss) and flies out of the right-hand side of the frame. Exact between impacts.
 */
export function projectile(): Scene {
  const fps = 60;
  const v0 = 5;
  const angle = 55;
  const e = 0.75;
  const pause = 0.5;
  const x0 = 0.1;
  const vx = v0 * Math.cos((angle * Math.PI) / 180);
  const vy = v0 * Math.sin((angle * Math.PI) / 180);
  const flight = (2 * vy) / G; // launched from and landing on the floor (contact height)
  // Each bounce leaves the floor at e times its landing speed, so each flight is e times shorter;
  // flights start at these times after the throw (later ones happen off screen).
  const starts: { t0: number; vy: number }[] = [];
  for (let k = 0, t0 = 0, v = vy; k < 20 && v > 0.05; k++, t0 += (2 * v) / G, v *= e) starts.push({ t0, vy: v });
  const at = (t: number): SceneFrame => {
    if (t <= pause) return { x: x0, y: BALL_R };
    const t1 = t - pause;
    let k = starts.length - 1;
    while (k > 0 && starts[k]!.t0 > t1) k--;
    const { t0, vy: v } = starts[k]!;
    const tt = Math.min(t1 - t0, (2 * v) / G);
    return { x: x0 + vx * t1, y: BALL_R + v * tt - 0.5 * G * tt * tt };
  };
  // Run until the ball is fully out of the frame on the right.
  const leaveX = (W - X0) / PX_PER_M + BALL_R + 0.05;
  const seconds = pause + (leaveX - x0) / vx;
  return {
    name: 'projectile',
    title: 'Thrown ball (animated)',
    fps,
    frames: frames(fps, seconds, at),
    thing: 'ball',
    stick: { a: [0.6, 0.004], b: [1.6, 0.004] },
    truth: {
      g: G,
      ax: 0,
      ay: -G,
      vx0: Number(vx.toFixed(6)),
      vy0: Number(vy.toFixed(6)),
      launchAngleDeg: angle,
      speed: v0,
      launchTime: pause,
      flightTime: Number(flight.toFixed(6)),
      restitution: e,
      bounceTime: Number((pause + flight).toFixed(6)),
    },
  };
}

/** A cart rolling at a steady speed along the floor. */
export function constantVelocity(): Scene {
  const fps = 30;
  const v = 0.6;
  const pause = 0.5;
  const x0 = 0.15;
  // Rests, then (an idealised push) moves at a steady 0.6 m/s until the whole cart is out of the frame.
  const seconds = pause + (RIGHT_EDGE + 0.12 + 0.05 - x0) / v;
  return {
    name: 'constant-velocity',
    title: 'Constant velocity (animated)',
    fps,
    frames: frames(fps, seconds, (t) => ({ x: x0 + v * Math.max(0, t - pause), y: 0.07 })),
    thing: 'cart',
    stick: { a: [0.8, -0.06], b: [1.8, -0.06] },
    truth: { startTime: pause, vx: v, vy: 0, ax: 0, ay: 0 },
  };
}

/**
 * A ball dropped from rest that bounces with a coefficient of restitution of 0.75 (a rubber ball):
 * each bounce leaves the floor at 0.75 of the speed it arrived with, so each peak is 0.75^2 = 0.56
 * of the last. Exact between impacts; the bounces stop once a peak would be under 5 mm.
 */
export function freeFall(): Scene {
  const fps = 60;
  const h = 1.3;
  const e = 0.75;
  // Flight segments: start time, start height, start upward speed.
  const segments: { t0: number; y0: number; v0: number }[] = [];
  const impacts: number[] = [];
  const peaks: number[] = [h - BALL_R];
  let t0 = 0;
  let y0 = h;
  let v0 = 0;
  for (let i = 0; i < 40; i++) {
    segments.push({ t0, y0, v0 });
    const tau = (v0 + Math.sqrt(v0 * v0 + 2 * G * (y0 - BALL_R))) / G; // until the ball reaches the floor
    const vImpact = v0 - G * tau;
    t0 += tau;
    impacts.push(t0);
    y0 = BALL_R;
    v0 = -e * vImpact;
    if ((v0 * v0) / (2 * G) < 0.005) break;
    peaks.push((v0 * v0) / (2 * G));
  }
  const rest = t0;
  const at = (t: number): SceneFrame => {
    if (t >= rest) return { x: 1.2, y: BALL_R };
    let k = segments.length - 1;
    while (k > 0 && segments[k]!.t0 > t) k--;
    const sgm = segments[k]!;
    const tt = t - sgm.t0;
    return { x: 1.2, y: Math.max(BALL_R, sgm.y0 + sgm.v0 * tt - 0.5 * G * tt * tt) };
  };
  return {
    name: 'free-fall',
    title: 'Dropped ball (animated)',
    fps,
    frames: frames(fps, rest + 0.4, at),
    thing: 'ball',
    stick: { a: [1.5, 0.0], b: [1.5, 1.0] },
    truth: {
      g: G,
      ay: -G,
      vy0: 0,
      dropHeight: h,
      restitution: e,
      firstImpact: Number(impacts[0]!.toFixed(6)),
      impactTimes: impacts.map((x) => x.toPrecision(9)).join(' '),
      peakHeightsAboveContact: peaks.map((x) => x.toPrecision(9)).join(' '),
    },
  };
}

/**
 * A pendulum: a solid ball of radius 4 cm on a light string, its centre L = 0.6 m below the pivot,
 * released from rest at 25 degrees. A physical pendulum, I = m (L^2 + 2 r^2 / 5) about the pivot,
 * so theta'' = -(g L / (L^2 + 2 r^2 / 5)) sin(theta): the full equation (no small-angle
 * shortcut), solved by RK4 with 0.1 ms steps. No friction or air drag.
 */
export function pendulum(): Scene {
  const fps = 60;
  const L = 0.6;
  const r = BOB_R;
  const theta0 = (25 * Math.PI) / 180;
  const pivot: [number, number] = [1.35, 1.5];
  const seconds = 4;
  const dt = 1e-4;
  const states: { t: number; th: number }[] = [];
  let th = theta0;
  let w = 0;
  const k = (G * L) / (L * L + (2 / 5) * r * r);
  const f = (a: number) => -k * Math.sin(a);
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
    length: L,
    stick: { a: [0.3, 0.004], b: [1.3, 0.004] },
    truth: {
      g: G,
      length: L,
      amplitudeDeg: 25,
      period: Number(period.toFixed(6)),
      bobRadius: r,
      smallAnglePeriod: Number((2 * Math.PI * Math.sqrt(L / G)).toFixed(6)),
      note: 'physical pendulum: solid sphere on a light string; period includes the 25 degree amplitude and the ball size',
    },
  };
}

/**
 * Two carts on a level floor, no friction: cart A (0.50 kg) at 0.8 m/s runs into cart B (1.00 kg)
 * at rest. A perfectly elastic collision (momentum and kinetic energy both conserved), taken as
 * instantaneous when their ends touch:
 *   vA' = (mA - mB) / (mA + mB) vA,  vB' = 2 mA / (mA + mB) vA.
 */
export function collision(): Scene {
  const fps = 30;
  const mA = 0.5;
  const mB = 1.0;
  const vA = 0.8;
  const lookA: CartLook = { w: 0.24, h: 0.08, colour: '#2f6fb0', label: '0.50 kg' };
  const lookB: CartLook = { w: 0.3, h: 0.1, colour: '#1f8a5c', label: '1.00 kg' };
  const pause = 0.5;
  const xA0 = 0.15;
  const xB0 = 0.9;
  const touch = (lookA.w + lookB.w) / 2; // centre-to-centre distance when the ends meet
  const tc = pause + (xB0 - xA0 - touch) / vA;
  const vA2 = ((mA - mB) / (mA + mB)) * vA;
  const vB2 = ((2 * mA) / (mA + mB)) * vA;
  const xAc = xA0 + vA * (tc - pause); // A's centre at the collision
  // A rests, is pushed (idealised) to 0.8 m/s, rebounds; both carts then run out of the frame.
  const outA = tc + (xAc - (LEFT_EDGE - lookA.w / 2 - 0.05)) / -vA2;
  const outB = tc + (RIGHT_EDGE + lookB.w / 2 + 0.05 - xB0) / vB2;
  const seconds = Math.max(outA, outB);
  const a = (t: number): SceneFrame => ({
    x: t <= pause ? xA0 : t <= tc ? xA0 + vA * (t - pause) : xAc + vA2 * (t - tc),
    y: lookA.h / 2 + 0.05,
  });
  const b = (t: number): SceneFrame => ({ x: t <= tc ? xB0 : xB0 + vB2 * (t - tc), y: lookB.h / 2 + 0.05 });
  return {
    name: 'collision',
    title: 'Colliding carts (animated)',
    fps,
    frames: frames(fps, seconds, a),
    frames2: frames(fps, seconds, b),
    thing: 'carts',
    carts: [lookA, lookB],
    stick: { a: [0.3, -0.06], b: [1.3, -0.06] },
    truth: {
      startTime: pause,
      massA: mA,
      massB: mB,
      vA: vA,
      vB: 0,
      vAafter: Number(vA2.toFixed(9)),
      vBafter: Number(vB2.toFixed(9)),
      collisionTime: Number(tc.toFixed(9)),
      momentum: Number((mA * vA).toFixed(9)),
      kineticEnergy: Number((0.5 * mA * vA * vA).toFixed(9)),
      note: 'perfectly elastic, frictionless, instantaneous at contact; positions are the cart centres (the white dots)',
    },
  };
}

export const SCENES = [projectile, constantVelocity, freeFall, pendulum, collision];
