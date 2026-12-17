import { POPE } from './cathedral.ts';
import type { SharkPose } from './land-shark.ts';
import type { ShotPoint } from './presence-protocol.ts';
import { WATER } from './terrain.ts';

export const GAME_SHOT_RANGE = 65;

export function rayBox(
  origin: ShotPoint,
  direction: ShotPoint,
  minimum: ShotPoint,
  maximum: ShotPoint,
  limit: number,
) {
  let entry = 0;
  let exit = limit;
  for (let axis = 0; axis < 3; axis++) {
    const component = direction[axis];
    if (Math.abs(component) < 1e-8) {
      if (origin[axis] < minimum[axis] || origin[axis] > maximum[axis])
        return undefined;
      continue;
    }
    const a = (minimum[axis] - origin[axis]) / component;
    const b = (maximum[axis] - origin[axis]) / component;
    entry = Math.max(entry, Math.min(a, b));
    exit = Math.min(exit, Math.max(a, b));
    if (entry > exit) return undefined;
  }
  return entry;
}

// In the resting pose the Pope faces east. Split the robes, arms, staff
// and mitre so a shot over a shoulder can pass through to the altar.
const popeParts: readonly [ShotPoint, ShotPoint][] = [
  [
    [-0.24, 0, -0.34],
    [0.27, 1.29, 0.34],
  ],
  [
    [-0.18, 0.82, -0.46],
    [0.4, 1.29, 0.46],
  ],
  [
    [0.17, 1.23, -0.5],
    [0.38, 1.5, -0.29],
  ],
  [
    [0.42, 0, 0.35],
    [0.5, 2.13, 0.42],
  ],
  [
    [0.42, 1.68, 0.21],
    [0.5, 2.01, 0.55],
  ],
  [
    [-0.22, 1.28, -0.22],
    [0.23, 1.9, 0.22],
  ],
  [
    [-0.22, 1.9, -0.13],
    [0.23, 2.2, 0.13],
  ],
];

export function popeHitDepth(
  origin: ShotPoint,
  direction: ShotPoint,
  limit: number,
) {
  const local: ShotPoint = [
    origin[0] - POPE.x,
    origin[1] - POPE.y,
    origin[2] - POPE.z,
  ];
  let nearest: number | undefined;
  for (const [min, max] of popeParts) {
    const depth = rayBox(local, direction, min, max, nearest ?? limit);
    if (depth !== undefined) nearest = depth;
  }
  return nearest;
}

export function sharkHitDepth(
  origin: ShotPoint,
  direction: ShotPoint,
  shark: SharkPose,
  limit: number,
) {
  if (shark.dying) return undefined;
  const { x, y, z, yaw } = shark;
  const cos = Math.cos(yaw);
  const sin = Math.sin(yaw);
  const transform = ([x, y, z]: ShotPoint): ShotPoint => [
    cos * x + sin * z,
    y,
    cos * z - sin * x,
  ];
  return rayBox(
    transform([origin[0] - x, origin[1] - y, origin[2] - z]),
    transform(direction),
    [-0.52, shark.inWater ? WATER - y : 0, -1.36],
    [0.52, 2.22, 1.75],
    limit,
  );
}
