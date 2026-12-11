import { DROP_HEIGHT } from './post-marks.ts';
import {
  ground,
  LIGHTHOUSE,
  LIGHTHOUSE_TOP,
  SOUTH_BEACON,
  SOUTH_BEACON_TOP,
} from './terrain.ts';

export const DELIVERY_HOUR_MS = 60 * 60 * 1000;
export const DELIVERY_DURATION_MS = 48_000;
export const DELIVERY_ARRIVAL_MS = 45_000;
const PICKUP_MS = 2_500;
export const ROOF_POST_SCALE = 4;

function departureProgress(elapsed: number) {
  return Math.max(
    0,
    Math.min(
      1,
      (elapsed - DELIVERY_ARRIVAL_MS) /
        (DELIVERY_DURATION_MS - DELIVERY_ARRIVAL_MS),
    ),
  );
}

// The post unfolds on the roof while the robot flies away.
export function deliveryScale(elapsed: number) {
  const t = departureProgress(elapsed);
  return 1 + (ROOF_POST_SCALE - 1) * t * t * (3 - 2 * t);
}

export const DELIVERY_SOURCE = {
  ...SOUTH_BEACON,
  y: ground(SOUTH_BEACON.x, SOUTH_BEACON.z) + SOUTH_BEACON_TOP,
};
export const DELIVERY_ROOF = {
  ...LIGHTHOUSE,
  y: ground(LIGHTHOUSE.x, LIGHTHOUSE.z) + LIGHTHOUSE_TOP,
};

// The robot tows the card off the southern roof, follows the coast past
// the harbor, then rises above the northern lighthouse before setting it down.
const route = [
  DELIVERY_SOURCE,
  { x: 24.5, y: 13, z: 65 },
  { x: 32, y: 10, z: 57 },
  { x: 37, y: 7, z: 42 },
  { x: 32, y: 6, z: 28 },
  { x: 23, y: 6, z: 18 },
  { x: 26, y: 8, z: 1 },
  { x: 32, y: 12.5, z: -19 },
  { x: 32, y: 19, z: -33 },
  { x: 29, y: 19, z: -36 },
  DELIVERY_ROOF,
];

function coordinate(a: number, b: number, c: number, d: number, t: number) {
  return (
    b +
    0.5 *
      t *
      (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)))
  );
}

function alongRoute(progress: number) {
  const last = route.length - 1;
  const position = Math.max(0, Math.min(last, progress * last));
  const index = Math.min(last - 1, Math.floor(position));
  const t = position - index;
  const a = route[Math.max(0, index - 1)];
  const b = route[index];
  const c = route[index + 1];
  const d = route[Math.min(last, index + 2)];
  return {
    x: coordinate(a.x, b.x, c.x, d.x, t),
    y: coordinate(a.y, b.y, c.y, d.y, t),
    z: coordinate(a.z, b.z, c.z, d.z, t),
  };
}

export function deliveryPose(elapsedMs: number) {
  const progress = Math.max(
    0,
    Math.min(1, (elapsedMs - PICKUP_MS) / (DELIVERY_ARRIVAL_MS - PICKUP_MS)),
  );
  const post = alongRoute(progress);
  const before = alongRoute(progress - 0.002);
  const ahead = alongRoute(progress + 0.002);
  const yaw = Math.atan2(ahead.x - before.x, before.z - ahead.z);
  const dx = Math.sin(yaw);
  const dz = -Math.cos(yaw);
  const approach = Math.max(0, Math.min(1, 1 - elapsedMs / PICKUP_MS));
  const departure = departureProgress(elapsedMs);
  const robot = {
    x: post.x + dx * (2.55 + departure * 9),
    y:
      post.y +
      0.62 +
      Math.sin(progress * Math.PI) * 0.42 +
      approach * 0.9 +
      departure * 5,
    z: post.z + dz * (2.55 + departure * 9) - approach * 3.6,
    yaw,
  };
  return {
    post,
    robot,
    tow:
      elapsedMs >= PICKUP_MS && elapsedMs < DELIVERY_ARRIVAL_MS
        ? {
            from: {
              x: robot.x - dx * 0.37,
              y: robot.y + 0.86,
              z: robot.z - dz * 0.37,
            },
            to: { ...post, y: post.y + DROP_HEIGHT },
          }
        : undefined,
  };
}
