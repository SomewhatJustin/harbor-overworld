import { CATHEDRAL, POPE } from './cathedral.ts';
import { SEAPLANE_BOARDING } from './flight.ts';
import {
  DELIVERY_DURATION_MS,
  DELIVERY_SOURCE,
  deliveryPose,
  deliveryScale,
} from './lighthouse-delivery.ts';
import {
  type CollisionScene,
  type createPlayerMovement,
  EYE_HEIGHT,
} from './movement.ts';
import { DOCK, ground, SOUTH_ARCH, SPAWN, STATIONS } from './terrain.ts';

type Segment = {
  frames: number;
  forward?: number;
  sideways?: number;
  look?: number;
  turn?: number;
  jump?: boolean;
  ascend?: boolean;
  sprint?: boolean;
};
type Scenario = {
  label: string;
  x: number;
  z: number;
  floor?: number;
  yaw?: number;
  pitch?: number;
  stations?: number;
  king?: boolean;
  shootAtEnd?: boolean;
  segments: readonly Segment[];
};

const [boardX, boardZ] = STATIONS[0];

const sprint: Scenario = {
  label: 'Sprint toward the noticeboard',
  x: boardX,
  z: boardZ + 5,
  stations: 1,
  segments: [{ frames: 90, forward: 1, sprint: true }],
};

function cathedralAisle(side: 1 | -1): Scenario {
  const organ = side === -1;
  return {
    label: organ ? 'Cathedral pipe organ' : 'Cathedral votive chapel',
    x: CATHEDRAL.x - 6,
    z: CATHEDRAL.z,
    yaw: -Math.PI / 2,
    pitch: 0.12,
    segments: [
      { frames: 98, sideways: side },
      { frames: 268, forward: 1 },
      { frames: 60, turn: (side * Math.PI) / 3.2, look: organ ? 0.23 : -0.12 },
      { frames: 26, forward: 1 },
    ],
  };
}

export const scenarios = {
  pope: {
    label: 'The Pope strikes back',
    x: POPE.x + 10,
    z: POPE.z,
    yaw: -Math.PI / 2,
    pitch: 0,
    king: true,
    shootAtEnd: true,
    segments: [{ frames: 60, forward: 1, look: -0.33 }, { frames: 38 }],
  },
  cathedral: {
    label: 'Cathedral walk to the Pope',
    ...SPAWN,
    yaw: -Math.PI / 2,
    pitch: 0.34,
    segments: [
      { frames: 142, forward: 1, sprint: true },
      { frames: 90, forward: 1, sprint: true, look: -0.14 },
      { frames: 308, forward: 1 },
      { frames: 89, forward: 1, look: -0.117 },
    ],
  },
  'cathedral-aisle': cathedralAisle(1),
  'cathedral-organ': cathedralAisle(-1),
  'cathedral-gallery': {
    label: 'Cathedral choir gallery',
    x: CATHEDRAL.x - 7.7,
    z: CATHEDRAL.z - 9.15,
    yaw: Math.PI / 2,
    pitch: 0.22,
    segments: [
      { frames: 96, forward: 1 },
      { frames: 60, turn: Math.PI / 3.2 },
      { frames: 34, forward: 1 },
      { frames: 60, turn: Math.PI / 3.2 },
      { frames: 46, forward: 1 },
      { frames: 82, sideways: -1, look: -0.19 },
      { frames: 7, forward: 1 },
    ],
  },
  'lighthouse-delivery': {
    label: 'Watch the lighthouse post delivery',
    x: DELIVERY_SOURCE.x,
    z: DELIVERY_SOURCE.z + 4,
    segments: [],
  },
  robots: {
    label: 'Watch the harbor robots',
    x: -3.5,
    z: 18.5,
    yaw: Math.PI / 2,
    segments: [{ frames: 42, forward: 1 }, { frames: 300 }],
  },
  shooting: {
    label: 'Practice King Mode',
    ...SPAWN,
    segments: [],
  },
  dock: {
    label: 'Visit the harbor dock',
    x: DOCK.start - 0.5,
    z: DOCK.z,
    yaw: Math.PI / 2,
    segments: [],
  },
  seaplane: {
    label: 'Fly the harbor seaplane',
    ...SEAPLANE_BOARDING,
    segments: [],
  },
  noticeboard: {
    label: 'Read a noticeboard',
    x: boardX,
    z: boardZ + 2.5,
    stations: 1,
    segments: [],
  },
  'south-arch': {
    label: 'Walk through the southern stone arch',
    x: SOUTH_ARCH.x,
    z: SOUTH_ARCH.z - 3,
    yaw: Math.PI,
    segments: [{ frames: 90, forward: 1 }],
  },
  'land-shark': {
    label: 'Watch the land shark near the beach',
    x: 3.5,
    z: 29.5,
    yaw: Math.PI / 2,
    segments: [],
  },
  'shark-dock': {
    label: 'Watch the shark swim around the dock',
    x: 12.5,
    z: 15.5,
    yaw: Math.PI * 0.85,
    segments: [],
  },
  'open-water': {
    label: 'Explore far offshore',
    x: 300,
    z: -300,
    yaw: Math.PI / 2,
    segments: [{ frames: 60, forward: 1 }],
  },
  shoreline: {
    label: 'Shoreline round trip',
    x: 6.5,
    z: 17.5,
    segments: [
      { frames: 120, sideways: 1 },
      { frames: 120, sideways: -1 },
    ],
  },
  ledge: {
    label: 'Back away from a steep ledge',
    x: -73.04,
    z: -96.5,
    segments: [{ frames: 4, sideways: -1 }],
  },
  'ledge-drop': {
    label: 'Walk off a three-block ledge',
    x: -70.5,
    z: -93.5,
    segments: [{ frames: 13, sideways: 1 }, { frames: 42 }],
  },
  'king-ascent': {
    label: 'Hold King ascent, then release',
    ...SPAWN,
    king: true,
    segments: [{ frames: 120, ascend: true }, { frames: 100 }],
  },
  sprint,
  'king-sprint': { ...sprint, label: 'Sprint as King', king: true },
  tree: {
    label: 'Escape a tree and walk back into it',
    x: -5.5,
    z: 0.5,
    segments: [
      { frames: 12, sideways: -1 },
      { frames: 24, sideways: 1 },
    ],
  },
  board: {
    label: 'Walk out of an overlapping noticeboard',
    x: boardX,
    z: boardZ,
    stations: 1,
    segments: [{ frames: 12, forward: 1 }],
  },
  'king-jump': {
    label: 'Jump over the noticeboard as King',
    x: boardX,
    z: boardZ + 0.5,
    stations: 1,
    king: true,
    segments: [
      { frames: 12, forward: 1 },
      { frames: 20, jump: true },
      { frames: 20, jump: true },
      { frames: 24, jump: true, forward: 1 },
      { frames: 60, forward: 1 },
    ],
  },
  lighthouse: {
    label: 'Jump over the lighthouse base as King',
    x: 26.5,
    z: -35,
    king: true,
    segments: [
      { frames: 12, forward: 1 },
      { frames: 21, jump: true },
      { frames: 21, jump: true },
      { frames: 21, jump: true },
      { frames: 21, jump: true },
      { frames: 21, jump: true },
      { frames: 21, jump: true },
      { frames: 24, jump: true, forward: 1 },
      { frames: 30, forward: 1 },
    ],
  },
} satisfies Record<string, Scenario>;

export function scenarioByName(name: string): Scenario | undefined {
  return Object.hasOwn(scenarios, name)
    ? scenarios[name as keyof typeof scenarios]
    : undefined;
}

export function scenarioView({
  x,
  z,
  floor = ground(x, z),
  yaw = 0,
  pitch = 0,
}: Scenario) {
  return { x, y: floor + EYE_HEIGHT, z, yaw, pitch };
}

export function lighthouseDemoCamera(elapsed: number) {
  const { post, robot } = deliveryPose(elapsed);
  const opening = Math.max(0, Math.min(1, elapsed / 3_500));
  const landing = Math.max(
    0,
    Math.min(1, (elapsed - DELIVERY_DURATION_MS + 3_500) / 8_000),
  );
  const following = opening * (1 - landing);
  const scale = deliveryScale(elapsed);
  const x = post.x + 3.3 * scale + following * 4.7;
  const y = post.y + 1.45 * scale + following * 2.6;
  const z = post.z + 3.1 * scale + following * 3;
  const targetX = post.x + (robot.x - post.x) * following * 0.48;
  const targetZ = post.z + (robot.z - post.z) * following * 0.48;
  return {
    x,
    y,
    z,
    yaw: Math.atan2(targetX - x, z - targetZ),
    pitch: Math.atan2(
      post.y + 0.87 * scale - y,
      Math.hypot(targetX - x, targetZ - z),
    ),
  };
}

export function* replayScenario(
  player: ReturnType<typeof createPlayerMovement>,
  scenario: Scenario,
  scene: CollisionScene,
  startTime = 0,
) {
  const dt = 1 / 60;
  let frame = 0;
  for (const segment of scenario.segments) {
    if (segment.jump)
      player.jump(startTime + frame * dt * 1000, !!scenario.king);
    for (let i = 0; i < segment.frames; i++) {
      player.step(
        startTime + ++frame * dt * 1000,
        dt,
        {
          forward: segment.forward ?? 0,
          sideways: segment.sideways ?? 0,
          look: segment.look,
          turn: segment.turn,
          ascend: scenario.king && segment.ascend,
          sprint: segment.sprint,
          king: scenario.king,
        },
        scene,
      );
      yield { ...player.view };
    }
  }
}
