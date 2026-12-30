/**
 * MEDIA URLS AT THE RENDER BOUNDARY — `media:<id>` in the store, an object URL on screen.
 *
 * A board's records never carry bytes or a data URL: an image is `media:<id>` and its bytes are in the
 * `BlobStore` (design §5). The canvas's renderers take a URL the page can load, so the open board
 * holds the OBJECT URL of those bytes, and this module is the only place that translates:
 *
 *   hydrate    `media:<id>` → `blob:…`    when a board is put on screen (open, reconcile, adopt)
 *   dehydrate  `blob:…`     → `media:<id>` when a board is committed (the session does it)
 *
 * The object URL of a blob is made once per page and kept (it is revoked with the page): two renders of
 * one image must not leak two URLs, and a URL the user already holds in an object must keep resolving.
 */

import type { CanvasBoard } from '../../domain/canvasBoard';
import type { BlobStore } from './blobStore';
import { privateUploadUrl } from '@/lib/canvasMediaStore';
import { MEDIA_URL_PREFIX, mediaIdsIn, mediaUrl, replaceMediaRefs, type MediaPayload } from './boardRecords';

const urlByMedia = new Map<string, string>();
const mediaByUrl = new Map<string, string>();

/** Remember the object URL of `blob` as media `mediaId`'s, and return it. */
export function registerMediaBlob(mediaId: string, blob: Blob): string {
  const known = urlByMedia.get(mediaId);
  if (known) return known;
  const url = URL.createObjectURL(blob);
  urlByMedia.set(mediaId, url);
  mediaByUrl.set(url, mediaId);
  return url;
}

function mapStrings<T>(value: T, map: (text: string) => string): T {
  const walk = (node: unknown): unknown => {
    if (typeof node === 'string') return map(node);
    if (Array.isArray(node)) return node.map(walk);
    if (node && typeof node === 'object') return Object.fromEntries(Object.entries(node as Record<string, unknown>).map(([key, child]) => [key, walk(child)]));
    return node;
  };
  return walk(value) as T;
}

/** The board with every `media:<id>` replaced by its object URL; a missing blob's reference is left as it is. */
export async function hydrateBoardMedia(
  blobs: BlobStore,
  board: CanvasBoard,
  media: ReadonlyArray<{ id: string; deletedAt?: string; payload: Pick<MediaPayload, 'status' | 'storageKey'> }> = [],
): Promise<CanvasBoard> {
  const uploaded = media.flatMap(({ id, deletedAt, payload }) =>
    !deletedAt && payload.status === 'uploaded' && payload.storageKey ? [{ id, url: privateUploadUrl(payload.storageKey) }] : []);
  const ids = new Set([...mediaIdsIn(board), ...uploaded.map(({ id }) => id)]);
  if (!ids.size) return board;
  const available = new Set<string>();
  for (const id of ids) {
    if (urlByMedia.has(id)) { available.add(id); continue; }
    const blob = await blobs.get(id);
    if (!blob) continue;
    registerMediaBlob(id, blob);
    available.add(id);
  }
  const cached = uploaded.filter(({ id }) => available.has(id)).map(({ id, url }) => ({
    id,
    link: new RegExp(`${url.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?=$|[?#)\\s'"<>])`, 'g'),
  }));
  return mapStrings(board, (text) => {
    if (text.includes('/api/brain/uploads/')) {
      for (const { id, link } of cached) text = text.replace(link, mediaUrl(id));
    }
    if (!text.startsWith(MEDIA_URL_PREFIX)) return text;
    return urlByMedia.get(text.slice(MEDIA_URL_PREFIX.length)) ?? text;
  });
}

/**
 * The URL a markdown renderer loads for a link or image: `media:<id>[?docx-rel=…]` becomes the object URL
 * of its bytes WITHOUT the query (an object URL with a query names no blob), or `undefined` when they are
 * not on this page (the reference stays in the text; `BoardMediaIssues` reports the missing blob). Any
 * other URL is returned unchanged.
 *
 * A text body keeps `media:<id>` both in the store and on screen (hydrate maps whole-string URLs only),
 * so the renderer resolves it here — and the commit has nothing to put back.
 */
export function resolveMarkdownMediaUrl(url: string): string | undefined {
  if (!url.startsWith(MEDIA_URL_PREFIX)) return url;
  // The reference (query included) is replaced whole; one this page holds no bytes for is left as it is.
  const resolved = replaceMediaRefs(url, (mediaId) => urlByMedia.get(mediaId));
  return resolved.startsWith(MEDIA_URL_PREFIX) ? undefined : resolved;
}

/** The media id a `media:<id>` reference, or the object URL this page minted for one, names. */
function mediaIdOf(url: string): string | undefined {
  return url.startsWith(MEDIA_URL_PREFIX) ? url.slice(MEDIA_URL_PREFIX.length) : mediaByUrl.get(url);
}

/**
 * The bytes on this device behind a media URL — `media:<id>` as stored, or its object URL as the open
 * board holds it; `undefined` for any other URL or a blob that is no longer here.
 */
export async function boardMediaBytes(blobs: BlobStore, url: string): Promise<Blob | undefined> {
  const mediaId = mediaIdOf(url);
  return mediaId ? blobs.get(mediaId) : undefined;
}

/** The `media:<id>` an object URL this page minted for media stands for; `undefined` for any other URL. */
export function mediaReferenceOf(url: string): string | undefined {
  const id = mediaByUrl.get(url);
  return id ? mediaUrl(id) : undefined;
}

/** The board with every object URL this page minted for media put back as `media:<id>`. */
export function dehydrateBoardMedia(board: CanvasBoard): CanvasBoard {
  if (mediaByUrl.size === 0) return board;
  return mapStrings(board, (text) => (text.startsWith('blob:') ? mediaReferenceOf(text) : undefined) ?? text);
}
