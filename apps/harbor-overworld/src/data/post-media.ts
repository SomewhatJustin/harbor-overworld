import { MessageType, RepeatType, ScalarType } from '@protobuf-ts/runtime';
import { Post } from '../../../../packages/js-core/src/proto/polycentric/v2/content';
import {
  Blob,
  Image,
  ImageSet,
} from '../../../../packages/js-core/src/proto/polycentric/v2/media';

type Video = {
  blob?: Blob;
  thumbnails?: ImageSet;
  durationMs: number;
  width: number;
  height: number;
};
type AnimatedImage = { image?: Image; transcoded?: Video };
type Media = {
  media:
    | { oneofKind: 'imageSet'; imageSet: ImageSet }
    | { oneofKind: 'videoSet'; videoSet: { videos: Video[] } }
    | {
        oneofKind: 'animatedImageSet';
        animatedImageSet: { images: AnimatedImage[] };
      }
    | { oneofKind: undefined };
};

// Harbor's GIF rollout added Post.media while older SDKs still read Post.images.
// Only the new media messages need a compatibility codec here.
const Video = new MessageType<Video>('polycentric.v2.Video', [
  { no: 1, name: 'blob', kind: 'message', T: () => Blob },
  { no: 2, name: 'thumbnails', kind: 'message', T: () => ImageSet },
  { no: 3, name: 'duration_ms', kind: 'scalar', T: ScalarType.INT32 },
  { no: 4, name: 'width', kind: 'scalar', T: ScalarType.INT32 },
  { no: 5, name: 'height', kind: 'scalar', T: ScalarType.INT32 },
]);
const VideoSet = new MessageType<{ videos: Video[] }>(
  'polycentric.v2.VideoSet',
  [
    {
      no: 1,
      name: 'videos',
      kind: 'message',
      repeat: RepeatType.UNPACKED,
      T: () => Video,
    },
  ],
);
const AnimatedImage = new MessageType<AnimatedImage>(
  'polycentric.v2.AnimatedImage',
  [
    { no: 1, name: 'image', kind: 'message', T: () => Image },
    { no: 2, name: 'transcoded', kind: 'message', T: () => Video },
  ],
);
const AnimatedImageSet = new MessageType<{ images: AnimatedImage[] }>(
  'polycentric.v2.AnimatedImageSet',
  [
    {
      no: 1,
      name: 'images',
      kind: 'message',
      repeat: RepeatType.UNPACKED,
      T: () => AnimatedImage,
    },
  ],
);
const Media = new MessageType<Media>('polycentric.v2.Media', [
  {
    no: 1,
    name: 'image_set',
    kind: 'message',
    oneof: 'media',
    T: () => ImageSet,
  },
  {
    no: 2,
    name: 'video_set',
    kind: 'message',
    oneof: 'media',
    T: () => VideoSet,
  },
  {
    no: 3,
    name: 'animated_image_set',
    kind: 'message',
    oneof: 'media',
    T: () => AnimatedImageSet,
  },
]);

const MediaPost = new MessageType<Post & { media: Media[] }>(Post.typeName, [
  ...Post.fields,
  {
    no: 8,
    name: 'media',
    kind: 'message',
    repeat: RepeatType.UNPACKED,
    T: () => Media,
  },
]);
export const PostContent = new MessageType<{
  post?: Post & { media: Media[] };
}>('polycentric.v2.Content', [
  { no: 2, name: 'post', kind: 'message', T: () => MediaPost },
]);

export type PostAttachment = {
  images: ImageSet;
  video?: Video;
  animated?: boolean;
};

export function postAttachments(content: Uint8Array): PostAttachment[] {
  const { post } = PostContent.fromBinary(content, { readUnknownField: false });
  if (!post) return [];
  if (!post.media.length) return post.images.map((images) => ({ images }));
  const attachments: PostAttachment[] = [];
  for (const { media } of post.media) {
    if (media.oneofKind === 'imageSet')
      attachments.push({ images: media.imageSet });
    if (media.oneofKind === 'animatedImageSet') {
      const variants = media.animatedImageSet.images;
      attachments.push({
        images: {
          images: variants.flatMap(({ image }) => (image ? [image] : [])),
        },
        video: variants.find(({ transcoded }) => transcoded?.blob)?.transcoded,
        animated: true,
      });
    }
    if (media.oneofKind === 'videoSet') {
      const video = media.videoSet.videos[0];
      if (video)
        attachments.push({ images: video.thumbnails ?? { images: [] }, video });
    }
  }
  return attachments;
}
