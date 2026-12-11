import { nextDropFloor } from '../src/world/post-marks.ts';
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { GrpcWebFetchTransport } from '@protobuf-ts/grpcweb-transport';
import { Content } from '../../../packages/js-core/src/proto/polycentric/v2/content.ts';
import {
  Event,
  EventBundle,
  SignedEvent,
} from '../../../packages/js-core/src/proto/polycentric/v2/events.ts';
import { EventKey } from '../../../packages/js-core/src/proto/polycentric/v2/event_key.ts';
import { FeedsServiceClient } from '../../../packages/js-core/src/proto/polycentric/v2/feeds.client.ts';
import { KeyType } from '../../../packages/js-core/src/proto/polycentric/v2/keypair.ts';
import { SortPostsBy } from '../../../packages/js-core/src/proto/polycentric/v2/search.ts';
import { BUILD_COMMIT } from '../src/world/build.ts';
import {
  isPlacedPost,
  type LighthousePaper,
  type LighthouseSnapshot,
  OVERWORLD_APPLICATION,
  type PlacedPost,
  type Placement,
  placementChallenge,
  type PlotSnapshot,
  plotDay,
  postExpired,
} from '../src/world/presence-protocol.ts';
import { STATIONS } from '../src/world/terrain.ts';
import { createLighthouseDeliveries } from './lighthouse.ts';
import { verifyProof } from './signature.ts';

const capacity = STATIONS.length;
const FEED_PAGE_LIMIT = 5;
const DEPLOYMENT_RETRY_MS = 60_000;
// Canonical moderation label values from Harbor's ModerationLabel enum.
const MODERATION_LABELS = [
  'hate',
  'self-harm',
  'sexually-suggestive',
  'sexually-explicit',
  'violence',
];

function connectFeed(baseUrl: string) {
  const feed = new FeedsServiceClient(
    new GrpcWebFetchTransport({ baseUrl, format: 'binary' }),
  );
  return (forwardToken?: string, sortBy = SortPostsBy.LATEST) =>
    feed.getExploreFeed(
      {
        pageParams: { limit: 50, forwardToken },
        omitLabels: sortBy === SortPostsBy.TOP ? MODERATION_LABELS : [],
        sortBy,
      },
      { timeout: 6000 },
    ).response;
}

export type PlotFeed = ReturnType<typeof connectFeed>;
const configuredFeedUrls = process.env.OVERWORLD_FEED_BASE_URLS?.split(',')
  .map((url) => url.trim())
  .filter(Boolean);
const feedUrls = configuredFeedUrls?.length
  ? configuredFeedUrls
  : ['https://srv.harbor.social', 'https://srv.polycentric.io'];
const harborFeeds = feedUrls.map(connectFeed);
// The public fallback used for noticeboards may serve a different moderator.
const defaultDeliveryFeeds = configuredFeedUrls?.length
  ? harborFeeds
  : harborFeeds.slice(0, 1);

function postId(key: EventKey) {
  return Buffer.from(EventKey.toBinary(key)).toString('hex');
}

function readCandidates(bundles: EventBundle[], now: number) {
  const posts = [];
  for (const bundle of bundles) {
    if (!bundle.signedEvent || !bundle.serializedContent) continue;
    try {
      const event = Event.fromBinary(bundle.signedEvent.eventBytes);
      const time = Number(event.createdAt ?? 0n);
      if (!event.key || time <= 0 || time > now) continue;
      const { contentBody } = Content.fromBinary(
        bundle.serializedContent.contentBytes,
      );
      if (contentBody.oneofKind !== 'post') continue;
      const paper = EventBundle.toBinary(bundle);
      if (paper.byteLength > 12 * 1024) continue;
      posts.push({
        id: postId(event.key),
        application: event.application?.id,
        reply: !!contentBody.post.reply,
        selfModerated: contentBody.post.labels.some((value) =>
          MODERATION_LABELS.includes(value),
        ),
        reactions:
          bundle.meta?.reactionCount ??
          bundle.meta?.emojiReactions.reduce(
            (total, { count }) => total + count,
            0,
          ) ??
          0,
        time,
        paper: Buffer.from(paper).toString('base64'),
      });
    } catch {
      // Ignore entries the client cannot decode.
    }
  }
  return posts;
}

async function topDelivery(feed: PlotFeed, used: (id: string) => boolean) {
  const moderated = new Set<string>();
  const candidates = new Map<
    string,
    ReturnType<typeof readCandidates>[number]
  >();
  let cursor: string | undefined;
  for (let i = 0; i < FEED_PAGE_LIMIT; i++) {
    const page = await feed(cursor, SortPostsBy.TOP);
    for (const { eventBundle } of page.eventHints) {
      const content = eventBundle?.serializedContent?.contentBytes;
      if (!content) continue;
      try {
        const { contentBody } = Content.fromBinary(content);
        // Explore only returns label events from its configured moderator.
        if (
          contentBody.oneofKind === 'labels' &&
          contentBody.labels.eventKey &&
          contentBody.labels.labelValues.length
        )
          moderated.add(postId(contentBody.labels.eventKey));
      } catch {
        // A malformed hint does not describe a moderation label.
      }
    }
    for (const post of readCandidates(page.eventBundles, Date.now())) {
      if (post.selfModerated) moderated.add(post.id);
      if (
        !post.reply &&
        post.application !== OVERWORLD_APPLICATION &&
        !used(post.id)
      )
        candidates.set(post.id, post);
    }
    const next = page.pageInfo?.endCursor;
    if (!page.pageInfo?.hasNextPage || !next || next === cursor) break;
    cursor = next;
  }
  const winner = [...candidates.values()]
    .filter(({ id }) => !moderated.has(id))
    .sort(
      (a, b) =>
        b.reactions - a.reactions ||
        b.time - a.time ||
        a.id.localeCompare(b.id),
    )[0];
  if (winner) return { id: winner.id, paper: winner.paper };
}

export function createPlots(
  file: string | undefined,
  broadcast: (snapshot: PlotSnapshot | LighthouseSnapshot) => void,
  placed: (day: string, post: PlacedPost) => void,
  feeds = harborFeeds,
  practice = false,
) {
  const startedAt = Date.now();
  let day = plotDay(startedAt);
  let plots = new Map<string, string>();
  const placements = new Map<string, PlacedPost>();
  const lighthouse = createLighthouseDeliveries(startedAt, practice);
  const deliveryFeeds = feeds === harborFeeds ? defaultDeliveryFeeds : feeds;
  let ready = false;
  if (file) {
    try {
      const state = JSON.parse(readFileSync(file, 'utf8'));
      lighthouse.restore(state.lighthouse);
      if (state.day === day && Array.isArray(state.plots)) {
        plots = new Map(state.plots.slice(0, capacity));
        ready = true;
      }
      if (Array.isArray(state.placements)) {
        for (const post of state.placements)
          if (isPlacedPost(post) && !postExpired(post.landedAt)) {
            placements.set(post.id, {
              ...post,
              floor:
                post.floor ??
                nextDropFloor(post.x, post.z, placements.values()),
            });
          }
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT')
        console.warn('Could not restore plots:', error);
    }
  }

  function snapshot(): PlotSnapshot | undefined {
    if (ready) return { type: 'plots', day, papers: [...plots.values()] };
  }

  function save() {
    if (file) {
      try {
        writeFileSync(
          `${file}.tmp`,
          JSON.stringify({
            day,
            plots: [...plots],
            placements: [...placements.values()],
            lighthouse: lighthouse.save(),
          }),
        );
        renameSync(`${file}.tmp`, file);
      } catch (error) {
        console.warn('Could not save Overworld plots:', error);
      }
    }
  }

  function reset(now = Date.now()) {
    const current = plotDay(now);
    if (day !== current) {
      day = current;
      plots.clear();
      save();
      broadcast({ type: 'plots', day, papers: [] });
    }
  }

  function prune(now = Date.now()) {
    for (const [id, post] of placements)
      if (postExpired(post.landedAt, now)) placements.delete(id);
  }

  function place({ id, x, z, proof, publishedAt, signedEvent }: Placement) {
    const now = Date.now();
    reset(now);
    prune(now);
    if (postExpired(publishedAt, now) || publishedAt > now + 5000) return;
    const existing = placements.get(id);
    if (existing) return existing;
    try {
      const signed = SignedEvent.fromBinary(Buffer.from(signedEvent, 'base64'));
      const event = Event.fromBinary(signed.eventBytes);
      const key = event.key;
      if (
        !key ||
        key.collection !== 2 ||
        !/^[a-f0-9]{64}$/.test(key.identity) ||
        Buffer.from(EventKey.toBinary(key)).toString('hex') !== id ||
        event.application?.id !== OVERWORLD_APPLICATION ||
        key.signedBy?.keyType !== KeyType.ED25519 ||
        !verifyProof(
          key.signedBy.key,
          signed.eventBytes,
          Buffer.from(signed.signature).toString('hex'),
        ) ||
        !verifyProof(
          key.signedBy.key,
          placementChallenge(id, x, z, publishedAt),
          proof,
        )
      )
        return;
      const placement = {
        id,
        x,
        z,
        landedAt: publishedAt,
        floor: nextDropFloor(x, z, placements.values()),
      };
      placements.set(id, placement);
      save();
      placed(day, placement);
    } catch {
      // Ignore malformed placement requests.
    }
  }

  let polling = false;
  async function poll() {
    prune();
    reset();
    const current = day;
    if (polling || plots.size >= capacity) return;
    polling = true;
    try {
      const firstPage = await Promise.any(
        feeds.map(async (feed) => ({ feed, page: await feed() })),
      );
      const { feed } = firstPage;
      let page = firstPage.page;
      let cursor: string | undefined;
      const candidates = new Map<
        string,
        ReturnType<typeof readCandidates>[number]
      >();
      for (let i = 0; i < FEED_PAGE_LIMIT; i++) {
        const now = Date.now();
        if (day !== current || plotDay(now) !== current) return;
        for (const post of readCandidates(page.eventBundles, now)) {
          if (post.reply || post.application === OVERWORLD_APPLICATION)
            continue;
          if (plotDay(post.time) === day && !plots.has(post.id))
            candidates.set(post.id, post);
        }
        const next = page.pageInfo?.endCursor;
        if (
          plots.size + candidates.size >= capacity ||
          i + 1 === FEED_PAGE_LIMIT ||
          !page.pageInfo?.hasNextPage ||
          !next ||
          next === cursor
        )
          break;
        cursor = next;
        const following = await feed(cursor).catch(() => undefined);
        if (!following) break;
        page = following;
      }
      if (plotDay(Date.now()) !== current) return;
      const before = plots.size;
      const ordered = [...candidates.values()].sort(
        (a, b) => a.time - b.time || a.id.localeCompare(b.id),
      );
      for (const { id, paper } of ordered.slice(0, capacity - plots.size))
        plots.set(id, paper);
      const first = !ready;
      ready = true;
      if (first || plots.size !== before) {
        save();
        broadcast({ type: 'plots', day, papers: [...plots.values()] });
      }
    } catch (error) {
      console.warn('Could not refresh Overworld plots:', error);
    } finally {
      polling = false;
    }
  }

  type Selection = { post?: LighthousePaper };
  let selecting: Promise<Selection | undefined> | undefined;
  function choosePost(fresh = false): Promise<Selection | undefined> {
    if (fresh && selecting)
      return selecting.catch(() => undefined).then(() => choosePost());
    selecting ??= (async () => {
      let failure: unknown;
      for (const feed of deliveryFeeds) {
        try {
          return { post: await topDelivery(feed, lighthouse.has) };
        } catch (error) {
          failure = error;
        }
      }
      if (failure)
        console.warn('Could not refresh lighthouse candidates:', failure);
    })().finally(() => {
      selecting = undefined;
    });
    return selecting;
  }

  let startingCeremony = false;
  let nextDeploymentAttempt = startedAt;
  let nextPreviewRefresh = startedAt;

  function refreshWaiting(now: number) {
    if (now < nextPreviewRefresh || !lighthouse.previewOpen(now)) return;
    nextPreviewRefresh = now + 60_000;
    void choosePost().then((selection) => {
      const receivedAt = Date.now();
      // The hour may have turned during the feed request.
      if (startingCeremony || !lighthouse.previewOpen(receivedAt)) return;
      if (lighthouse.stage(selection?.post))
        broadcast(lighthouse.snapshot(receivedAt));
    });
  }

  void poll();
  const timer = setInterval(() => void poll(), 12_000);
  timer.unref();
  return {
    snapshot,
    lighthouseSnapshot: () => lighthouse.snapshot(Date.now()),
    lighthousePage: lighthouse.page,
    advanceLighthouse(now: number) {
      if (lighthouse.advance(now)) {
        save();
        broadcast(lighthouse.snapshot(now));
      }
      const hourly = lighthouse.due(now) !== undefined;
      if (startingCeremony || lighthouse.inFlight) return;
      const deployment = lighthouse.needsDeployment(BUILD_COMMIT);
      if (!hourly && (!deployment || now < nextDeploymentAttempt)) {
        refreshWaiting(now);
        return;
      }
      if (deployment) nextDeploymentAttempt = now + DEPLOYMENT_RETRY_MS;
      startingCeremony = true;
      void choosePost(hourly)
        .then((selection) => {
          const changed = lighthouse.stage(selection?.post);
          const started = lighthouse.depart(Date.now());
          // Persist the deployment and its trip together. A failed lookup can retry.
          const handledDeployment = deployment && selection;
          if (handledDeployment) lighthouse.markDeployment(BUILD_COMMIT);
          if (started || handledDeployment) save();
          if (changed || started) broadcast(lighthouse.snapshot(Date.now()));
        })
        .finally(() => {
          startingCeremony = false;
        });
    },
    placements() {
      prune();
      reset();
      return { day, posts: placements.values() };
    },
    place,
    close() {
      clearInterval(timer);
    },
  };
}
