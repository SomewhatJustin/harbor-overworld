import { toDigestKey, type v2 } from '@polycentric/js-core';
import { HARBOR_PRODUCTION_SERVERS } from '../client/client';
import type { PostAttachment } from '../data/post-media';
import { pickImageVariant } from '../data/posts';
import { loadGif } from './gif';

export function blobUrls(blob: v2.Blob | undefined) {
  if (!blob?.digest) return [];
  const key = toDigestKey(blob.digest);
  if (import.meta.env.DEV && import.meta.env.MODE === 'playground')
    return [
      `/__playground/blob/${key}`,
      ...HARBOR_PRODUCTION_SERVERS.map((server) => `${server}/blob/${key}`),
    ];
  return HARBOR_PRODUCTION_SERVERS.map((server) => `${server}/blob/${key}`);
}

export function loadImage(
  urls: readonly string[],
  loaded: (image: HTMLImageElement) => void,
  missing?: () => void,
) {
  const image = new Image();
  image.crossOrigin = 'anonymous';
  image.onload = () => loaded(image);
  let attempt = 0;
  function next() {
    const url = urls[attempt++];
    if (url) image.src = url;
    else missing?.();
  }
  image.onerror = next;
  next();
}

export function noticeMedia(attachment: PostAttachment, width: number) {
  const imageBlob = pickImageVariant(attachment.images, width)?.blob;
  const animated = attachment.animated || imageBlob?.mimeType === 'image/gif';
  const videoUrls = blobUrls(attachment.video?.blob);
  const videoType = attachment.video?.blob?.mimeType;
  const gifUrls = animated ? blobUrls(imageBlob) : [];
  const posterUrls = animated
    ? blobUrls(pickImageVariant(attachment.video?.thumbnails, width)?.blob)
    : blobUrls(imageBlob);
  if (!videoUrls.length && !gifUrls.length && !posterUrls.length) return;

  let poster: HTMLImageElement | undefined;
  let video: HTMLVideoElement | undefined;
  let gif: Awaited<ReturnType<typeof loadGif>> | undefined;
  let requested = false;
  let playing = false;
  let missing = false;
  let previousMissing = false;
  let previousSource: CanvasImageSource | undefined;
  let previousVideoTime = -1;
  let nextVideoFrame = 0;
  let hasGifFrame = false;

  async function fallback() {
    video?.pause();
    video = undefined;
    for (const url of gifUrls) {
      try {
        const image = await loadGif(url);
        image.advance(0);
        hasGifFrame = true;
        gif = image;
        return;
      } catch {
        // The next blob server may have the original GIF.
      }
    }
    missing = true;
  }

  function source() {
    if (
      video &&
      video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA &&
      video.videoWidth
    )
      return {
        image: video,
        width: video.videoWidth,
        height: video.videoHeight,
      };
    if (gif && hasGifFrame)
      return {
        image: gif.canvas,
        width: gif.canvas.width,
        height: gif.canvas.height,
      };
    if (poster)
      return {
        image: poster,
        width: poster.naturalWidth,
        height: poster.naturalHeight,
      };
  }

  return {
    label: animated
      ? 'Attached GIF'
      : videoUrls.length
        ? 'Attached video'
        : 'Attached image',
    get missing() {
      return missing;
    },
    source,
    advance(now: number) {
      if (!requested) {
        requested = true;
        if (posterUrls.length)
          loadImage(
            posterUrls,
            (image) => {
              poster = image;
            },
            () => {
              if (!videoUrls.length && !gifUrls.length) missing = true;
            },
          );
        if (videoUrls.length) {
          const player = document.createElement('video');
          if (videoType && !player.canPlayType(videoType)) {
            void fallback();
          } else {
            video = player;
            player.crossOrigin = 'anonymous';
            player.muted = true;
            player.loop = true;
            player.playsInline = true;
            player.preload = 'auto';
            let attempt = 0;
            player.onerror = () => {
              const url = videoUrls[++attempt];
              if (url) {
                player.src = url;
                playing = false;
              } else {
                void fallback();
              }
            };
            player.src = videoUrls[0];
          }
        } else if (gifUrls.length) {
          void fallback();
        }
      }
      if (video && !playing) {
        playing = true;
        void video.play().catch(() => {});
      }
      const image = source()?.image;
      let changed = image !== previousSource || missing !== previousMissing;
      previousSource = image;
      previousMissing = missing;
      if (gif && image === gif.canvas && !changed) {
        try {
          changed = gif.advance(now);
        } catch {
          gif = undefined;
          missing = true;
          changed = true;
        }
      }
      if (
        video &&
        image === video &&
        now >= nextVideoFrame &&
        video.currentTime !== previousVideoTime
      ) {
        nextVideoFrame = now + 1000 / 30;
        previousVideoTime = video.currentTime;
        changed = true;
      }
      return changed;
    },
    pause() {
      video?.pause();
      playing = false;
    },
  };
}
