import type { SharkPose } from './land-shark.ts';
import { choosePatrol, type PatrolChoice } from './lookout-model.ts';
import { WALK_SPEED } from './movement.ts';
import type { Pose } from './presence-protocol.ts';
import { escapeWaypoint, type KingThreat } from './robot-escape.ts';
import { ground, WATER } from './terrain.ts';

export const ROBOT_KINDS = ['courier', 'dockhand', 'lookout'] as const;
export type RobotKind = (typeof ROBOT_KINDS)[number];
export type RobotPose = Pose & {
  kind: RobotKind;
  headYaw: number;
  action:
    | 'walking'
    | 'working'
    | 'greeting'
    | 'yielding'
    | 'sprinting'
    | 'sinking'
    | 'disabled';
};

type Walker = Pose & { id: number };
type Point = Pick<Pose, 'x' | 'z'>;
type Stop = Point & { wait: number; face: number };

const TICK = 1 / 60;
const ATTENTION_RADIUS = 10;
const REACTION_ANIMATION_TICKS = 42;
const RETURN_TICKS = 8 * 60;
const SHARK_NOTICE_RADIUS = 4.5;
const WATER_COOLDOWN = 20 * 60;
const GREETING_COOLDOWN = 18 * 60;
const KING_NOTICE_RADIUS = 12;
const KING_CLEAR_RADIUS = 16;

function stop(x: number, z: number, wait = 0, face = Math.PI / 2): Stop {
  return { x, z, wait, face };
}

// All branches rejoin their route before the next decision. The working stops
// in the shallows give the shark a chance to intercept each robot.
const BOARD = stop(0.5, 10.5, 100, 0);
const COURIER_HUB = stop(2.5, 13.5);
const CRATES = stop(5.5, 12.5, 65, 0);
const COURIER_BEACH = stop(7.5, 16.5);
const NORTH_SHALLOWS = stop(9.5, 16.5, 155);

const DOCK_APPROACH = stop(3.5, 21.5);
const DOCK_INSPECTION = stop(5.5, 21.5, 100, 0);
const STEP_ASIDE = stop(3.5, 20.5, 45, Math.PI);
const DOCK_SHALLOWS = stop(8.5, 21.5, 105, 0);

const LOOKOUT_HUB = stop(2.5, 25.5);
const TRAIL_OVERLOOK = stop(0.5, 23.5, 165, Math.PI);
const BEACH_OVERLOOK = stop(4.5, 27.5, 200);
const BEACH_PATH = stop(2.5, 27.5);
const BEACH_EDGE = stop(5.5, 27.5);
const SOUTH_SHALLOWS = stop(8.5, 27.5, 110);

const NORTH_BOARD_PATH = [
  stop(2.5, 9.5),
  stop(2.5, 4.5),
  stop(3.5, 0.5, 130, 0),
];
const LIGHTHOUSE_PATH = [
  ...NORTH_BOARD_PATH,
  stop(5.5, -2.5),
  stop(9.5, -11.5, 90, Math.PI / 2),
  stop(13.5, -12.5),
  stop(17.5, -19.5),
  stop(19.5, -22.5),
  stop(24.5, -34.5, 145, 0),
];
const WEST_SUPPLY_PATH = [
  stop(2.5, 18.5),
  stop(0.5, 16.5),
  stop(-4.5, 16.5, 110, -Math.PI / 2),
  stop(-7.5, 21.5, 90, Math.PI),
  stop(-2.5, 22.5),
];
const WEST_TRAIL_PATH = [
  ...WEST_SUPPLY_PATH.slice(0, 3),
  stop(-8.5, 11.5),
  stop(-12.5, 10.5, 110, 0),
  stop(-12.5, 11.5),
  stop(-15.5, 14.5),
  stop(-20.5, 16.5),
  stop(-21.5, 21.5, 115, Math.PI / 2),
  stop(-19.5, 23.5),
  ...WEST_SUPPLY_PATH.slice(3),
];
const SOUTH_TRAIL_PATH = [
  stop(0.5, 29.5),
  stop(1.5, 35.5),
  stop(-3.5, 41.5, 150, Math.PI),
];

const LOOKOUT_PATROLS = [
  SOUTH_TRAIL_PATH,
  [
    ...SOUTH_TRAIL_PATH,
    stop(-14.5, 47.5),
    stop(-14.5, 43.5),
    stop(-17.5, 40.5, 160, Math.PI),
  ],
  [
    ...SOUTH_TRAIL_PATH.slice(0, 2),
    stop(11.5, 39.5, 85, Math.PI),
    stop(15.5, 49.5),
    stop(21.5, 61.5, 160, Math.PI),
  ],
];

function roundTrip(path: readonly Stop[], hub: Stop) {
  return [
    ...path,
    ...path
      .slice(0, -1)
      .reverse()
      .map(({ x, z }) => stop(x, z)),
    hub,
  ];
}

function distance(a: Point, b: Point) {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

function bearing(from: Point, to: Point) {
  return Math.atan2(to.x - from.x, from.z - to.z);
}

function angleBetween(current: number, target: number) {
  return Math.atan2(Math.sin(target - current), Math.cos(target - current));
}

function turnToward(current: number, target: number, maxTurn: number) {
  const delta = angleBetween(current, target);
  const yaw = current + Math.max(-maxTurn, Math.min(maxTurn, delta));
  return Math.atan2(Math.sin(yaw), Math.cos(yaw));
}

function nearestWalker(
  pose: Point,
  walkers: readonly Walker[],
  radius = ATTENTION_RADIUS,
  preferredId?: number,
) {
  let nearest: Walker | undefined;
  let range = Infinity;
  for (const walker of walkers) {
    const floor = ground(walker.x, walker.z);
    if (floor < WATER || walker.y > floor + 1) continue;
    const separation = distance(pose, walker);
    if (separation > radius) continue;
    const candidate = separation - (walker.id === preferredId ? 2 : 0);
    if (
      candidate < range ||
      (candidate === range && walker.id < (nearest?.id ?? Infinity))
    ) {
      nearest = walker;
      range = candidate;
    }
  }
  return nearest;
}

const LOOKOUT_TRAVEL_TIMES = LOOKOUT_PATROLS.map((path) => {
  let from = LOOKOUT_HUB;
  let length = 0;
  for (const stop of path) {
    length += distance(from, stop);
    from = stop;
  }
  return Math.min(length / 55, 1);
});

const ROBOT_ROUTES = {
  courier: {
    start: stop(1.4, 13.5, 30, 0),
    hub: COURIER_HUB,
    speed: 3,
    shore: COURIER_BEACH,
    shallows: NORTH_SHALLOWS,
    reactionTicks: 18,
  },
  dockhand: {
    start: stop(3.5, 19.8, 75),
    hub: DOCK_APPROACH,
    speed: 1.9,
    shore: DOCK_INSPECTION,
    shallows: DOCK_SHALLOWS,
    reactionTicks: 8,
  },
  lookout: {
    start: stop(1.5, 22.5, 110, Math.PI),
    hub: LOOKOUT_HUB,
    speed: 2.25,
    shore: BEACH_EDGE,
    shallows: SOUTH_SHALLOWS,
    reactionTicks: 13,
  },
};

class Robot {
  readonly kind: RobotKind;
  readonly id: number;
  private readonly config;
  private position: RobotPose;
  private route: Stop[];
  private wait: number;
  private overlook = false;
  private watching: number | undefined;
  private lookClock = 0;
  private greetingCooldown = 0;
  private rebootIn = 0;
  private contactHeight = 0;
  private waterCooldown = 0;
  private danger = 0;
  private fleeing = false;
  private travelStop: Stop | undefined;
  private sprintLeg = false;
  private readonly retreat: Point[] = [];
  private escapingKing = false;
  private escapeGoal: Point | undefined;
  private rounds = 0;
  private readonly visitedPatrols: (number | undefined)[] = [];

  constructor(kind: RobotKind, id: number) {
    this.kind = kind;
    this.id = id;
    this.config = ROBOT_ROUTES[kind];
    this.position = this.spawn();
    this.route = [this.config.hub];
    this.wait = this.config.start.wait;
  }

  private spawn(): RobotPose {
    const { start } = this.config;
    return {
      kind: this.kind,
      x: start.x,
      y: ground(start.x, start.z),
      z: start.z,
      yaw: start.face,
      headYaw: start.face,
      action: 'working',
    };
  }

  private nextRound(walkers: readonly Walker[]) {
    const { hub } = this.config;
    const walker = nearestWalker(this.position, walkers);
    if (this.kind === 'courier') {
      // Visit the stop farther along the walker's heading first.
      const boardFirst =
        !walker ||
        (BOARD.x - CRATES.x) * Math.sin(walker.yaw) -
          (BOARD.z - CRATES.z) * Math.cos(walker.yaw) >=
          0;
      const waterfront = [
        CRATES,
        COURIER_BEACH,
        NORTH_SHALLOWS,
        COURIER_BEACH,
        CRATES,
        hub,
      ];
      return boardFirst
        ? [BOARD, hub, ...waterfront]
        : [...waterfront, BOARD, hub];
    }
    if (this.kind === 'dockhand') {
      const inspection = [DOCK_INSPECTION, DOCK_SHALLOWS, DOCK_INSPECTION, hub];
      return walker && distance(this.position, walker) <= 2
        ? [STEP_ASIDE, hub, ...inspection]
        : inspection;
    }

    const preferBeach = walker
      ? distance(walker, BEACH_OVERLOOK) < distance(walker, TRAIL_OVERLOOK)
      : this.overlook;
    this.overlook = !preferBeach;
    return [
      ...(preferBeach
        ? [BEACH_PATH, BEACH_OVERLOOK]
        : [TRAIL_OVERLOOK, BEACH_PATH]),
      BEACH_EDGE,
      SOUTH_SHALLOWS,
      BEACH_EDGE,
      BEACH_PATH,
      hub,
    ];
  }

  private excursion(walkers: readonly Walker[]) {
    const { hub } = this.config;
    if (this.rounds === 0) return [];
    if (this.kind === 'courier') {
      const trip = this.rounds % 3;
      if (trip === 1) return roundTrip(NORTH_BOARD_PATH, hub);
      if (trip === 2) return roundTrip(LIGHTHOUSE_PATH, hub);
      return [];
    }
    if (this.kind === 'dockhand') {
      const path = this.rounds % 2 === 0 ? WEST_SUPPLY_PATH : WEST_TRAIL_PATH;
      return [...path, hub];
    }
    const choices = LOOKOUT_PATROLS.map((route, index): PatrolChoice => {
      const end = route[route.length - 1];
      const player = nearestWalker(end, walkers, 24);
      const audience = player ? 1 - distance(player, end) / 24 : 0;
      const nearbyCount = walkers.filter(
        (walker) => distance(end, walker) < 6,
      ).length;
      const lastVisit = this.visitedPatrols[index];
      const age =
        lastVisit === undefined
          ? 1
          : Math.min(1, (this.rounds - lastVisit) / 4);
      return [
        age,
        audience,
        LOOKOUT_TRAVEL_TIMES[index],
        Math.min(1, Math.max(0, nearbyCount - 1) / 3),
      ];
    });
    const patrol = choosePatrol(choices);
    this.visitedPatrols[patrol] = this.rounds;
    return roundTrip(LOOKOUT_PATROLS[patrol], hub);
  }

  get pose() {
    if (
      this.rebootIn === 0 ||
      this.rebootIn > RETURN_TICKS - REACTION_ANIMATION_TICKS
    )
      return { ...this.position };
    return undefined;
  }

  get target() {
    if (this.rebootIn === 0) {
      const { x, y, z, yaw } = this.position;
      return { id: this.id, x, y, z, yaw };
    }
    return undefined;
  }

  disable(action: 'sinking' | 'disabled') {
    if (this.rebootIn > 0) return false;
    this.rebootIn = RETURN_TICKS;
    this.contactHeight = this.position.y;
    this.position = { ...this.position, action };
    this.waterCooldown = WATER_COOLDOWN;
    this.danger = 0;
    this.fleeing = false;
    this.retreat.length = 0;
    this.escapingKing = false;
    this.escapeGoal = undefined;
    return true;
  }

  private reboot() {
    this.rebootIn--;
    if (this.rebootIn === 0) {
      this.position = this.spawn();
      this.route = [this.config.hub];
      this.wait = this.config.start.wait;
      this.watching = undefined;
      this.travelStop = undefined;
    } else if (this.position.action === 'sinking') {
      const progress = Math.min(
        1,
        (RETURN_TICKS - this.rebootIn) / REACTION_ANIMATION_TICKS,
      );
      this.position.y = this.contactHeight * (1 - progress);
    }
  }

  private watch(walker: Walker | undefined, moving: boolean) {
    const pose = this.position;
    const lookingAt = walker && distance(pose, walker) > 0.2;
    let target = lookingAt
      ? bearing(pose, walker)
      : pose.yaw + (moving ? 0 : Math.sin(this.lookClock / 29) * 0.5);
    if (lookingAt && !moving && pose.action === 'greeting')
      pose.yaw = turnToward(pose.yaw, target, 0.065);
    if (moving) target = turnToward(pose.yaw, target, Math.PI * 0.62);
    pose.headYaw = turnToward(pose.headYaw, target, 0.105);
  }

  private evadeKing(king: KingThreat | undefined) {
    const pose = this.position;
    this.escapingKing =
      !!king &&
      distance(pose, king.pose) <
        (this.escapingKing ? KING_CLEAR_RADIUS : KING_NOTICE_RADIUS);
    if (this.escapingKing && king) {
      this.wait = 0;
      const stride = WALK_SPEED * 2 * TICK;
      this.escapeGoal ??= escapeWaypoint(pose, king, stride, pose.yaw);
      if (this.escapeGoal) {
        const remaining = distance(pose, this.escapeGoal);
        const fraction = remaining <= stride ? 1 : stride / remaining;
        const next = {
          x: pose.x + (this.escapeGoal.x - pose.x) * fraction,
          z: pose.z + (this.escapeGoal.z - pose.z) * fraction,
        };
        this.retreat.push({ x: pose.x, z: pose.z });
        this.sprintTo(next);
        if (fraction === 1) this.escapeGoal = undefined;
      } else pose.action = 'working';
      return true;
    }
    this.escapeGoal = undefined;
    const back = this.retreat.at(-1);
    if (!back) return false;
    if (king && distance(this.retreat[0], king.pose) < KING_CLEAR_RADIUS) {
      pose.action = 'working';
      this.watch(undefined, false);
      return true;
    }
    this.retreat.pop();
    this.sprintTo(back);
    return true;
  }

  private sprintTo(next: Point) {
    const pose = this.position;
    const yaw = turnToward(pose.yaw, bearing(pose, next), 0.2);
    this.position = {
      ...pose,
      ...next,
      y:
        pose.y +
        Math.max(-0.16, Math.min(0.16, ground(next.x, next.z) - pose.y)),
      yaw,
      headYaw: turnToward(pose.headYaw, yaw, 0.18),
      action: 'sprinting',
    };
  }

  step(
    walkers: readonly Walker[],
    shark: SharkPose | undefined,
    king?: KingThreat,
  ) {
    if (this.rebootIn > 0) {
      this.reboot();
      return;
    }

    const { shore, shallows, reactionTicks, speed } = this.config;
    const pose = this.position;
    const onLand = ground(pose.x, pose.z) >= WATER;
    if (onLand && this.evadeKing(king)) return;
    this.lookClock = (this.lookClock + 1) % 18000;
    if (this.greetingCooldown > 0) this.greetingCooldown--;
    const walker = nearestWalker(
      pose,
      walkers,
      ATTENTION_RADIUS,
      this.watching,
    );
    this.watching = walker?.id;
    if (this.waterCooldown > 0) this.waterCooldown--;
    const swimmingShark = shark?.inWater && !shark.dying ? shark : undefined;
    const threatened =
      !this.fleeing &&
      swimmingShark &&
      ground(pose.x, pose.z) < WATER &&
      distance(pose, swimmingShark) < SHARK_NOTICE_RADIUS;
    this.danger = threatened ? this.danger + 1 : 0;
    const kingAtShore =
      !onLand &&
      !this.fleeing &&
      king &&
      distance(pose, king.pose) < KING_NOTICE_RADIUS;
    if (this.danger >= reactionTicks || kingAtShore) {
      // Retrace the last approach from the beach to the shallows.
      this.route = this.route.slice(this.route.lastIndexOf(shore));
      this.wait = 0;
      this.waterCooldown = WATER_COOLDOWN;
      this.fleeing = true;
    }
    if (
      walker &&
      !this.fleeing &&
      !threatened &&
      !this.greetingCooldown &&
      onLand &&
      distance(pose, walker) < 3.6
    ) {
      this.greetingCooldown = GREETING_COOLDOWN;
      this.wait = 45;
      pose.action = 'greeting';
    }
    if (this.wait > 0) {
      this.wait--;
      this.watch(walker, false);
      return;
    }

    if (!this.route.length) {
      this.route = this.nextRound(walkers);
      this.route.push(...this.excursion(walkers));
      this.rounds++;
    }
    if (this.route[0] === shallows && distance(pose, shore) < 0.01) {
      if (swimmingShark && distance(shallows, swimmingShark) < 3)
        this.waterCooldown = WATER_COOLDOWN;
      if (this.waterCooldown > 0) this.route = this.route.slice(2);
    }
    const next = this.route[0];
    const remaining = distance(pose, next);
    const travelYaw = remaining > 0 ? bearing(pose, next) : pose.yaw;
    if (this.travelStop !== next) {
      this.travelStop = next;
      this.sprintLeg = remaining >= 4.5 && next !== shallows;
    }
    const sprinting =
      this.fleeing ||
      (this.sprintLeg &&
        remaining > 1.25 &&
        ground(pose.x, pose.z) >= WATER &&
        Math.abs(angleBetween(pose.yaw, travelYaw)) < 0.7);
    const stride =
      (this.fleeing ? WALK_SPEED * 2 : sprinting ? WALK_SPEED * 1.5 : speed) *
      TICK;
    const arrived = remaining <= stride;
    const t = arrived ? 1 : stride / remaining;
    const x = pose.x + (next.x - pose.x) * t;
    const z = pose.z + (next.z - pose.z) * t;
    const floor = Math.max(WATER - 0.5, ground(x, z));
    const y = pose.y + Math.max(-0.12, Math.min(0.12, floor - pose.y));
    const desiredYaw = arrived && next.wait ? next.face : travelYaw;

    this.position = {
      kind: this.kind,
      x,
      y,
      z,
      yaw: turnToward(pose.yaw, desiredYaw, 0.15),
      headYaw: pose.headYaw,
      action: sprinting
        ? 'sprinting'
        : arrived && next.wait
          ? next === STEP_ASIDE
            ? 'yielding'
            : 'working'
          : 'walking',
    };
    if (arrived) {
      this.route.shift();
      this.wait = next.wait;
      this.fleeing = false;
      if (this.position.action === 'sprinting' && this.wait > 0)
        this.position.action = 'working';
    }
    this.watch(this.fleeing ? undefined : walker, !arrived || !this.wait);
  }
}

export class RobotCrew {
  private readonly robots = ROBOT_KINDS.map(
    (kind, index) => new Robot(kind, -1 - index),
  );
  private accumulated = 0;

  get poses() {
    return this.robots.flatMap(({ pose }) => (pose ? [pose] : []));
  }

  get targets() {
    return this.robots.flatMap(({ target }) => (target ? [target] : []));
  }

  step(
    seconds: number,
    walkers: readonly Walker[],
    shark?: SharkPose,
    king?: KingThreat,
  ) {
    this.accumulated += seconds;
    while (this.accumulated + 1e-9 >= TICK) {
      this.accumulated -= TICK;
      for (const robot of this.robots) robot.step(walkers, shark, king);
    }
  }

  eat(victims: readonly number[]) {
    for (const robot of this.robots) {
      if (victims.includes(robot.id)) robot.disable('sinking');
    }
  }

  shoot(target: number | undefined) {
    return (
      this.robots.find(({ id }) => id === target)?.disable('disabled') ?? false
    );
  }
}
