import type { CanvasVideoCaptureKind, CanvasVideoSource, CanvasVideoSourceKind } from '@builderforce/creation-canvas-contract';
import { getStudioRuntime } from '@/lib/localFirst/studioRuntime';
import { attachBoardMedia } from '@/domains/canvas/infrastructure/localFirst/boardMedia';
import { boardMediaBytes, registerMediaBlob } from '@/domains/canvas/infrastructure/localFirst/boardMediaUrls';
import { onScreenBoardId } from '@/domains/canvas/infrastructure/localFirst/boardSession';
import { draftTouched } from '@/domains/canvas/infrastructure/localFirst/hostDrafts';
import { awaitBoardCreated, studioDestination } from '@/lib/pendingWork';

/**
 * A board's media ON THIS DEVICE: written ({@link storeCanvasMedia}) and read back ({@link readCanvasMediaBytes}).
 *
 * The imports are STATIC, and this is a module of its own, for one reason: they were loaded on the first
 * file, so a file added with no network found nothing to store it with and its bytes were lost. The board
 * already carries the store; `canvasMediaStore` stays light for the upload helpers used off the board.
 */

/** Why a device-media call refused: this browser cannot hold the Studio store. */
const STUDIO_STORAGE_UNAVAILABLE = 'studio_storage_unavailable';

function sourceKind(file: File): CanvasVideoSourceKind {
  if (file.type.startsWith('audio/')) return 'audio';
  if (file.type.startsWith('image/')) return 'image';
  return 'video';
}

function probe(url: string, kind: CanvasVideoSourceKind): Promise<{ durationSeconds: number; width?: number; height?: number }> {
  if (kind === 'image') return new Promise((resolve) => {
    const image = new Image();
    image.onload = () => resolve({ durationSeconds: 5, width: image.naturalWidth, height: image.naturalHeight });
    image.onerror = () => resolve({ durationSeconds: 5 });
    image.src = url;
  });
  return new Promise((resolve) => {
    const media = document.createElement(kind === 'audio' ? 'audio' : 'video');
    const done = () => resolve({
      durationSeconds: Number.isFinite(media.duration) && media.duration > 0 ? media.duration : 1,
      ...(media instanceof HTMLVideoElement && media.videoWidth ? { width: media.videoWidth, height: media.videoHeight } : {}),
    });
    media.onloadedmetadata = done;
    media.onerror = done;
    media.preload = 'metadata';
    media.src = url;
  });
}

/**
 * The only browser-side persistence adapter used by Canvas media authoring.
 *
 * The bytes go to the device's `BlobStore` and a `canvas-media` manifest to the store, for a guest and
 * a signed-in person alike (design §5): no data URL is ever written into a board again. The media
 * upload queue sends the bytes to the workspace's private storage once there is an account and a
 * network, and rewrites the object's URL then — so a refusal here is a refusal to store on THIS
 * device (a storage cap, no storage), which the caller reports, never an inline fallback.
 *
 * The returned `url` is what the page renders (an object URL over the stored bytes); the board commit
 * writes it as `media:<id>` (`boardMediaUrls`). The board is the one on screen, or `boardId`. `mediaId` is
 * for bytes that may be stored again (a file import that resumes): the media it names is reused.
 */
export async function storeCanvasMedia(file: File, captureKind: CanvasVideoCaptureKind, boardId?: string, mediaId?: string): Promise<CanvasVideoSource> {
  const target = boardId ?? onScreenBoardId();
  if (!target) throw new Error('canvas_media_no_board');
  const runtime = await getStudioRuntime();
  if (!runtime) throw new Error(STUDIO_STORAGE_UNAVAILABLE);
  const kind = sourceKind(file);
  // The file can come before the board's first save: a new board is written first, and one not stored yet is made with the file.
  await awaitBoardCreated(target);
  const attached = await attachBoardMedia(runtime.ctx, runtime.blobs, { boardId: target, file, name: file.name, newBoard: studioDestination(), ...(mediaId ? { mediaId } : {}) });
  draftTouched(target);
  const url = registerMediaBlob(attached.mediaId, file);
  const metadata = await probe(url, kind);
  runtime.driver.trigger();
  return {
    id: attached.mediaId,
    kind,
    captureKind,
    url,
    fileName: file.name,
    mimeType: file.type,
    durationSeconds: metadata.durationSeconds,
    ...(metadata.width ? { width: metadata.width, height: metadata.height } : {}),
  };
}

/**
 * The bytes on THIS device behind a canvas media URL (`media:<id>`, or the object URL the open board
 * holds for it) — the `AttachmentBytesReader` adapter over the Studio runtime's blob store. `undefined`
 * when the URL names no device media or its blob is gone; throws when this browser holds no store.
 */
export async function readCanvasMediaBytes(url: string): Promise<Blob | undefined> {
  const runtime = await getStudioRuntime();
  if (!runtime) throw new Error(STUDIO_STORAGE_UNAVAILABLE);
  return boardMediaBytes(runtime.blobs, url);
}
