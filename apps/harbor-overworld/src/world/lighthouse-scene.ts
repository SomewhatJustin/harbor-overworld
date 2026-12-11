import {
  DELIVERY_ARRIVAL_MS,
  DELIVERY_DURATION_MS,
  DELIVERY_ROOF,
  DELIVERY_SOURCE,
  deliveryPose,
  deliveryScale,
  ROOF_POST_SCALE,
} from './lighthouse-delivery.ts';
import type { PostNotice } from './notice';
import { DROP_DURATION } from './post-marks.ts';
import type {
  LighthouseArchivePage,
  LighthousePaper,
  LighthouseSnapshot,
} from './presence-protocol';

export function lighthouseTextureId(notice: PostNotice) {
  return `lighthouse:${notice.post.id}`;
}

function card(notice: PostNotice, position: typeof DELIVERY_SOURCE, scale = 1) {
  return {
    notice,
    drop: {
      ...position,
      id: lighthouseTextureId(notice),
      paper: notice.canvas,
      start: -DROP_DURATION,
      drawRange: Infinity,
      scale,
    },
  };
}

export function createLighthouseScene(
  makeNotice: (paper: LighthousePaper) => PostNotice | undefined,
) {
  let waiting: PostNotice | undefined;
  let carried: PostNotice | undefined;
  let latest: PostNotice | undefined;
  let archived: PostNotice | undefined;
  let start = 0;
  let startedAt: number | undefined;
  let count = 0;
  let index = -1;
  let requested: number | undefined;

  function notice(paper: LighthousePaper | undefined) {
    if (!paper) return;
    return (
      [waiting, carried, latest, archived].find(
        (notice) => notice?.post.id === paper.id,
      ) ?? makeNotice(paper)
    );
  }

  return {
    update(state: LighthouseSnapshot, receivedAt: number) {
      // Reuse the same canvas as the card moves from the source to the roof.
      const next = notice(state.waiting);
      const carrying = notice(state.trip?.post);
      latest = notice(state.latest);
      waiting = next;
      carried = carrying;
      if (state.trip) {
        const syncedStart = receivedAt - (state.now - state.trip.startedAt);
        if (
          state.trip.startedAt !== startedAt ||
          Math.abs(start - syncedStart) > 1000
        )
          start = syncedStart;
      }
      startedAt = state.trip?.startedAt;
      if (state.count < count || (state.count > count && index === count - 1)) {
        index = state.count - 1;
        archived = latest;
        requested = undefined;
      }
      count = state.count;
    },
    page({ index: received, post }: LighthouseArchivePage) {
      if (received !== requested || received >= count) return;
      const next = notice(post);
      if (next) {
        archived = next;
        index = received;
      }
      requested = undefined;
    },
    browse(offset: number, request: (index: number) => boolean) {
      const target = index + offset;
      if (target < 0 || target >= count) return;
      if (target === count - 1) {
        archived = latest;
        index = target;
        requested = undefined;
      } else if (request(target)) {
        requested = target;
      }
    },
    older(focused: PostNotice | undefined) {
      return !!focused && focused === archived && index > 0;
    },
    newer(focused: PostNotice | undefined) {
      return !!focused && focused === archived && index < count - 1;
    },
    includes(notice: PostNotice) {
      return (
        notice === waiting ||
        notice === carried ||
        notice === latest ||
        notice === archived
      );
    },
    frame(time: number) {
      const elapsed = time - start;
      const motion =
        carried && elapsed < DELIVERY_DURATION_MS
          ? deliveryPose(elapsed)
          : undefined;
      const arrived = !!carried && elapsed >= DELIVERY_ARRIVAL_MS;
      const source =
        waiting && (!motion || elapsed >= 6_000) ? waiting : undefined;
      const landing = arrived && index === count - 1;
      const roof = landing ? carried : archived;
      const scale = landing ? deliveryScale(elapsed) : ROOF_POST_SCALE;
      return {
        motion,
        cards: [
          ...(source ? [card(source, DELIVERY_SOURCE)] : []),
          ...(carried && motion && !arrived
            ? [card(carried, motion.post)]
            : []),
          ...(roof ? [card(roof, DELIVERY_ROOF, scale)] : []),
        ],
      };
    },
  };
}

export function lighthouseDemoFrame(notice: PostNotice, elapsed: number) {
  const motion =
    elapsed >= 0 && elapsed < DELIVERY_DURATION_MS
      ? deliveryPose(elapsed)
      : undefined;
  return {
    motion,
    cards: [
      card(
        notice,
        motion?.post ?? (elapsed < 0 ? DELIVERY_SOURCE : DELIVERY_ROOF),
        deliveryScale(elapsed),
      ),
    ],
  };
}
