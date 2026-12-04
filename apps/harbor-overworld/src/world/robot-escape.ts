import { EYE_HEIGHT, obstaclePenetration } from './movement.ts';
import {
  ground,
  type Obstacle,
  stationPenetration,
  STATIONS,
  WATER,
} from './terrain.ts';

type Point = { x: number; z: number };

export type KingThreat = { pose: Point; obstacles: readonly Obstacle[] };

// Try direct escape first, then increasingly wide turns around obstructions.
const TURNS = [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6, -6].map(
  (turn) => (turn * Math.PI) / 8,
);
const LOOKAHEAD_STEPS = 24;

function clearStep(from: Point, to: Point, obstacles: readonly Obstacle[]) {
  const floor = ground(to.x, to.z);
  return (
    floor >= WATER &&
    Math.abs(floor - ground(from.x, from.z)) <= 1 &&
    STATIONS.every((station) => stationPenetration(station, to.x, to.z) <= 0) &&
    obstacles.every(
      (obstacle) =>
        floor >= obstacle.top ||
        floor + EYE_HEIGHT <= obstacle.bottom ||
        obstaclePenetration(obstacle, to.x, to.z) <= 0,
    )
  );
}

export function escapeWaypoint(
  from: Point,
  king: KingThreat,
  stride: number,
  yaw: number,
) {
  const dx = from.x - king.pose.x;
  const dz = from.z - king.pose.z;
  const away = dx === 0 && dz === 0 ? yaw : Math.atan2(dx, -dz);
  let shorterStep: Point | undefined;
  for (const turn of TURNS) {
    const angle = away + turn;
    const x = Math.sin(angle) * stride;
    const z = -Math.cos(angle) * stride;
    const next = { x: from.x + x, z: from.z + z };
    if (!clearStep(from, next, king.obstacles)) continue;
    shorterStep ??= next;
    let previous = next;
    for (let sample = 2; sample <= LOOKAHEAD_STEPS; sample++) {
      const lookahead = { x: from.x + x * sample, z: from.z + z * sample };
      if (!clearStep(previous, lookahead, king.obstacles)) break;
      if (sample === LOOKAHEAD_STEPS) return lookahead;
      previous = lookahead;
    }
  }
  return shorterStep;
}
