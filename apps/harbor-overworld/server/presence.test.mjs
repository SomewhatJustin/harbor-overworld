import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { generateKeyPairSync, randomBytes, sign } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import WebSocket from 'ws';
import { buildPresence } from './build.mjs';

const origin = 'http://127.0.0.1:8080';

function keyPair() {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  const key = Buffer.from(publicKey.export({ format: 'jwk' }).x, 'base64url');
  return { privateKey, key: key.toString('hex') };
}

function placement({ privateKey }, id, { x, z }, signedEvent, publishedAt) {
  const challenge = Buffer.from(
    `Harbor Overworld post location\n${JSON.stringify([id, x, z, publishedAt])}`,
  );
  const proof = sign(null, challenge, privateKey).toString('hex');
  return { type: 'place', id, x, z, proof, signedEvent, publishedAt };
}

function connect(t, session = randomBytes(16).toString('hex')) {
  const ws = new WebSocket(`ws://127.0.0.1:8080/presence?session=${session}`, {
    origin,
  });
  t.after(() => ws.terminate());
  const received = [];
  ws.on('message', (data) => received.push(JSON.parse(data)));
  return {
    received,
    async drop() {
      const closed = once(ws, 'close');
      ws.terminate();
      await closed;
    },
    async close() {
      ws.close();
      await once(ws, 'close');
    },
    send(value) {
      ws.send(JSON.stringify(value));
    },
    async until(predicate, after = 0) {
      const signal = AbortSignal.timeout(4000);
      for (;;) {
        const match = received.slice(after).find(predicate);
        if (match) return match;
        await once(ws, 'message', { signal });
      }
    },
  };
}

test('standalone Overworld bundle', { timeout: 30000 }, async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'overworld-test-'));
  const clock = join(dir, 'clock');
  const plots = join(dir, 'plots.json');
  const fixture = join(dir, 'fixture.mjs');
  const preload = join(dir, 'preload.mjs');
  const otherKey = keyPair();
  const authorKey = keyPair();
  const firstCommit = 'a'.repeat(40);
  const secondCommit = 'b'.repeat(40);
  let stopServer;
  t.after(async () => {
    await stopServer?.();
    await rm(dir, { recursive: true, force: true });
  });
  await build({
    entryPoints: [
      fileURLToPath(new URL('./presence.fixture.mts', import.meta.url)),
    ],
    outfile: fixture,
    bundle: true,
    platform: 'node',
    format: 'esm',
  });
  const {
    resetTime,
    moderationTime,
    postFixtures,
    signHeader,
    exploreFeedResponse,
    PostContent,
    postAttachments,
    createCrown,
    DELIVERY_DURATION_MS,
    DELIVERY_HOUR_MS,
    EYE_HEIGHT,
    RESPAWN_RADIUS,
    HIT_LINES,
    POPE,
    POPE_STRIKE_MS,
    POPE_RESPAWN_MS,
    ground,
    SPAWN,
    WATER,
  } = await import(pathToFileURL(fixture));
  const { worldPost, regularPost, olderPost } = postFixtures(authorKey.key);
  await Promise.all([
    buildPresence(join(dir, 'server.mjs'), ''),
    buildPresence(join(dir, 'first-deploy.mjs'), firstCommit),
    buildPresence(join(dir, 'second-deploy.mjs'), secondCommit),
    writeFile(clock, String(resetTime - 1)),
    writeFile(
      preload,
      `import { mockHarbor } from './fixture.mjs';\nmockHarbor(...${JSON.stringify([clock, authorKey.key])});\n`,
    ),
  ]);

  async function startServer(
    plotsFile = plots,
    feedBaseUrls,
    bundle = 'server.mjs',
  ) {
    const server = spawn(process.execPath, ['--import', preload, bundle], {
      cwd: dir,
      env: {
        ...process.env,
        OVERWORLD_PLOTS_FILE: plotsFile,
        OVERWORLD_FEED_BASE_URLS: feedBaseUrls,
      },
      stdio: ['ignore', 'pipe', 'inherit'],
    });
    const exited = once(server, 'exit');
    stopServer = async () => {
      server.kill();
      await exited;
    };
    await Promise.race([
      once(server.stdout, 'data'),
      exited.then(([code]) => {
        throw Error(`Server exited: ${code}`);
      }),
    ]);
    assert.equal((await fetch(`${origin}/healthz`)).status, 200);
  }

  await t.test('expires the crown after exactly one minute', () => {
    const crown = createCrown();
    const { location } = crown.state;
    assert.ok(ground(location.x, location.z) > WATER);
    const player = { id: 1, ...location, y: ground(location.x, location.z) };
    crown.update(100, [player]);
    assert.deepEqual(crown.state, { holder: 1, expiresAt: 60_100 });
    crown.update(60_099, [player]);
    assert.equal(crown.state.holder, 1);
    crown.update(60_100, [player]);
    assert.ok(ground(crown.state.location.x, crown.state.location.z) > WATER);
    assert.notDeepEqual(crown.state.location, location);
  });

  await t.test(
    'reads photos from old posts and from Harbor’s media field',
    () => {
      const images = {
        images: [
          {
            width: 384,
            height: 256,
            blob: {
              mimeType: 'image/png',
              digest: {
                type: 1,
                value: Uint8Array.from({ length: 32 }, () => 1),
              },
              size: 1234n,
            },
          },
        ],
      };
      for (const post of [
        { images: [images] },
        { media: [{ media: { oneofKind: 'imageSet', imageSet: images } }] },
      ]) {
        const bytes = PostContent.toBinary(PostContent.create({ post }));
        assert.deepEqual(postAttachments(bytes), [{ images }]);
      }
    },
  );

  await t.test(
    'loads daily papers through two root-scoped feed origins',
    async (t) => {
      const requests = [[], []];
      const feeds = requests.map((seen, index) =>
        createServer(async (request, response) => {
          seen.push([request.method, request.url]);
          const chunks = [];
          for await (const chunk of request) chunks.push(chunk);
          if (index === 0) {
            response.writeHead(503).end();
            return;
          }
          const fixture = exploreFeedResponse(
            Buffer.concat(chunks).subarray(5),
            authorKey.key,
          );
          response.writeHead(200, {
            'content-type': fixture.headers.get('content-type'),
          });
          response.end(Buffer.from(await fixture.arrayBuffer()));
        }),
      );
      await Promise.all(
        feeds.map(async (feed) => {
          feed.listen(0, '127.0.0.1');
          await once(feed, 'listening');
          t.after(() => new Promise((resolve) => feed.close(resolve)));
        }),
      );
      try {
        await startServer(
          join(dir, 'override-plots.json'),
          feeds
            .map((feed) => ` http://127.0.0.1:${feed.address().port} `)
            .join(','),
        );
        const viewer = connect(t);
        const [snapshot] = await Promise.all([
          viewer.until((m) => m.type === 'plots'),
          viewer.until(
            (m) => m.type === 'lighthouse' && m.waiting?.id === regularPost.id,
          ),
        ]);
        const expectedRequest = [
          'POST',
          '/polycentric.v2.FeedsService/GetExploreFeed',
        ];
        assert.deepEqual(requests, [
          [expectedRequest, expectedRequest],
          Array(4).fill(expectedRequest),
        ]);
        assert.deepEqual(snapshot.papers, [regularPost.paper]);
      } finally {
        await stopServer?.();
        stopServer = undefined;
      }
    },
  );

  await startServer();
  const [a, b] = [connect(t), connect(t)];
  const [first, second] = await Promise.all(
    [a, b].map((connection) => connection.until((m) => m.type === 'welcome')),
  );

  await t.test(
    'loads noticeboard posts beyond an Overworld-only feed page',
    async () => {
      const { papers } = await a.until(
        (message) => message.type === 'plots' && message.papers.length > 0,
      );
      assert.deepEqual(papers, [regularPost.paper]);
    },
  );

  await t.test(
    'relays movement without trusting a client-supplied crown',
    async () => {
      assert.notEqual(first.id, second.id);
      assert.notEqual(first.slot, second.slot);
      const pose = { x: 1, y: 2, z: 3, yaw: 0 };
      a.send({ ...pose, king: true, kingScale: 10 });
      b.send({ ...pose, x: 4 });
      const snapshot = await b.until(
        (m) => m.type === 'players' && m.players.length === 2,
      );
      assert.deepEqual(
        snapshot.players.find((p) => p.id === first.id),
        { id: first.id, ...pose },
      );
      assert.deepEqual(
        snapshot.players.find((p) => p.id === second.id),
        { id: second.id, ...pose, x: 4 },
      );
      const matching = await a.until(
        (m) => m.type === 'players' && m.players.length === 2,
      );
      assert.deepEqual(matching.robots, snapshot.robots);
      assert.deepEqual(
        snapshot.robots.map(({ kind }) => kind),
        ['courier', 'dockhand', 'lookout'],
      );
      await sleep(100); // The protocol rate-limits pose updates.
      a.send({ ...pose, x: 5 });
      await b.until(
        (m) =>
          m.type === 'players' &&
          m.players.some((p) => p.id === first.id && p.x === 5),
      );
    },
  );

  await t.test(
    'shares offshore vehicles, excludes a second driver, and keeps parked positions',
    async (t) => {
      const [pilot, viewer, skipper] = [connect(t), connect(t), connect(t)];
      const [pilotWelcome, , skipperWelcome] = await Promise.all(
        [pilot, viewer, skipper].map((peer) =>
          peer.until((m) => m.type === 'welcome'),
        ),
      );
      const { vehicles } = await viewer.until((m) => m.type === 'players');
      const boat = { ...vehicles.boat.pose, x: 240, z: 310 };
      const plane = {
        ...vehicles.plane.pose,
        x: -250,
        y: 14,
        z: -300,
        pitch: -2.9,
      };
      const drive = (kind, pose, driving = true) => ({
        ...pose,
        vehicle: { kind, pose, driving },
      });
      pilot.send(drive('plane', plane));
      skipper.send(drive('boat', boat));
      await viewer.until(
        (m) =>
          m.vehicles?.plane.driver === pilotWelcome.id &&
          m.vehicles?.plane.pose.pitch === plane.pitch &&
          m.vehicles?.boat.driver === skipperWelcome.id &&
          m.vehicles?.boat.pose.x === boat.x,
      );
      const cursor = viewer.received.length;
      viewer.send(drive('plane', { ...plane, x: 39 }));
      const next = await viewer.until((m) => m.type === 'players', cursor);
      assert.deepEqual(next.vehicles.plane, {
        pose: plane,
        driver: pilotWelcome.id,
      });

      await sleep(100);
      skipper.send(drive('boat', { ...boat, x: boat.x + 1 }, false));
      await viewer.until(
        (m) =>
          m.vehicles?.boat.pose.x === boat.x + 1 && !m.vehicles.boat.driver,
        cursor,
      );
      await pilot.drop();
      const released = await viewer.until(
        (m) => m.vehicles && !m.vehicles.plane.driver,
        cursor,
      );
      assert.deepEqual(released.vehicles.plane, vehicles.plane);
      const lateJoin = connect(t);
      const lateSnapshot = await lateJoin.until((m) => m.type === 'players');
      assert.deepEqual(lateSnapshot.vehicles.boat, released.vehicles.boat);
    },
  );

  await t.test(
    'the room shares the shark and respawns a player it touches',
    async (t) => {
      const swimmer = connect(t);
      const { id, slot } = await swimmer.until((m) => m.type === 'welcome');
      const start = await swimmer.until(
        (m) => m.type === 'players' && m.shark.x > 10,
      );
      assert.equal(start.shark.walking, false);
      const from = b.received.length;
      swimmer.send({ x: 19.5, y: WATER - 0.5, z: 26.5, yaw: 0 });
      const hit = (m) => m.type === 'shark-hit' && m.respawn.id === id;
      const [local, observed] = await Promise.all([
        swimmer.until(hit),
        b.until(hit, from),
      ]);
      assert.deepEqual(local, observed);
      const { x, z, ...respawn } = observed.respawn;
      assert.deepEqual(respawn, {
        id,
        slot,
        spawnRevision: 1,
        cause: 'shark',
      });
      assert.ok(Math.hypot(x - SPAWN.x, z - SPAWN.z) <= RESPAWN_RADIUS);
      await b.until(
        (m) => m.players?.some((p) => p.id === id && p.x === x && p.z === z),
        from,
      );
      await swimmer.close();
    },
  );

  await t.test('replacing a tab session keeps one avatar', async (t) => {
    const session = randomBytes(16).toString('hex');
    const oldTab = connect(t, session);
    const { id } = await oldTab.until((m) => m.type === 'welcome');
    oldTab.send({ x: 3, y: 4, z: 12, yaw: 0, name: 'Reloaded player' });
    await b.until((m) => m.players?.some((player) => player.id === id));
    const newTab = connect(t, session);
    assert.equal((await newTab.until((m) => m.type === 'welcome')).id, id);
    await sleep(100);
    newTab.send({ x: 4, y: 4, z: 12, yaw: 0, name: 'Reloaded player' });
    const { players } = await b.until((m) =>
      m.players?.some((player) => player.id === id && player.x === 4),
    );
    assert.deepEqual(
      players
        .filter((player) => player.name === 'Reloaded player')
        .map((player) => player.id),
      [id],
    );
    await newTab.close();
  });

  await t.test(
    'keeps the named holder and original timer through a dropped connection',
    async (t) => {
      const session = randomBytes(16).toString('hex');
      const collector = connect(t, session);
      const { id } = await collector.until((m) => m.type === 'welcome');
      const { crown: location } = await collector.until(
        (m) => m.type === 'players',
      );
      const pose = {
        ...location,
        y: ground(location.x, location.z),
        yaw: 0,
        name: 'Marina',
      };
      collector.send(pose);
      const claimed = await collector.until((m) => m.crown?.holder === id);
      assert.equal(claimed.crown.name, 'Marina');
      assert.ok(claimed.crown.remainingMs > 59_000);
      const cursor = b.received.length;
      await collector.drop();
      const detached = await b.until(
        (m) =>
          m.crown?.holder === id &&
          m.players.every((player) => player.id !== id),
        cursor,
      );
      assert.equal(detached.crown.name, 'Marina');
      const returning = connect(t, session);
      assert.equal((await returning.until((m) => m.type === 'welcome')).id, id);
      returning.send(pose);
      const resumed = await returning.until((m) =>
        m.players?.some((player) => player.id === id && player.king),
      );
      assert.ok(resumed.crown.remainingMs > 0);
      assert.ok(resumed.crown.remainingMs < claimed.crown.remainingMs);
      const releaseAt = a.received.length;
      await returning.close();
      // The observer can still have the last crowned snapshot in flight.
      await a.until((m) => m.type === 'players' && 'x' in m.crown, releaseAt);
    },
  );

  await t.test(
    'shares a single crown pickup and respawns it on departure',
    async () => {
      const joinedAt = a.received.length;
      const [collector, rival] = [connect(t), connect(t)];
      const { id: rivalId } = await rival.until((m) => m.type === 'welcome');
      const { id } = await collector.until((m) => m.type === 'welcome');
      const initial = await collector.until((m) => m.type === 'players');
      const { crown: location } = initial;
      assert.ok(ground(location.x, location.z) > WATER);
      assert.equal(
        initial.players.some((p) => p.king),
        false,
      );
      assert.deepEqual(
        (await a.until((m) => m.type === 'players', joinedAt)).crown,
        location,
      );

      const pose = { ...location, y: ground(location.x, location.z), yaw: 0 };
      collector.send({ ...pose, y: pose.y + 2, king: true });
      const above = await b.until(
        (m) =>
          m.type === 'players' &&
          m.players.some((p) => p.id === id && p.y === pose.y + 2),
      );
      assert.deepEqual(above.crown, location);

      await sleep(100);
      collector.send(pose);
      rival.send(pose);
      const claimed = (m) =>
        m.type === 'players' && [id, rivalId].includes(m.crown.holder);
      const snapshots = await Promise.all(
        [a, collector, rival].map((client) => client.until(claimed)),
      );
      const { holder, remainingMs } = snapshots[0].crown;
      assert.ok(holder === id || holder === rivalId);
      assert.ok(remainingMs > 59_000 && remainingMs <= 60_000);
      assert.equal(
        snapshots.every((m) => m.crown.holder === holder),
        true,
      );
      for (const snapshot of snapshots)
        assert.deepEqual(
          snapshot.players.filter((p) => p.king).map((p) => p.id),
          [holder],
        );

      const winner = holder === id ? collector : rival;
      const observer = holder === id ? rival : collector;
      const cursor = observer.received.length;
      await winner.close();
      const respawn = await observer.until(
        (m) => m.type === 'players' && 'x' in m.crown,
        cursor,
      );
      assert.notDeepEqual(respawn.crown, location);
      assert.equal(
        respawn.players.some((p) => p.king),
        false,
      );

      const next = {
        ...respawn.crown,
        y: ground(respawn.crown.x, respawn.crown.z),
        yaw: 0,
      };
      observer.send({ ...next, kingScale: 5 });
      const nextClaim = await observer.until(claimed, cursor);
      assert.notEqual(nextClaim.crown.holder, holder);
      assert.equal(nextClaim.players.find((p) => p.king)?.kingScale, 5);
      await observer.close();
    },
  );

  await t.test(
    'only the King can shoot and the whole room receives the hit',
    async (t) => {
      const [shooter, victim] = [connect(t), connect(t)];
      const me = await shooter.until((m) => m.type === 'welcome');
      const other = await victim.until((m) => m.type === 'welcome');
      const start = await shooter.until((m) => m.type === 'players');
      const onCrown = {
        ...start.crown,
        y: ground(start.crown.x, start.crown.z),
        yaw: 0,
      };
      const from = { x: 0.5, y: 40, z: 17.5, yaw: 0 };
      const at = { ...from, z: 10.5 };
      const aim = {
        type: 'shoot',
        yaw: 0,
        pitch: Math.atan2(0.75 - 2 * EYE_HEIGHT, from.z - at.z),
        kingScale: 2,
      };
      const atHeight = (id, y) => (m) =>
        m.type === 'players' && m.players.some((p) => p.id === id && p.y === y);
      victim.send(aim);
      victim.send(at);
      await victim.until(atHeight(other.id, at.y));
      assert.equal(
        victim.received.some((m) => m.type === 'gunshot'),
        false,
      );

      shooter.send(onCrown);
      await shooter.until(
        (m) => m.type === 'players' && m.crown.holder === me.id,
      );
      await sleep(100);
      shooter.send(from);
      await shooter.until(atHeight(me.id, from.y));
      shooter.send(aim);
      shooter.send(aim);
      const [shot, heardByVictim, heardByObserver] = await Promise.all(
        [shooter, victim, a].map((peer) =>
          peer.until((m) => m.type === 'gunshot'),
        ),
      );
      assert.deepEqual(heardByVictim, shot);
      assert.deepEqual(heardByObserver, shot);
      assert.equal(shot.shooter, me.id);
      assert.equal(shot.path.impact, true);
      assert.ok(Math.abs(shot.path.end[2] - at.z) < 0.4);
      assert.equal(shot.hit.id, other.id);
      assert.ok(HIT_LINES[shot.hit.line]);
      const { x, z, ...respawn } = shot.hit.respawn;
      assert.deepEqual(respawn, {
        id: other.id,
        slot: other.slot,
        spawnRevision: 1,
      });
      assert.ok(Math.hypot(x - SPAWN.x, z - SPAWN.z) <= RESPAWN_RADIUS);
      const cursor = victim.received.length;
      victim.send(at);
      const afterHit = await victim.until((m) => m.type === 'players', cursor);
      const respawned = afterHit.players.find((p) => p.id === other.id);
      assert.equal(respawned.x, x);
      assert.equal(respawned.z, z);
      assert.equal(respawned.y, ground(x, z));
      assert.equal(
        victim.received.filter((m) => m.type === 'gunshot').length,
        1,
      );
      await shooter.close();
    },
  );

  async function aimAtPope(king) {
    const { id, slot } = await king.until((m) => m.type === 'welcome');
    const { crown } = await king.until(
      (m) => m.type === 'players' && 'x' in m.crown,
    );
    king.send({ ...crown, y: ground(crown.x, crown.z), yaw: 0 });
    await king.until((m) => m.crown?.holder === id);
    await sleep(100);
    const pose = {
      ...POPE,
      x: POPE.x + 5.3,
      yaw: -Math.PI / 2,
      kingScale: 2,
    };
    const aim = { type: 'shoot', yaw: pose.yaw, pitch: -0.33, kingScale: 2 };
    king.send(pose);
    await king.until((m) =>
      m.players?.some((p) => p.id === id && p.x === pose.x),
    );
    return { id, slot, crown, pose, aim };
  }

  await t.test(
    'the Pope strikes once, respawns the shooter without King powers and frees the crown',
    async (t) => {
      const king = connect(t);
      const { id, slot, crown, pose, aim } = await aimAtPope(king);
      const cursor = a.received.length;
      const start = performance.now();
      king.send(aim);
      const shot = await king.until(
        (m) => m.type === 'gunshot' && m.shooter === id,
      );
      assert.equal(shot.popeHit, true);
      assert.equal(shot.hit, undefined);
      assert.deepEqual(
        await a.until((m) => m.type === 'gunshot', cursor),
        shot,
      );
      await sleep(600);
      king.send(aim);
      // Movement does not redirect the bolt to another player.
      king.send({ ...pose, z: pose.z + 1 });
      const charging = await king.until((m) =>
        m.players?.some((p) => p.id === id && p.z === pose.z + 1),
      );
      assert.equal(charging.crown.holder, id);
      const hit = await king.until((m) => m.type === 'lightning-hit');
      assert.ok(POPE_RESPAWN_MS > POPE_STRIKE_MS);
      assert.ok(performance.now() - start >= POPE_RESPAWN_MS - 10);
      assert.deepEqual(
        await a.until((m) => m.type === 'lightning-hit', cursor),
        hit,
      );
      const { x, z, ...rest } = hit.respawn;
      assert.deepEqual(rest, {
        id,
        slot,
        spawnRevision: 1,
        cause: 'lightning',
      });
      assert.ok(Math.hypot(x - SPAWN.x, z - SPAWN.z) <= RESPAWN_RADIUS);
      const after = king.received.length;
      king.send(pose);
      const state = await king.until((m) => m.type === 'players', after);
      const player = state.players.find((p) => p.id === id);
      assert.deepEqual([player.x, player.y, player.z], [x, ground(x, z), z]);
      assert.equal(player.king, undefined);
      assert.equal(player.kingScale, undefined);
      assert.ok('x' in state.crown && 'z' in state.crown);
      assert.notDeepEqual(state.crown, crown);
      const witness = await a.until(
        (m) =>
          m.type === 'players' &&
          m.players.some((p) => p.id === id && p.x === x),
        cursor,
      );
      assert.deepEqual(witness.crown, state.crown);
      assert.ok(witness.players.every((p) => !p.king));

      // Acknowledge the new spawn, then try firing with the old size.
      // The shot must be rejected even after the movement lock clears.
      const moved = {
        ...pose,
        x: x + 0.1,
        y: ground(x, z),
        z,
        spawnRevision: 1,
      };
      king.send(moved);
      await king.until((m) =>
        m.players?.some((p) => p.id === id && p.x === moved.x),
      );
      king.send(aim);
      const next = connect(t);
      const nextPlayer = await next.until((m) => m.type === 'welcome');
      next.send({
        ...state.crown,
        y: ground(state.crown.x, state.crown.z),
        yaw: 0,
      });
      const claimed = await king.until(
        (m) => m.crown?.holder === nextPlayer.id,
      );
      assert.deepEqual(
        claimed.players.filter((p) => p.king).map((p) => p.id),
        [nextPlayer.id],
      );
      assert.equal(king.received.filter((m) => m.type === 'gunshot').length, 1);
      assert.equal(
        king.received.filter((m) => m.type === 'lightning-hit').length,
        1,
      );
      await next.close();
      await king.close();
    },
  );

  await t.test(
    'the crown returns even if the shooter disconnects during the strike',
    async (t) => {
      const session = randomBytes(16).toString('hex');
      const shooter = connect(t, session);
      const { id, crown, aim } = await aimAtPope(shooter);
      shooter.send(aim);
      await shooter.until((m) => m.type === 'gunshot' && m.popeHit);
      const cursor = b.received.length;
      await shooter.drop();
      await b.until(
        (m) => m.crown?.holder === id && m.players.every((p) => p.id !== id),
        cursor,
      );
      const returned = await b.until(
        (m) => m.type === 'players' && 'x' in m.crown,
        cursor,
      );
      assert.notDeepEqual(returned.crown, crown);
      const rejoined = connect(t, session);
      const state = await rejoined.until((m) => m.type === 'players');
      assert.deepEqual(state.crown, returned.crown);
      await rejoined.close();
    },
  );

  await t.test(
    'broadcasts paper impacts and replays them for late joiners',
    async (t) => {
      const king = connect(t);
      const { id } = await king.until((m) => m.type === 'welcome');
      const { crown } = await king.until(
        (m) => m.type === 'players' && 'x' in m.crown,
      );
      king.send({ ...crown, y: ground(crown.x, crown.z), yaw: 0 });
      await king.until((m) => m.crown?.holder === id);
      await sleep(100);
      const atBoard = {
        x: 0.9,
        y: ground(0.5, 8.5) + 2.35 - EYE_HEIGHT,
        z: 13.5,
        yaw: 0,
      };
      king.send(atBoard);
      await king.until((m) =>
        m.players?.some((p) => p.id === id && p.z === atBoard.z),
      );
      king.send({ type: 'shoot', yaw: 0, pitch: 0, kingScale: 1 });
      const shot = await king.until(
        (m) => m.type === 'gunshot' && m.shooter === id,
      );
      assert.equal(shot.path.postMark?.kind, 'board');
      assert.equal(shot.path.postMark.station, 0);
      assert.equal(shot.path.postMark.side, 1);
      assert.deepEqual(
        (await b.until((m) => m.type === 'gunshot' && m.shooter === id)).path
          .postMark,
        shot.path.postMark,
      );
      const late = connect(t);
      const { marks } = await late.until((m) => m.type === 'post-marks');
      assert.deepEqual(marks, [shot.path.postMark]);
      await king.close();
    },
  );

  await t.test(
    'shares the landing immediately and retains it for exactly one minute across restart and the daily reset',
    async () => {
      const location = { x: 0.75, z: 17.25 };
      const initialPlots = await b.until((m) => m.type === 'plots');
      assert.equal(initialPlots.day, '2026-11-19');
      assert.deepEqual(initialPlots.papers, [regularPost.paper]);

      const publicTime = resetTime - 1;
      const header = signHeader(worldPost, authorKey.privateKey);
      const place = (key, location) =>
        placement(key, worldPost.id, location, header, publicTime);
      const signedPlacement = place(authorKey, location);
      const otherLocation = { x: 3, z: 10 };
      const unsigned = { type: 'place', id: worldPost.id, ...otherLocation };
      const denied = [
        ['missing signature', unsigned],
        ['wrong signer', place(otherKey, otherLocation)],
        ['changed coordinates', { ...signedPlacement, ...otherLocation }],
        [
          'wrong application',
          placement(
            authorKey,
            regularPost.id,
            location,
            signHeader(regularPost, authorKey.privateKey),
            publicTime,
          ),
        ],
        [
          'wrong event header',
          {
            ...signedPlacement,
            signedEvent: signHeader(worldPost, otherKey.privateKey),
          },
        ],
      ];
      for (const [reason, message] of denied) {
        const sender = connect(t);
        const player = await sender.until((m) => m.type === 'welcome');
        sender.send(message);
        sender.send({ x: 1, y: 2, z: 3, yaw: 0 });
        await b.until(
          (m) =>
            m.type === 'players' && m.players.some((p) => p.id === player.id),
        );
        assert.equal(
          b.received.some((m) => m.type === 'placements'),
          false,
          reason,
        );
      }

      a.send(signedPlacement);
      const placed = (m) =>
        m.type === 'placements' &&
        m.posts.some((post) => post.id === worldPost.id);
      const expected = {
        id: worldPost.id,
        ...location,
        landedAt: resetTime - 1,
        floor: Math.max(WATER, ground(location.x, location.z)),
      };
      for (const connection of [a, b]) {
        const message = await connection.until(placed);
        assert.equal(message.day, '2026-11-19');
        assert.equal(message.live, true);
        assert.deepEqual(message.posts, [expected]);
      }

      await stopServer();
      await startServer();
      const viewer = connect(t);
      const restored = await viewer.until(placed);
      assert.equal(restored.live, false);
      assert.deepEqual(restored.posts, [expected]);

      const afterRestore = viewer.received.length;
      viewer.send(place(authorKey, otherLocation));
      const duplicate = await viewer.until(placed, afterRestore);
      assert.equal(duplicate.live, false);
      assert.deepEqual(duplicate.posts, [expected]);

      await writeFile(clock, String(resetTime));
      const nextDayViewer = connect(t);
      assert.deepEqual(
        await nextDayViewer.until(
          (m) => m.type === 'plots' && m.day === '2026-11-20',
        ),
        { type: 'plots', day: '2026-11-20', papers: [] },
      );
      assert.deepEqual((await nextDayViewer.until(placed)).posts, [expected]);

      await writeFile(clock, String(publicTime + 60_000));
      const expiredViewer = connect(t);
      await expiredViewer.until((m) => m.type === 'welcome');
      expiredViewer.send(signedPlacement);
      expiredViewer.send({ x: 1, y: 2, z: 3, yaw: 0 });
      await expiredViewer.until(
        (m) => m.type === 'players' && m.players.length > 0,
      );
      assert.equal(expiredViewer.received.some(placed), false);
    },
  );

  await t.test(
    'shares one hourly lighthouse trip and keeps the archive across restarts',
    async (t) => {
      await stopServer();
      const archiveFile = join(dir, 'lighthouse-plots.json');
      const { id, paper } = olderPost;
      const older = { id, paper };
      await writeFile(
        archiveFile,
        JSON.stringify({ lighthouse: { archive: [older] } }),
      );
      await writeFile(clock, String(resetTime - 1));
      await startServer(archiveFile);

      const staged = (m) =>
        m.type === 'lighthouse' && m.waiting?.id === regularPost.id;
      const flying = (m) =>
        m.type === 'lighthouse' && m.trip?.post.id === regularPost.id;
      const [viewer, other] = [connect(t), connect(t)];
      for (const peer of [viewer, other]) {
        const waiting = await peer.until(staged);
        assert.equal(waiting.trip, undefined);
        assert.deepEqual(waiting.latest, older);
      }

      await writeFile(clock, String(resetTime));
      const delivery = {
        startedAt: resetTime,
        post: { id: regularPost.id, paper: regularPost.paper },
      };
      for (const peer of [viewer, other]) {
        const inFlight = await peer.until(flying);
        assert.deepEqual(inFlight.trip, delivery);
        assert.equal(inFlight.waiting, undefined);
        assert.equal(inFlight.count, 1);
      }

      await stopServer();
      await writeFile(clock, String(resetTime + DELIVERY_DURATION_MS - 1));
      await startServer(archiveFile);
      const resumed = connect(t);
      assert.deepEqual((await resumed.until(flying)).trip, delivery);
      await writeFile(clock, String(resetTime + DELIVERY_DURATION_MS));
      const delivered = (m) => m.type === 'lighthouse' && m.count === 2;
      const landed = await resumed.until(delivered);
      assert.deepEqual(landed.latest, delivery.post);
      assert.equal(landed.trip, undefined);

      await stopServer();
      await startServer(archiveFile);
      const late = connect(t);
      assert.deepEqual((await late.until(delivered)).latest, delivery.post);
      late.send({ type: 'lighthouse-page', index: 0 });
      assert.deepEqual(await late.until((m) => m.type === 'lighthouse-page'), {
        type: 'lighthouse-page',
        index: 0,
        post: older,
      });
      const after = late.received.length;
      await writeFile(clock, String(resetTime + DELIVERY_HOUR_MS));
      await late.until((m) => m.type === 'players', after);
      assert.equal(late.received.slice(after).some(flying), false);
    },
  );

  await t.test(
    'previews the top post only in the last five minutes and rechecks moderation at departure',
    async (t) => {
      await stopServer();
      const previewTime = moderationTime - 5 * 60_000;
      await writeFile(clock, String(previewTime - 1));
      await startServer(join(dir, 'moderated-plots.json'));
      const viewer = connect(t);
      const staged = (m) =>
        m.type === 'lighthouse' && m.waiting?.id === regularPost.id;
      await viewer.until((m) => m.type === 'players');
      assert.equal(viewer.received.some(staged), false);

      await writeFile(clock, String(previewTime));
      assert.equal((await viewer.until(staged)).now, previewTime);
      await writeFile(clock, String(moderationTime - 1));
      const late = connect(t);
      assert.equal((await late.until(staged)).now, moderationTime - 1);
      const cursor = viewer.received.length;
      await writeFile(clock, String(moderationTime));
      const { trip } = await viewer.until(
        (m) => m.type === 'lighthouse' && m.trip,
        cursor,
      );
      assert.equal(trip.startedAt, moderationTime);
      assert.equal(trip.post.id, olderPost.id);
      await writeFile(clock, String(moderationTime + DELIVERY_DURATION_MS));
      const landed = await viewer.until(
        (m) => m.type === 'lighthouse' && m.latest?.id === olderPost.id,
        cursor,
      );
      assert.equal(landed.waiting, undefined);
      assert.equal(landed.trip, undefined);
    },
  );

  await t.test(
    'starts a ceremony off the hour for each new build and skips restarts of the same build',
    async (t) => {
      await stopServer();
      const archiveFile = join(dir, 'deploy-plots.json');
      const launchTime = resetTime + 5 * 60_000;
      const flying = (m) => m.type === 'lighthouse' && m.trip;
      await writeFile(clock, String(launchTime));
      await startServer(archiveFile, undefined, 'first-deploy.mjs');
      const first = connect(t);
      assert.equal(
        (await first.until((m) => m.type === 'welcome')).commit,
        firstCommit,
      );
      assert.deepEqual((await first.until(flying)).trip, {
        startedAt: launchTime,
        post: { id: regularPost.id, paper: regularPost.paper },
      });

      await stopServer();
      await writeFile(clock, String(launchTime + DELIVERY_DURATION_MS + 1));
      await startServer(archiveFile, undefined, 'first-deploy.mjs');
      const restarted = connect(t);
      const afterRestart = await restarted.until(
        (m) => m.type === 'lighthouse' && m.count === 1,
      );
      assert.equal(afterRestart.latest.id, regularPost.id);
      assert.equal(afterRestart.waiting, undefined);
      assert.equal(afterRestart.trip, undefined);
      const cursor = restarted.received.length;
      await restarted.until((m) => m.type === 'players', cursor);
      assert.equal(restarted.received.slice(cursor).some(flying), false);
      assert.equal(
        restarted.received.some((m) => m.waiting),
        false,
      );

      await stopServer();
      const nextLaunch = launchTime + 2 * 60_000;
      await writeFile(clock, String(nextLaunch));
      await startServer(archiveFile, undefined, 'second-deploy.mjs');
      const second = connect(t);
      assert.equal(
        (await second.until((m) => m.type === 'welcome')).commit,
        secondCommit,
      );
      assert.deepEqual((await second.until(flying)).trip, {
        startedAt: nextLaunch,
        post: { id: olderPost.id, paper: olderPost.paper },
      });
    },
  );
});
