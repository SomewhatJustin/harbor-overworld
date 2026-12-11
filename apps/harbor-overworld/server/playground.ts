import {
  Content,
  Post,
} from '../../../packages/js-core/src/proto/polycentric/v2/content.ts';
import {
  Event,
  EventBundle,
} from '../../../packages/js-core/src/proto/polycentric/v2/events.ts';
import { GetFeedResponse } from '../../../packages/js-core/src/proto/polycentric/v2/feeds.ts';
import { SortPostsBy } from '../../../packages/js-core/src/proto/polycentric/v2/search.ts';
import { PostContent } from '../src/data/post-media.ts';
import { OVERWORLD_APPLICATION } from '../src/world/presence-protocol.ts';
import type { PlotFeed } from './plots.ts';

const nextPage = 'noticeboard-post';
const media = [
  { file: 'lighthouse.gif', mimeType: 'image/gif' },
  { file: 'lighthouse.mp4', mimeType: 'video/mp4' },
].map(({ file, mimeType }) => {
  const bytes = readFileSync(new URL(`./fixtures/${file}`, import.meta.url));
  const value = createHash('sha256').update(bytes).digest();
  return {
    bytes,
    path: `/__playground/blob/1_${value.toString('hex')}`,
    blob: { digest: { type: 1, value }, mimeType, size: BigInt(bytes.length) },
  };
});

export function servePlaygroundMedia(
  request: IncomingMessage,
  response: ServerResponse,
  next: () => void,
) {
  const asset = media.find(({ path }) => path === request.url);
  if (!asset) return next();
  response.writeHead(200, { 'Content-Type': asset.blob.mimeType });
  response.end(asset.bytes);
}

export const playgroundFeed: PlotFeed = async (cursor, sortBy) => {
  if (sortBy === SortPostsBy.TOP) {
    const size = { width: 144, height: 88 };
    const contentBytes = PostContent.toBinary(
      PostContent.create({
        post: {
          text: 'The southern beacon is lit for tonight’s crossing.',
          media: [
            {
              media: {
                oneofKind: 'animatedImageSet',
                animatedImageSet: {
                  images: [
                    {
                      image: { ...size, blob: media[0].blob },
                      transcoded: {
                        ...size,
                        durationMs: 1440,
                        blob: media[1].blob,
                      },
                    },
                  ],
                },
              },
            },
          ],
        },
      }),
    );
    return GetFeedResponse.create({
      eventBundles: [
        EventBundle.create({
          signedEvent: {
            eventBytes: Event.toBinary(
              Event.create({
                key: {
                  identity: 'ab'.repeat(32),
                  collection: 2,
                  sequence: 3n,
                  signedBy: { keyType: 1, key: new Uint8Array(32).fill(1) },
                },
                createdAt: BigInt(Date.now()),
              }),
            ),
          },
          serializedContent: { contentBytes },
          meta: { reactionCount: 42 },
        }),
      ],
    });
  }
  const worldPost = cursor !== nextPage;
  return GetFeedResponse.create({
    pageInfo: worldPost
      ? { endCursor: nextPage, hasNextPage: true }
      : undefined,
    eventBundles: [
      EventBundle.create({
        signedEvent: {
          eventBytes: Event.toBinary(
            Event.create({
              key: {
                identity: 'ab'.repeat(32),
                collection: 2,
                sequence: worldPost ? 1n : 2n,
                signedBy: { keyType: 1, key: new Uint8Array(32).fill(1) },
              },
              createdAt: BigInt(Date.now()),
              application: worldPost
                ? { id: OVERWORLD_APPLICATION }
                : undefined,
            }),
          ),
        },
        serializedContent: {
          contentBytes: Content.toBinary(
            Content.create({
              contentBody: {
                oneofKind: 'post',
                post: Post.create({
                  text: worldPost
                    ? 'An Overworld post on the first page.'
                    : 'A sample Harbor post from the second page.',
                }),
              },
            }),
          ),
        },
      }),
    ],
  });
};
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
