/**
 * ADDING MEDIA TO A BOARD — the bytes to the `BlobStore`, a `canvas-media` manifest to the store,
 * and a `media:<id>` URL back for the object to carry.
 *
 * No data URL is ever written into a board again (design §5): an image, a clip or a recorded take is
 * a blob on this device and a small manifest record, whether or not anybody is signed in. The
 * manifest starts `local`; the upload queue (`mediaUploadQueue.ts`) moves it to `uploaded` when there
 * is an account to upload for. Until then the manifest is not journaled, and neither is any object
 * that refers to it (`boardJournal.ts`).
 *
 * The blob and the manifest live in two databases and cannot share a transaction, so the order is
 * the safe one: blob first, then manifest, and a failed manifest removes the blob it just wrote
 * (unless a manifest of an earlier attach names it).
 */

import { ASSET_MAX_MODEL_BYTES, modelMimeType } from '@builderforce/asset-limits';
import { destinationKey, type EntityDestination, type LocalFirstTransaction, type LocalRecord } from '@builderforce/local-first';
import { writeRecord } from './boardJournal';
import { BoardCommitError, writeNewBoard, type BoardWriteContext } from './boardCommit';
import { withWriter } from './boardWriter';
import type { BlobStore } from './blobStore';
import { CANVAS_BOARD, CANVAS_MEDIA, MEDIA_URL_PREFIX, mediaUrl, type BoardPayload, type MediaPayload } from './boardRecords';
import { reportLocalFirstFailure, type LocalFirstFailureSink } from '@/lib/localFirst/reportLocalFirstFailure';

export interface AttachMediaInput {
  boardId: string;
  file: Blob;
  name: string;
  /** The object the media is for, when it already exists. */
  objectId?: string;
  /** Names the media instead of a new id. Media the board already holds under it is reused as it is, uploaded or not. */
  mediaId?: string;
  /**
   * Where a board this device does not hold yet belongs: it is made in the transaction of the manifest, so a file that could not be
   * added leaves no board behind. Absent, such a board is an error.
   */
  newBoard?: EntityDestination;
}

export interface AttachedMedia {
  mediaId: string;
  /** What the object carries: `media:<id>`, resolved to an object URL at render. */
  url: string;
}

/** The last attach of NAMED media: one picture used twice in a document is asked for by two calls at once, and each runs after the one before. */
let lastNamed: Promise<unknown> = Promise.resolve();

/** Add media to a board. Refuses (`BlobQuotaError`) over a storage cap. */
export function attachBoardMedia(
  ctx: BoardWriteContext,
  blobs: BlobStore,
  input: AttachMediaInput,
  report: LocalFirstFailureSink = reportLocalFirstFailure,
): Promise<AttachedMedia> {
  const { mediaId } = input;
  if (!mediaId) return attachOnce(ctx, blobs, input, crypto.randomUUID(), report);
  // One after the other, so the cleanup of a failed call never removes the bytes a second one is about to name.
  const attach = (): Promise<AttachedMedia> => attachOnce(ctx, blobs, input, mediaId, report);
  const attached = lastNamed.then(attach, attach);
  lastNamed = attached;
  return attached;
}

async function attachOnce(ctx: BoardWriteContext, blobs: BlobStore, input: AttachMediaInput, mediaId: string, report: LocalFirstFailureSink): Promise<AttachedMedia> {
  const manifest = (): Promise<LocalRecord<MediaPayload> | undefined> => ctx.store.read((tx) => tx.get<MediaPayload>(CANVAS_MEDIA, mediaId));
  const heldBy = (media: LocalRecord<MediaPayload> | undefined): boolean => media !== undefined && !media.deletedAt && media.payload.boardId === input.boardId;
  /** Where the board belongs, and whether it is still to be made. One that was deleted here stays deleted. */
  const ownerOf = async (tx: Pick<LocalFirstTransaction, 'get'>): Promise<{ destination: EntityDestination; toMake: boolean }> => {
    const header = await tx.get<BoardPayload>(CANVAS_BOARD, input.boardId);
    const destination = header ? header.destination : input.newBoard;
    if (!destination || header?.deletedAt) throw new BoardCommitError('board_not_found', `No local board: ${input.boardId}`);
    return { destination, toMake: !header };
  };
  // The board's workspace is the quota partition: one workspace's media never uses another's room.
  const owner = await ctx.store.read(ownerOf);
  // Held already, manifest and bytes: nothing to write. Bytes that were evicted after their upload are put back for the new reference.
  if (input.mediaId && heldBy(await manifest()) && (await blobs.ids(mediaId)).includes(mediaId)) return { mediaId, url: mediaUrl(mediaId) };
  const stored = await blobs.put(mediaId, input.file, {
    partition: destinationKey(owner.destination),
    // A 3D model keeps the workspace asset store's own ceiling for one; the browser often knows it only by its name.
    ...(modelMimeType(input.file.type, input.name) ? { fileBytes: ASSET_MAX_MODEL_BYTES } : {}),
  });
  try {
    await ctx.store.transact(async (tx) => {
      const { destination, toMake } = await ownerOf(tx);
      if (toMake) await writeNewBoard(tx, withWriter(ctx), { boardId: input.boardId, destination, header: {} });
      // Read again here: another tab may have stored it meanwhile. The first manifest stands.
      const existing = await tx.get<MediaPayload>(CANVAS_MEDIA, mediaId);
      if (heldBy(existing)) return;
      const payload: MediaPayload = {
        boardId: input.boardId,
        ...(input.objectId ? { objectId: input.objectId } : {}),
        mimeType: stored.mimeType,
        bytes: stored.bytes,
        sha256: stored.sha256,
        name: input.name,
        status: 'local',
        attempts: 0,
      };
      await writeRecord(tx, ctx, existing, { entityType: CANVAS_MEDIA, id: mediaId, payload, destination, boardId: input.boardId, journal: false });
    });
  } catch (error) {
    // The manifest did not commit: unless an earlier one names the blob, nobody can reference it. Remove it.
    try {
      const named = await manifest();
      if (!named || named.deletedAt) await blobs.delete(mediaId);
    } catch (cleanup) {
      report('boardMedia.orphanBlob', cleanup);
    }
    throw error;
  }
  return { mediaId, url: mediaUrl(mediaId) };
}

/**
 * A URL the page can render: a `media:<id>` becomes an object URL over the stored bytes (the caller
 * revokes it); any other URL (an uploaded file, someone else's https) is returned as it is.
 */
export async function resolveMediaUrl(blobs: BlobStore, url: string): Promise<string | undefined> {
  if (!url.startsWith(MEDIA_URL_PREFIX)) return url;
  const blob = await blobs.get(url.slice(MEDIA_URL_PREFIX.length));
  return blob ? URL.createObjectURL(blob) : undefined;
}
