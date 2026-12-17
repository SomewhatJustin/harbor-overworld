import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CATHEDRAL, POPE } from './cathedral.ts';
import { fly, parkedPlane } from './flight.ts';
import { createLandShark, LAND_SHARK_SPEED } from './land-shark.ts';
import {
  DELIVERY_ARRIVAL_MS,
  DELIVERY_DURATION_MS,
  DELIVERY_ROOF,
  DELIVERY_SOURCE,
  deliveryPose,
} from './lighthouse-delivery.ts';
import { createLighthouseScene } from './lighthouse-scene.ts';
import { lightningMesh, reactionFrame } from './pope-reaction.ts';
import { visibleDrop } from './post-marks.ts';
import { POPE_STRIKE_MS } from './presence-protocol.ts';
import { choosePatrol } from './lookout-model.ts';
import { sharkHitDepth } from './shot-ray.ts';
import { traceShot } from './shot-trace.ts';
import {
  createPlayerMovement,
  EYE_HEIGHT,
  RESPAWN_RADIUS,
  respawnView,
  WALK_SPEED,
} from './movement.ts';
import { replayScenario, scenarios, scenarioView } from './scenarios.ts';
import { RobotCrew, ROBOT_KINDS } from './robots.ts';
import {
  DOCK,
  ground,
  inWorld,
  ISLAND_BOUNDS,
  makeTerrain,
  MAX_X,
  WATER,
  NOTICE,
  SPAWN,
  STATIONS,
  stationPenetration,
} from './terrain.ts';

const { obstacles } = makeTerrain();

test('a fresh login sees the enlarged roof post from spawn and the harbor trail', () => {
  const scene = createLighthouseScene((post) => ({ post }));
  const latest = { id: 'delivered' };
  scene.update({ now: 1000, count: 1, latest, waiting: { id: 'next' } }, 0);
  const { cards } = scene.frame(100);
  const roof = cards.find(({ notice }) => notice.post === latest).drop;
  assert.equal(roof.y, DELIVERY_ROOF.y);
  for (const view of [SPAWN, { x: 8.5, z: 2.5 }]) {
    assert.ok(visibleDrop(roof, view, 0.1));
    assert.equal(visibleDrop({ ...roof, drawRange: 40 }, view, 0.1), false);
  }
  assert.equal(roof.scale, 4);
});

test('the delivered card expands only after landing and stays enlarged in the archive', () => {
  const scene = createLighthouseScene((post) => ({ post }));
  const post = { id: 'delivery' };
  scene.update({ now: 0, count: 0, trip: { startedAt: 0, post } }, 0);
  const scale = (time) => scene.frame(time).cards[0].drop.scale;
  assert.equal(scale(DELIVERY_ARRIVAL_MS - 1), 1);
  assert.equal(scale(DELIVERY_ARRIVAL_MS), 1);
  assert.equal(scale((DELIVERY_ARRIVAL_MS + DELIVERY_DURATION_MS) / 2), 2.5);
  assert.equal(scale(DELIVERY_DURATION_MS), 4);
  scene.update(
    { now: DELIVERY_DURATION_MS, count: 1, latest: post },
    DELIVERY_DURATION_MS,
  );
  assert.equal(scale(DELIVERY_DURATION_MS + 1), 4);
});

test('the lighthouse robot tows its post clear of terrain between the two roofs', () => {
  assert.deepEqual(deliveryPose(0).post, DELIVERY_SOURCE);
  assert.deepEqual(deliveryPose(DELIVERY_DURATION_MS).post, DELIVERY_ROOF);
  for (let elapsed = 0; elapsed <= DELIVERY_DURATION_MS; elapsed += 40) {
    const { post, robot } = deliveryPose(elapsed);
    assert.ok(Math.hypot(post.x - robot.x, post.z - robot.z) > 2);
    for (const { x, y, z } of [post, robot]) {
      assert.ok(y > ground(x, z));
      for (const obstacle of obstacles) {
        if (y >= obstacle.top - 0.001 || y < obstacle.bottom) continue;
        const dx = Math.abs(x - obstacle.x);
        const dz = Math.abs(z - obstacle.z);
        assert.ok(
          'radius' in obstacle
            ? Math.hypot(dx, dz) >= obstacle.radius
            : dx >= obstacle.halfWidth || dz >= obstacle.halfDepth,
          `route intersects an obstacle at ${x}, ${y}, ${z}`,
        );
      }
    }
  }
});

function replay(scenario) {
  const player = createPlayerMovement(scenarioView(scenario));
  return Array.from(
    replayScenario(player, scenario, {
      obstacles,
      stationCount: scenario.stations ?? 0,
    }),
  );
}

test('king-jump clears a noticeboard that blocks walking', () => {
  const scene = scenarios['king-jump'];
  const frames = replay(scene);
  assert.equal(frames[11].z, frames[0].z);
  assert.ok(
    frames.at(-1).z < scene.z - 1,
    'jumping lets the player cross the board',
  );
});

test('king-ascent rises at 11 units per second while held and falls when released', () => {
  const scene = scenarios['king-ascent'];
  const frames = replay(scene);
  const start = ground(scene.x, scene.z) + EYE_HEIGHT;
  for (let frame = 1; frame < 120; frame++)
    assert.ok(frames[frame].y > frames[frame - 1].y);
  assert.ok(Math.abs(frames[119].y - start - 22) < 1e-9);
  assert.ok(frames[120].y < frames[119].y);
  assert.equal(frames.at(-1).y, start);
});

test('sprinting doubles walking speed for players and gives King an eightfold boost', () => {
  const scene = scenarios.sprint;
  const sprint = replay(scene);
  const king = replay(scenarios['king-sprint']);
  const walk = replay({
    ...scene,
    segments: scene.segments.map((segment) => ({ ...segment, sprint: false })),
  });
  assert.ok(Math.abs(scene.z - sprint[3].z - 2 * (scene.z - walk[3].z)) < 1e-9);
  assert.ok(Math.abs(scene.z - king[3].z - 8 * (scene.z - walk[3].z)) < 1e-9);
  assert.ok(sprint.at(-1).z > scene.z - 5);
  assert.equal(sprint.at(-1).z, sprint[60].z);
  assert.equal(king.at(-1).z, sprint.at(-1).z);
});

test('lighthouse clears the lighthouse footprint with chained King jumps', () => {
  const scene = scenarios.lighthouse;
  const frames = replay(scene);
  assert.equal(frames[11].z, frames[0].z);
  assert.ok(
    frames.at(-1).z < scene.z - 1,
    'jumping lets the player cross the footprint',
  );
});

test('shoreline enters the sea and returns to the same beach', () => {
  const scene = scenarios.shoreline;
  const frames = replay(scene);
  const water = frames[119];
  const land = frames.at(-1);
  assert.ok(ground(water.x, water.z) < WATER);
  assert.ok(Math.abs(land.x - scene.x) < 0.01);
  assert.ok(ground(land.x, land.z) > WATER);
});

test('board lets a regular player walk out of a noticeboard that appeared around them', () => {
  const scene = scenarios.board;
  assert.ok(replay(scene).at(-1).z <= scene.z - 0.42);
});

test('ledge lets a regular player retreat when their footprint overlaps a steep ledge', () => {
  const scene = scenarios.ledge;
  assert.equal(ground(scene.x + 0.18, scene.z), ground(scene.x, scene.z) + 2);
  assert.ok(replay(scene).at(-1).x < -73.18);
});

test('ledge-drop falls under gravity and lands three blocks down', () => {
  const scene = scenarios['ledge-drop'];
  const upper = ground(scene.x, scene.z);
  const lower = ground(scene.x + 1, scene.z);
  assert.equal(upper - lower, 3);
  const frames = replay(scene);
  assert.ok(frames[12].x > scene.x + 0.75, 'the player walks off the ledge');
  assert.ok(frames[12].y > lower + EYE_HEIGHT, 'the player is still falling');
  assert.equal(frames.at(-1).y, lower + EYE_HEIGHT);
});

test('tree lets a regular player walk away while the trunk stays solid', () => {
  const scene = scenarios.tree;
  const trunk = obstacles.find(
    (obstacle) =>
      obstacle.x === scene.x &&
      obstacle.z === scene.z &&
      obstacle.halfWidth === 0.21,
  );
  assert.ok(trunk);
  const frames = replay(scene);
  assert.ok(frames[11].x < trunk.x - trunk.halfWidth - 0.17);
  assert.ok(frames.at(-1).x <= trunk.x - trunk.halfWidth - 0.17);
});

test('the southern path passes through the arch', () => {
  const scene = scenarios['south-arch'];
  const view = replay(scene).at(-1);
  assert.ok(view.z > scene.z + 6);
});

test('the west trail leads up the steps and through the cathedral doors to the Pope', () => {
  const scene = { ...scenarios.cathedral, stations: STATIONS.length };
  const frames = replay(scene);
  assert.equal(scene.x, SPAWN.x);
  for (const [i, frame] of frames.entries()) {
    assert.ok(frame.x < (frames[i - 1] ?? scene).x, 'clear route from spawn');
    assert.ok(Math.abs(frame.z - CATHEDRAL.z) < 0.01);
  }
  const visitor = frames.at(-1);
  assert.ok(visitor.x > POPE.x + 2 && visitor.x < POPE.x + 4);
  assert.ok(Math.abs(visitor.y - EYE_HEIGHT - CATHEDRAL.y) < 1e-6);
  const contact = replay({
    ...scene,
    segments: [...scene.segments, { frames: 80, forward: 1 }],
  }).at(-1);
  assert.ok(contact.x > POPE.x + 0.5 && contact.x < POPE.x + 1);
  const exit = replay({
    ...scene,
    segments: [...scene.segments, { frames: 430, forward: -1, sprint: true }],
  }).at(-1);
  assert.ok(Math.abs(exit.x - SPAWN.x) < 0.1);
});

test('both cathedral aisles connect to the transepts and the space behind the altar', () => {
  for (const scene of [
    scenarios['cathedral-aisle'],
    scenarios['cathedral-organ'],
  ]) {
    const side = scene.segments[0].sideways;
    const crossing = replay(scene).at(-1);
    assert.ok(Math.abs(CATHEDRAL.z - crossing.z - side * 9.71) < 0.1);
    assert.ok(Math.abs(CATHEDRAL.x - crossing.x - 27) < 0.1);
    const back = replay({
      ...scene,
      segments: [
        ...scene.segments.slice(0, 2),
        { frames: 116, forward: 1 },
        { frames: 98, sideways: -side },
      ],
    }).at(-1);
    assert.ok(Math.abs(back.z - CATHEDRAL.z) < 0.1);
    assert.ok(back.x < POPE.x - 5.8);
  }
});

test('the King hits the Pope in the nave, with shots stopping at nearer objects', () => {
  const scene = scenarios.pope;
  const end = replay(scene).at(-1);
  const from = { ...end, y: end.y - EYE_HEIGHT, id: 1 };
  const shot = (origin, aim, targets = [], drops = []) =>
    traceShot(
      origin,
      { type: 'shoot', yaw: end.yaw, kingScale: 2, pitch: end.pitch, ...aim },
      targets,
      obstacles,
      { stationCount: STATIONS.length, drops },
    );
  const hit = shot(from);
  assert.equal(hit.popeHit, true);
  assert.equal(hit.path.impact, true);
  assert.ok(Math.abs(hit.path.end[0] - POPE.x) < 0.3);
  assert.equal(hit.target, undefined);
  assert.equal(hit.sharkHit, undefined);

  // A giant King must stand back to clear the crossing chandelier.
  for (const kingScale of [1, 2, 5, 10]) {
    const pitch = Math.atan2(1.1 - EYE_HEIGHT * kingScale, 7);
    assert.ok(shot({ ...from, x: POPE.x + 7 }, { kingScale, pitch }).popeHit);
  }
  const overhead = shot(from, {
    kingScale: 10,
    pitch: Math.atan2(1.1 - 10 * EYE_HEIGHT, from.x - POPE.x),
  });
  assert.equal(overhead.popeHit, undefined);
  assert.ok(overhead.path.impact && overhead.path.end[1] > POPE.y + 13);
  // The standing room next to the mitre is not a headshot.
  assert.equal(
    shot({ ...from, z: POPE.z - 0.42 }, { kingScale: 1, pitch: 0 }).popeHit,
    undefined,
  );
  assert.equal(shot(from, { pitch: 0 }).popeHit, undefined);
  const bystander = { ...from, id: 2, x: POPE.x + 2 };
  const intercepted = shot(from, { kingScale: 1, pitch: -0.12 }, [bystander]);
  assert.equal(intercepted.target, bystander.id);
  assert.equal(intercepted.popeHit, undefined);
  const paper = {
    id: 'aa',
    x: POPE.x + 2,
    z: POPE.z,
    floor: POPE.y,
    landedAt: Date.now() - 12_000,
  };
  const marked = shot(from, { kingScale: 1, pitch: -0.05 }, [], [paper]);
  assert.equal(marked.path.postMark?.id, paper.id);
  assert.equal(marked.popeHit, undefined);
  const wall = shot(
    { ...from, x: POPE.x, z: POPE.z + 19 },
    { yaw: 0, kingScale: 1, pitch: 0 },
  );
  assert.equal(wall.popeHit, undefined);
  assert.ok(wall.path.impact && wall.path.end[2] > POPE.z + 15);
});

test('only the shooter gets the close-up and lightning tracks the original shooter', () => {
  const view = scenarioView(scenarios.pope);
  const shot = { at: 1000, shooter: 3, ownShot: true, muzzle: [-64, 9, 17] };
  const strike = 1 + POPE_STRIKE_MS / 1000 + 0.1;
  for (const aspect of [0.46, 1.78, 2.3]) {
    const before = reactionFrame(shot, 1, view, [], aspect, false);
    assert.equal(before.camera, view);
    const flare = reactionFrame(shot, 1.5, view, [], aspect, false);
    assert.ok(flare.furious && flare.closeup);
    assert.ok(flare.eyeX > 0 && flare.eyeX < aspect);
    const shock = reactionFrame(shot, strike, view, [], aspect, true);
    assert.equal(shock.camera, view); // Reduced motion skips the shake.
    const arcs = lightningMesh(shock, aspect);
    assert.ok(arcs.length > 0 && arcs.every(Number.isFinite));
  }
  const witness = { ...shot, ownShot: false };
  const shooter = { ...POPE, x: POPE.x + 5, id: 3, king: true, kingScale: 5 };
  const flare = reactionFrame(witness, 1.5, view, [shooter], 1, false);
  assert.ok(flare.furious && !flare.closeup);
  assert.equal(flare.camera, view);
  assert.equal(flare.scale, 5);
  // The shooter moved and the crown changed hands during the charge.
  const moved = { ...shooter, x: shooter.x + 2, king: false };
  const avatars = [{ ...shooter, id: 8 }, moved];
  const shock = reactionFrame(witness, strike, view, avatars, 1, false);
  assert.equal(shock.scale, 1);
  assert.deepEqual(shock.target, [moved.x, moved.y + 1.48, moved.z]);
  assert.ok(lightningMesh(shock, 1).every(Number.isFinite));
});

test('the cathedral walls, pews and columns are solid', () => {
  const scene = scenarios['cathedral-aisle'];
  const strafe = { frames: 180, sideways: 1 };
  for (const [depth, min, max] of [
    [6, 9.6, 10.1],
    [7, 1.6, 2],
    [11, 4.3, 4.8],
  ]) {
    const frame = replay({
      ...scene,
      x: CATHEDRAL.x - depth,
      segments: [strafe],
    }).at(-1);
    const distance = CATHEDRAL.z - frame.z;
    assert.ok(
      distance > min && distance < max,
      `stopped at ${distance} in bay ${depth}`,
    );
  }
});

test('the tower stairs reach the gallery from either aisle without jumping', () => {
  const scene = scenarios['cathedral-gallery'];
  const ascent = replay(scene);
  const top = ascent.at(-1);
  assert.ok(Math.abs(top.z - CATHEDRAL.z) < 0.1);
  assert.ok(top.y - EYE_HEIGHT > CATHEDRAL.y + 6.9);
  for (const [i, step] of ascent.entries()) {
    const rise = step.y - (ascent[i - 1] ?? step).y;
    assert.ok(rise >= 0 && rise <= 0.25, 'continuous climb');
  }
  const landing = replay({
    ...scene,
    segments: [
      ...scene.segments,
      { frames: 7, forward: -1 },
      { frames: 82, sideways: -1 },
      { frames: 46, forward: -1 },
      { frames: 34, sideways: -1 },
      { frames: 96, forward: 1 },
    ],
  }).at(-1);
  assert.ok(Math.abs(landing.x - scene.x) < 0.1);
  assert.ok(Math.abs(landing.z + scene.z - 2 * CATHEDRAL.z) < 0.15);
  assert.ok(Math.abs(landing.y - EYE_HEIGHT - CATHEDRAL.y) < 0.01);
});

test('walking to the wall at each turn still leads onto the gallery', () => {
  const scene = scenarios['cathedral-gallery'];
  const [lower, turn, across, , upper, enter] = scene.segments;
  const top = replay({
    ...scene,
    segments: [
      { ...lower, frames: 120 },
      turn,
      { ...across, frames: 60 },
      turn,
      { ...upper, frames: 80 },
      enter,
    ],
  }).at(-1);
  assert.ok(Math.abs(top.z - CATHEDRAL.z) < 0.5);
  assert.ok(top.y - EYE_HEIGHT > CATHEDRAL.y + 6.9);
});

test('holding the yoke completes a loop and releasing it holds pitch', () => {
  const start = { x: 36, y: 21, z: 5, yaw: 0, pitch: 0 };
  let flight = { ...parkedPlane(start), speed: 16, airborne: true };
  let rotation = 0;
  let highest = start.y;
  for (let frame = 0; rotation < 2 * Math.PI && frame < 300; frame++) {
    const next = fly(
      flight,
      1 / 60,
      { forward: 0, steer: 0, climb: 1 },
      obstacles,
    );
    assert.ok(!('crash' in next));
    const delta = next.pose.pitch - flight.pose.pitch;
    rotation += Math.atan2(Math.sin(delta), Math.cos(delta));
    highest = Math.max(highest, next.pose.y);
    flight = next;
  }
  assert.ok(rotation >= 2 * Math.PI);
  assert.ok(highest > start.y + 14);
  assert.ok(Math.abs(flight.pose.y - start.y) < 1);
  assert.ok(Math.abs(flight.pose.z - start.z) < 1);
  const level = fly(
    flight,
    1 / 60,
    { forward: 0, steer: 0, climb: 0 },
    obstacles,
  );
  assert.ok(Math.abs(level.pose.pitch - flight.pose.pitch) < 1e-12);
});

test('open water surrounds the island and supports movement far from shore', () => {
  const { minX, maxX, minZ, maxZ } = ISLAND_BOUNDS;
  // Trace a rectangle wide enough to pass the complete island and its dock.
  for (let x = minX - 20; x <= maxX + 20; x++) {
    for (const z of [minZ - 20, maxZ + 20]) {
      assert.ok(inWorld(x, z) && ground(x, z) < WATER);
    }
  }
  for (let z = minZ - 20; z <= maxZ + 20; z++) {
    for (const x of [minX - 20, maxX + 20]) {
      assert.ok(inWorld(x, z) && ground(x, z) < WATER);
    }
  }
  const scene = scenarios['open-water'];
  assert.ok(replay(scene).at(-1).x > scene.x + 4);

  let plane = {
    ...parkedPlane({
      x: MAX_X - 10,
      y: 20,
      z: -300,
      yaw: Math.PI / 2,
      pitch: 0,
    }),
    speed: 30,
    airborne: true,
  };
  for (let frame = 0; frame < 60; frame++) {
    plane = fly(plane, 1 / 60, { forward: 0, steer: 0, climb: 0 }, obstacles);
    assert.ok(!('crash' in plane));
  }
  assert.equal(plane.pose.x, MAX_X - 4);
});

test('the land shark swims at the midpoint between walking and sprinting and kills on contact', () => {
  const shark = createLandShark();
  const start = shark.pose;
  assert.equal(LAND_SHARK_SPEED, (WALK_SPEED + WALK_SPEED * 2) / 2);
  shark.step(0.1, []);
  assert.equal(shark.pose.inWater, true);
  assert.ok(
    Math.abs(
      Math.hypot(shark.pose.x - start.x, shark.pose.z - start.z) -
        LAND_SHARK_SPEED * 0.1,
    ) < 1e-9,
  );

  const swimmer = { id: 1, x: 24.5, y: WATER - 0.5, z: 25.5 };
  const bystander = { id: 2, x: -6.5, y: ground(-6.5, 29.5), z: 29.5 };
  const driver = { id: 3, x: 13, y: WATER + 0.29, z: 25.5 };
  let bitten = [];
  for (let frame = 0; frame < 80 && !bitten.length; frame++)
    bitten = shark.step(0.1, [swimmer, bystander, driver]);
  assert.equal(shark.pose.inWater, true);
  assert.deepEqual(bitten, [swimmer.id]);
});

test('the shark goes around the end of the dock to reach a swimmer', () => {
  const shark = createLandShark();
  const view = scenarioView(scenarios['shark-dock']);
  const swimmer = { ...view, id: 1, y: view.y - EYE_HEIGHT };
  let wentAround = false;
  for (let tick = 0; tick < 80; tick++) {
    const victims = shark.step(0.1, [swimmer]);
    const { x, z } = shark.pose;
    if (Math.abs(z - DOCK.z) <= DOCK.halfWidth) {
      assert.ok(x > DOCK.end, `the shark entered the dock at ${x}, ${z}`);
      wentAround = true;
    }
    if (victims.includes(swimmer.id)) {
      assert.ok(wentAround);
      return;
    }
  }
  assert.fail('the shark never reached the swimmer');
});

test('robot routines replay with the same player input at different update rates', () => {
  const scene = scenarios.robots;
  const frames = replay(scene);
  const room = new RobotCrew();
  const solo = new RobotCrew();
  for (let frame = 0; frame < 240; frame++) {
    const view = frames[Math.min(frame * 6, frames.length - 1)];
    const walkers = [{ ...view, y: view.y - EYE_HEIGHT, id: 1 }];
    room.step(0.1, walkers);
    for (let tick = 0; tick < 6; tick++) solo.step(1 / 60, walkers);
    assert.deepEqual(room.poses, solo.poses);
  }
});

test('robots revisit the harbor and reach all four distant stops repeatedly', () => {
  const destinations = [
    ['lighthouse', ({ kind, z }) => kind === 'courier' && z < -32],
    ['west trail', ({ kind, x }) => kind === 'dockhand' && x < -20],
    ['stone arch', ({ kind, x }) => kind === 'lookout' && x < -16],
    ['south beacon', ({ kind, z }) => kind === 'lookout' && z > 60],
  ];
  const atSpawn = { ...SPAWN, id: 1, y: ground(SPAWN.x, SPAWN.z), yaw: 0 };
  for (const walkers of [[], [atSpawn]]) {
    const robots = new RobotCrew();
    const shark = createLandShark();
    for (let period = 0; period < 3; period++) {
      const home = new Set();
      const away = new Set();
      for (let tick = 0; tick < 2000; tick++) {
        robots.step(0.1, walkers, shark.pose);
        robots.eat(shark.step(0.1, robots.targets));
        for (const pose of robots.poses) {
          const { kind, x, z } = pose;
          if (x >= 0 && x < 9 && z >= 10 && z < 28) home.add(kind);
          if (pose.action === 'working' || pose.action === 'greeting') {
            for (const [name, isAtStop] of destinations)
              if (isAtStop(pose)) away.add(name);
          }
          assert.ok(
            STATIONS.every((station) => stationPenetration(station, x, z) <= 0),
            `${kind} crossed a noticeboard at ${x}, ${z}`,
          );
        }
      }
      assert.deepEqual(home, new Set(ROBOT_KINDS));
      assert.deepEqual(away, new Set(destinations.map(([name]) => name)));
    }
  }
});

test('robots sprint on patrol and look at a player moving along the trail', () => {
  const robots = new RobotCrew();
  const shark = createLandShark();
  const observations = Object.fromEntries(
    ROBOT_KINDS.map((kind) => [
      kind,
      { samples: 0, sprint: 0, nearby: 0, looking: 0, greeted: false },
    ]),
  );
  for (let tick = 0; tick < 6000; tick++) {
    const x = SPAWN.x;
    const z = SPAWN.z + 15 * Math.sin(tick / 170);
    const walker = { x, z, y: ground(x, z), id: 1, yaw: 0 };
    robots.step(0.1, [walker], shark.pose);
    robots.eat(shark.step(0.1, robots.targets));
    for (const pose of robots.poses) {
      const data = observations[pose.kind];
      data.samples++;
      if (pose.action === 'sprinting') data.sprint++;
      if (pose.action === 'greeting') data.greeted = true;
      const separation = Math.hypot(x - pose.x, z - pose.z);
      if (separation > 8 || separation < 0.3) continue;
      data.nearby++;
      const angle = Math.atan2(x - pose.x, pose.z - z) - pose.headYaw;
      if (Math.cos(angle) >= Math.cos(Math.PI / 6)) data.looking++;
    }
  }
  for (const [kind, data] of Object.entries(observations)) {
    assert.ok(data.sprint / data.samples >= 0.1, `${kind} rarely sprinted`);
    assert.ok(
      data.looking / data.nearby >= 0.65,
      `${kind} missed nearby players`,
    );
    assert.ok(data.greeted, `${kind} never acknowledged the player`);
  }
});

test('the Lookout model favors overdue stops and changes plans for nearby players', () => {
  assert.equal(
    choosePatrol([
      [0.2, 1, 0.3, 0],
      [1, 0, 0.8, 0],
    ]),
    1,
  );
  assert.equal(
    choosePatrol([
      [1, 0, 0.3, 0],
      [1, 0, 0.8, 0],
    ]),
    0,
  );
  assert.equal(
    choosePatrol([
      [1, 0, 0.3, 0],
      [1, 1, 0.8, 0],
    ]),
    1,
  );
});

test('robots run from a nearby King on dry land, then rejoin their patrols', () => {
  const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
  for (const { x, z } of [SPAWN, { x: -2.5, z: 15.5 }]) {
    const robots = new RobotCrew();
    const player = { x, z, id: 1, y: ground(x, z), yaw: 0 };
    const king = { pose: player, obstacles };
    const starts = new Map(robots.poses.map((pose) => [pose.kind, pose]));

    robots.step(0.1, [player], undefined, king);
    for (const pose of robots.poses) {
      assert.equal(pose.action, 'sprinting');
      assert.ok(
        distance(pose, player) > distance(starts.get(pose.kind), player),
      );
    }
    for (let tick = 0; tick < 75; tick++) {
      robots.step(0.1, [player], undefined, king);
      for (const { kind, x, z } of robots.poses) {
        assert.ok(ground(x, z) >= WATER, `${kind} fled into the water`);
        assert.ok(
          STATIONS.every((station) => stationPenetration(station, x, z) <= 0),
          `${kind} ran through a noticeboard`,
        );
      }
    }
    for (const pose of robots.poses) assert.ok(distance(pose, player) >= 16);

    const rejoined = new Set();
    for (let tick = 0; tick < 360; tick++) {
      robots.step(1 / 60, [player]);
      for (const pose of robots.poses) {
        if (distance(pose, starts.get(pose.kind)) < 0.01)
          rejoined.add(pose.kind);
      }
    }
    assert.deepEqual(rejoined, new Set(ROBOT_KINDS));
  }
});

test('robots sprint back to land when the shark approaches and stay dry afterward', () => {
  const robots = new RobotCrew();
  const shark = createLandShark();
  const sprinting = new Set();
  const reachedLand = new Map();
  for (let tick = 0; tick < 440; tick++) {
    robots.step(0.1, [], shark.pose);
    robots.eat(shark.step(0.1, robots.targets));
    for (const { kind, action, x, z } of robots.poses) {
      if (action === 'sprinting') sprinting.add(kind);
      const dry = ground(x, z) >= WATER;
      if (dry && sprinting.has(kind) && !reachedLand.has(kind))
        reachedLand.set(kind, tick);
      const escapedAt = reachedLand.get(kind);
      if (escapedAt !== undefined && tick - escapedAt < 190)
        assert.ok(dry, `${kind} went back into the water too soon`);
    }
  }
  assert.deepEqual(new Set(reachedLand.keys()), new Set(ROBOT_KINDS));
});

test('all three robots can be caught on their routes, sink, and return', () => {
  const robots = new RobotCrew();
  const shark = createLandShark();
  const caught = new Set();
  const absent = new Set();
  const returned = new Set();
  for (let tick = 0; tick < 350; tick++) {
    // Isolate shark contact from avoidance so each robot reaches the water.
    robots.step(0.1, []);
    robots.eat(shark.step(0.1, robots.targets));
    const poses = robots.poses;
    for (const kind of ROBOT_KINDS) {
      const pose = poses.find((pose) => pose.kind === kind);
      if (pose?.action === 'sinking') {
        assert.ok(ground(pose.x, pose.z) < WATER);
        caught.add(kind);
      } else if (!pose && caught.has(kind)) {
        absent.add(kind);
      } else if (pose && absent.has(kind)) {
        returned.add(kind);
      }
    }
    for (const { x, z } of poses) {
      assert.ok(
        STATIONS.every((station) => stationPenetration(station, x, z) <= 0),
      );
    }
  }
  assert.deepEqual(returned, new Set(ROBOT_KINDS));
});

test('a King Mode shot disables a robot and it returns as a target after rebooting', () => {
  const robots = new RobotCrew();
  const courier = robots.targets[0];
  const shooter = { ...courier, z: courier.z + 3, id: 1 };
  const aim = {
    type: 'shoot',
    yaw: 0,
    pitch: Math.atan2(0.75 - EYE_HEIGHT, 3),
    kingScale: 1,
  };
  const { target, path } = traceShot(shooter, aim, robots.targets, obstacles, {
    stationCount: 1,
    drops: [],
  });
  assert.equal(target, courier.id);
  assert.ok(path.impact);
  assert.ok(robots.shoot(target));
  assert.equal(robots.poses[0].action, 'disabled');
  assert.ok(!robots.targets.some(({ id }) => id === courier.id));
  assert.equal(robots.shoot(target), false);
  robots.step(1, []);
  assert.ok(!robots.poses.some(({ kind }) => kind === 'courier'));
  robots.step(7, []);
  assert.deepEqual(robots.targets[0], courier);
});

test('the shark never leaves the water, even when players stand on the beach', () => {
  const shark = createLandShark();
  const patrol = [
    { x: 7.5, z: 25.5 },
    { x: 20.5, z: 39.5 },
    { x: 18.5, z: 29.5 },
  ];
  const visited = new Set();
  const beach = { id: 1, x: 5.5, y: ground(5.5, 24.5), z: 24.5 };
  assert.ok(beach.y >= WATER);
  for (let frame = 0; frame < 6000; frame++) {
    assert.deepEqual(shark.step(0.1, [beach]), []);
    const { x, z, inWater, walking } = shark.pose;
    assert.ok(ground(x, z) < WATER, `on land at ${x}, ${z}`);
    assert.equal(inWater, true);
    assert.equal(walking, false);
    patrol.forEach((point, index) => {
      if (Math.hypot(point.x - x, point.z - z) < 0.5) visited.add(index);
    });
  }
  assert.equal(visited.size, patrol.length, 'the shark keeps patrolling');
});

test('the King can hit a swimming shark, which respawns after the scream', () => {
  const shark = createLandShark();
  const start = shark.pose;
  shark.step(0.1, []);
  const origin = [shark.pose.x + 8, shark.pose.y + 1.4, shark.pose.z];
  assert.ok(sharkHitDepth(origin, [-1, 0, 0], shark.pose, 65));
  assert.ok(shark.shoot());
  assert.equal(shark.pose.dying, true);
  assert.equal(sharkHitDepth(origin, [-1, 0, 0], shark.pose, 65), undefined);
  shark.step(0.8, []);
  assert.equal(shark.pose.dying, true);
  shark.step(0.1, []);
  assert.deepEqual(shark.pose, start);

  const { x, y, z } = shark.pose;
  const aim = { type: 'shoot', yaw: -Math.PI / 2, pitch: -0.05, kingScale: 1 };
  const shot = traceShot(
    { id: 1, x: x + 8, y: y + 0.5, z, yaw: aim.yaw },
    aim,
    [],
    [],
    { stationCount: 0, drops: [], shark: shark.pose },
  );
  assert.equal(shot.sharkHit, true);
  assert.equal(shot.path.impact, true);
});

test('respawns land at random spots on open ground near harbor spawn', () => {
  let seed = 7;
  const random = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const spots = new Set();
  let farthest = 0;
  for (let sample = 0; sample < 2000; sample++) {
    const { x, y, z } = respawnView(random);
    const distance = Math.hypot(x - SPAWN.x, z - SPAWN.z);
    farthest = Math.max(farthest, distance);
    assert.ok(distance <= RESPAWN_RADIUS + 1e-9);
    assert.ok(ground(x, z) >= WATER, `in water at ${x}, ${z}`);
    assert.equal(y, ground(x, z) + EYE_HEIGHT);
    for (const station of STATIONS)
      assert.ok(stationPenetration(station, x, z) <= 0);
    for (const o of obstacles) {
      if (o.bottom > y) continue;
      const dx = Math.abs(x - o.x);
      const dz = Math.abs(z - o.z);
      assert.ok(
        'radius' in o
          ? Math.hypot(dx, dz) > o.radius + 0.17
          : dx > o.halfWidth + 0.17 || dz > o.halfDepth + 0.17,
        `inside an obstacle at ${x}, ${z}`,
      );
    }
    spots.add(`${x.toFixed(1)},${z.toFixed(1)}`);
  }
  assert.ok(farthest > RESPAWN_RADIUS * 0.95, 'uses the whole area');
  assert.ok(spots.size > 500, 'spots vary');
});

test('shots mark the impacted face of a noticeboard and mark landed posts', () => {
  const day = '2026-11-20';
  function shot(x, y, z, yaw, drops = []) {
    return traceShot(
      { id: 1, x, y: y - EYE_HEIGHT, z, yaw },
      { type: 'shoot', yaw, pitch: 0, kingScale: 1 },
      [],
      [],
      { day, stationCount: 3, drops },
    ).path;
  }
  const [x, z] = STATIONS[0];
  const y = ground(x, z) + NOTICE.bottom + NOTICE.height / 2;
  const front = shot(x + 0.25, y, z + 2, 0);
  const back = shot(x + 0.25, y, z - 2, Math.PI);
  assert.equal(front.postMark.side, 1);
  assert.equal(back.postMark.side, -1);
  assert.equal(front.postMark.station, 0);
  assert.ok(front.postMark.u > 0.5 && back.postMark.u < 0.5);

  const [sx, sz] = STATIONS[2];
  const sy = ground(sx, sz) + NOTICE.bottom + NOTICE.height / 2;
  assert.equal(shot(sx - 2, sy, sz, Math.PI / 2).postMark.station, 2);

  const drop = {
    id: 'aa',
    x: 20,
    z: 25,
    floor: 4,
    landedAt: Date.now() - 2000,
  };
  const impact = shot(20.25, 5, 28, 0, [drop]);
  assert.equal(impact.postMark.kind, 'drop');
  assert.equal(impact.postMark.id, drop.id);
  assert.equal(impact.postMark.u, 0.6);
  const inFlight = { ...drop, landedAt: Date.now() };
  assert.equal(shot(20.25, 5, 28, 0, [inFlight]).postMark, undefined);
});
