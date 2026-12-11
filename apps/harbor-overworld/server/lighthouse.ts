import {
  DELIVERY_DURATION_MS,
  DELIVERY_HOUR_MS,
} from '../src/world/lighthouse-delivery.ts';
import {
  isLighthousePaper,
  isLighthouseTrip,
  type LighthousePaper,
  type LighthouseSnapshot,
  type LighthouseTrip,
} from '../src/world/presence-protocol.ts';

const PREVIEW_MS = 5 * 60_000;

export function createLighthouseDeliveries(now: number, practice = false) {
  const archive: LighthousePaper[] = [];
  const delivered = new Set<string>();
  let waiting: LighthousePaper | undefined;
  let trip: LighthouseTrip | undefined;
  let lastDeployment: string | undefined;
  let nextHour = (Math.floor(now / DELIVERY_HOUR_MS) + 1) * DELIVERY_HOUR_MS;

  function previewOpen(now: number) {
    return practice || (now >= nextHour - PREVIEW_MS && now < nextHour);
  }

  function has(id: string) {
    return trip?.post.id === id || delivered.has(id);
  }

  function finish(post: LighthousePaper) {
    delivered.add(post.id);
    archive.push(post);
  }

  return {
    has,
    previewOpen,
    get inFlight() {
      return !!trip;
    },
    needsDeployment(commit: string) {
      return !!commit && commit !== lastDeployment;
    },
    markDeployment(commit: string) {
      lastDeployment = commit;
    },
    stage(post: LighthousePaper | undefined) {
      if (waiting?.id === post?.id || (post && has(post.id))) return false;
      waiting = post;
      return true;
    },
    due(now: number) {
      if (now < nextHour) return;
      const hour = Math.floor(now / DELIVERY_HOUR_MS) * DELIVERY_HOUR_MS;
      nextHour = hour + DELIVERY_HOUR_MS;
      return hour;
    },
    depart(now: number) {
      if (!waiting || trip) return false;
      trip = { post: waiting, startedAt: now };
      waiting = undefined;
      return true;
    },
    advance(now: number) {
      if (!trip || now - trip.startedAt < DELIVERY_DURATION_MS) return false;
      finish(trip.post);
      trip = undefined;
      return true;
    },
    snapshot(now: number): LighthouseSnapshot {
      return {
        type: 'lighthouse',
        now,
        waiting: previewOpen(now) ? waiting : undefined,
        trip,
        latest: archive.at(-1),
        count: archive.length,
      };
    },
    page(index: number) {
      return archive[index];
    },
    save() {
      return { archive, trip, lastDeployment };
    },
    restore(value: unknown) {
      if (!value || typeof value !== 'object') return;
      if ('lastDeployment' in value && typeof value.lastDeployment === 'string')
        lastDeployment = value.lastDeployment;
      if ('archive' in value && Array.isArray(value.archive)) {
        for (const post of value.archive)
          if (isLighthousePaper(post) && !has(post.id)) finish(post);
      }
      if (
        'trip' in value &&
        isLighthouseTrip(value.trip) &&
        !has(value.trip.post.id)
      )
        trip = value.trip;
    },
  };
}
