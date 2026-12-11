import { decompressFrame, parseGIF } from 'gifuct-js';

// Match Harbor's input limits for animated-image attachments.
const MAX_BYTES = 50_000_000;
const MAX_PIXELS = 4_000_000;
const MAX_FRAMES = 500;

export async function loadGif(url: string) {
  const response = await fetch(url);
  if (
    !response.ok ||
    Number(response.headers.get('content-length')) > MAX_BYTES
  )
    throw new Error('GIF unavailable.');
  const bytes = await response.arrayBuffer();
  if (bytes.byteLength > MAX_BYTES) throw new Error('GIF is too large.');
  const gif = parseGIF(bytes);
  const { width, height } = gif.lsd;
  const frames = gif.frames.filter((frame) => 'image' in frame);
  if (
    gif.header.signature !== 'GIF' ||
    !width ||
    !height ||
    width * height > MAX_PIXELS ||
    !frames.length ||
    frames.length > MAX_FRAMES
  )
    throw new Error('Unsupported GIF.');
  for (const {
    image: { descriptor },
  } of frames) {
    if (
      descriptor.left + descriptor.width > width ||
      descriptor.top + descriptor.height > height
    )
      throw new Error('Invalid GIF frame.');
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  const patch = document.createElement('canvas');
  const patchContext = patch.getContext('2d');
  if (!context || !patchContext) throw new Error('Could not render GIF.');
  let index = 0;
  let nextAt = 0;
  let dispose: (() => void) | undefined;
  let complete = false;

  return {
    canvas,
    advance(now: number) {
      if (complete || now < nextAt) return false;
      if (index === 0) context.clearRect(0, 0, width, height);
      else dispose?.();
      const frame = decompressFrame(frames[index], gif.gct, true);
      const { left, top, width: w, height: h } = frame.dims;
      dispose = undefined;
      if (frame.disposalType === 2)
        dispose = () => context.clearRect(left, top, w, h);
      if (frame.disposalType === 3) {
        const previous = context.getImageData(left, top, w, h);
        dispose = () => context.putImageData(previous, left, top);
      }
      if (patch.width !== w) patch.width = w;
      if (patch.height !== h) patch.height = h;
      patchContext.putImageData(
        new ImageData(new Uint8ClampedArray(frame.patch), w, h),
        0,
        0,
      );
      context.drawImage(patch, left, top);
      nextAt = now + Math.max(20, frame.delay || 100);
      index = (index + 1) % frames.length;
      complete = frames.length === 1;
      return true;
    },
  };
}
