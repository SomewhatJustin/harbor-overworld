import { POPE } from './cathedral.ts';
import type { View } from './movement.ts';
import type { Avatar } from './presence.ts';
import {
  DEFAULT_KING_SCALE,
  POPE_STRIKE_MS,
  type ShotPoint,
} from './presence-protocol.ts';

export type PopeReaction = {
  at: number;
  shooter: number;
  muzzle: ShotPoint;
  ownShot: boolean;
};

export function reactionFrame(
  reaction: PopeReaction,
  time: number,
  view: View,
  avatars: readonly Avatar[],
  aspect: number,
  reducedMotion: boolean,
) {
  const { ownShot, shooter, muzzle } = reaction;
  const age = Math.max(0, time - reaction.at / 1000);
  const strike = age - POPE_STRIKE_MS / 1000;
  const victim = avatars.find(({ id }) => id === shooter);
  // The shooter's reign can run out before the bolt lands.
  const scale = victim?.king ? (victim.kingScale ?? DEFAULT_KING_SCALE) : 1;
  const target: ShotPoint = ownShot
    ? [view.x, view.y, view.z]
    : victim
      ? [victim.x, victim.y + 1.48 * scale, victim.z]
      : muzzle;
  const facing = Math.atan2(target[0] - POPE.x, POPE.z - target[2]);
  const furious = age >= 0.11;
  const closeup = ownShot && furious && strike < -0.2;
  let camera = view;
  let eyeX = 0;
  if (closeup) {
    // Keep both eyes in frame from portrait phones to ultrawide screens.
    // This cut is purely a camera effect. The King's position never changes.
    const punch = reducedMotion ? 0 : 0.75 * Math.exp((0.11 - age) * 17);
    const depth = Math.max(0.25, 0.445 / aspect) * (1 + punch);
    const distance = depth + 0.213;
    eyeX = (0.092 * 1.54) / depth;
    camera = {
      x: POPE.x + Math.sin(facing) * distance,
      z: POPE.z - Math.cos(facing) * distance,
      y: POPE.y + 1.479 - depth * 0.14,
      yaw: facing + Math.PI,
      pitch: 0,
    };
  } else if (ownShot && strike >= 0 && !reducedMotion) {
    const kick = 0.044 * Math.exp(-strike * 6);
    camera = {
      ...view,
      pitch: view.pitch + kick * Math.sin(strike * 49),
      yaw: view.yaw + kick * Math.sin(strike * 75),
    };
  }
  return {
    camera,
    age,
    strike,
    ownShot,
    target,
    scale,
    facing,
    furious,
    closeup,
    eyeX,
  };
}

type Frame = ReturnType<typeof reactionFrame>;

export function lightningMesh(frame: Frame, aspect: number) {
  const { camera, target, scale, facing, strike, ownShot } = frame;
  const vertices: number[] = [];
  // Hold each fork for several frames, independent of the display refresh rate.
  let seed = 7241 + Math.floor(18 * frame.age) * 773;
  function jitter() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2147483648 - 1;
  }
  const strength = Math.min(1, Math.max(0, (0.69 - strike) * 3));
  // Give each jagged segment rounded ends so its luminous core stays
  // connected even at a sharp bend. Reuse the world's vertex layout, with
  // three local coordinates in place of RGB and brightness in place of material.
  function segment(a: ShotPoint, b: ShotPoint, r: number) {
    const dx = b[0] - a[0],
      dy = b[1] - a[1],
      dz = b[2] - a[2];
    const vx = camera.x - a[0],
      vy = camera.y - a[1],
      vz = camera.z - a[2];
    const sx = dy * vz - dz * vy;
    const sy = dz * vx - dx * vz;
    const sz = dx * vy - dy * vx;
    const side = Math.hypot(sx, sy, sz);
    const distance = Math.hypot(vx, vy, vz);
    if (side < 1e-7) return;
    const length = side / (distance * r);
    const across = r / side;
    const along = across / distance;
    const point = (p: ShotPoint, u: number, v: number) => {
      vertices.push(
        p[0] + sx * across * u + (vy * sz - vz * sy) * along * v,
        p[1] + sy * across * u + (vz * sx - vx * sz) * along * v,
        p[2] + sz * across * u + (vx * sy - vy * sx) * along * v,
        u,
        v < 0 ? -1 : length + 1,
        length,
        strength,
      );
    };
    point(a, -1, -1);
    point(a, 1, -1);
    point(b, 1, 1);
    point(a, -1, -1);
    point(b, 1, 1);
    point(b, -1, 1);
  }

  function bolt(
    from: ShotPoint,
    to: ShotPoint,
    steps: number,
    scatter: number,
    width: number,
    taper = 0.45,
  ) {
    let a = from;
    for (let i = 1; i <= steps; ++i) {
      const t = i / steps;
      const noise = scatter * Math.sin(t * Math.PI);
      const b: ShotPoint = [
        from[0] + (to[0] - from[0]) * t + jitter() * noise,
        from[1] + (to[1] - from[1]) * t + jitter() * noise,
        from[2] + (to[2] - from[2]) * t + jitter() * noise,
      ];
      segment(a, b, width * 7 * (1 - taper * t));
      a = b;
    }
  }

  const hand: ShotPoint = [
    POPE.x + Math.cos(facing) * 0.37 + Math.sin(facing) * 0.35,
    POPE.y + 1.5,
    POPE.z + Math.sin(facing) * 0.37 - Math.cos(facing) * 0.35,
  ];
  for (let i = 0; i < 7; i++) {
    const r = 0.28 + Math.min(0, strike) * 0.48;
    bolt(
      hand,
      [hand[0] + r * jitter(), hand[1] + r * jitter(), hand[2] + r * jitter()],
      5,
      0.045,
      0.009,
    );
  }
  if (strike >= 0) {
    if (ownShot) {
      // End at the rim of the lens. A bolt straight into the eye projects
      // to a single point and disappears behind the near clipping plane.
      const { x, y, z, pitch, yaw } = camera;
      const range = Math.max(
        0.55,
        Math.hypot(hand[0] - x, hand[1] - y, hand[2] - z),
      );
      for (let i = 0; i < 5; ++i) {
        const angle = (i + 0.13 + jitter() * 0.14) * Math.PI * 0.4;
        const u = Math.cos(angle) * 0.53 * aspect;
        const v = Math.sin(angle) * 0.53;
        const d = 0.55 * Math.cos(pitch) - v * Math.sin(pitch);
        const end: ShotPoint = [
          x + Math.cos(yaw) * u + Math.sin(yaw) * d,
          y + Math.sin(pitch) * 0.55 + v * Math.cos(pitch),
          z + Math.sin(yaw) * u - Math.cos(yaw) * d,
        ];
        // Space the bends evenly in perspective, even for a distant shot.
        let a = hand;
        for (let step = 1; step <= 15; step++) {
          const progress = step / 15;
          const t = progress / (progress + ((1 - progress) * 0.55) / range);
          const depth = range * (1 - t) + 0.55 * t;
          const noise = 0.085 * depth * Math.sin(progress * Math.PI);
          const b: ShotPoint = [
            hand[0] + (end[0] - hand[0]) * t + jitter() * noise,
            hand[1] + (end[1] - hand[1]) * t + jitter() * noise,
            hand[2] + (end[2] - hand[2]) * t + jitter() * noise,
          ];
          segment(a, b, depth * (i % 2 ? 0.03 : 0.057));
          if (step === 6 || step === 10) {
            const r = depth * 0.29;
            bolt(
              b,
              [b[0] + jitter() * r, b[1] + jitter() * r, b[2] + jitter() * r],
              6,
              r * 0.14,
              r * 0.012,
              0.84,
            );
          }
          a = b;
        }
      }
    } else {
      const [x, y, z] = target;
      bolt(hand, target, 24, 0.23, 0.054, 0.1);
      bolt([x + jitter(), y + 14, z + jitter()], target, 24, 0.72, 0.096);
      // Crawl down the King's silhouette to the ground at his current size.
      for (let i = 0; i < 8; i++) {
        const angle = (i * Math.PI) / 4;
        const dx = scale * Math.cos(angle),
          dz = scale * Math.sin(angle);
        const elbow: ShotPoint = [
          x + dx * 0.58,
          y - 0.53 * scale,
          z + dz * 0.58,
        ];
        const foot: ShotPoint = [
          x + dx * 0.36,
          y - 1.46 * scale,
          z + dz * 0.36,
        ];
        bolt(target, elbow, 6, 0.17 * scale, 0.024 * scale);
        bolt(elbow, foot, 9, 0.17 * scale, 0.021 * scale);
        bolt(foot, [x + dx, foot[1], z + dz], 6, 0.13 * scale, 0.013 * scale);
      }
    }
  }
  return new Float32Array(vertices);
}

export const lightningFragment = `
  precision highp float;
  varying vec3 color;
  varying float material;
  void main() {
    float end = color.y - clamp(color.y, 0., color.z);
    float r = min(1., length(vec2(color.x, end)));
    vec3 halo = vec3(.12,.055,.51) * pow(1.-r, 2.);
    vec3 arc = vec3(.15,.53,1.) * pow(1.-r, 7.);
    vec3 core = vec3(.85,.97,1.) * (1. - smoothstep(.04,.15,r));
    gl_FragColor = vec4((halo+arc+core)*material, 1.);
  }
`;
