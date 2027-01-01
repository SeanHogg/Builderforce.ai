/**
 * MEDIA OF ANOTHER BOARD — a board names only media it holds itself.
 *
 * Content reaches a board with another board's `media:<id>` in it: a figure pasted from a document there,
 * or a board merged into this one. Before the content is written, each such media gets a place this board
 * may name, and the content is rewritten to it:
 *
 *   - uploaded, and of the same workspace: the uploaded URL, which any member of the workspace may read
 *     whichever board it was added to. No bytes are copied.
 *   - otherwise: a copy of the bytes with a manifest of this board. The copy's id is derived from the board
 *     and the source media, so a save that is repeated finds the first copy, with or without the source.
 *
 * Bytes are copied from a board of the same workspace, or from one that belongs to no account yet (the same
 * ones a person may bind), or of another workspace the signed-in person has worked in on this device. Media of any
 * other workspace is not copied. A reference with no copy is left as it is
 * and reported, once for each open session; the rest of the content is written. The next save tries the copy
 * again, and one that keeps failing waits longer each time (`uploadBackoffMs`). Cards and connections are looked at
 * whole at each changed save; which stored messages are, and that a sent one is not, is `boardTranscript.ts`'s to say.
 */

import { destinationKey, stableEntityId, type EntityDestination, type LocalFirstTransaction, type LocalRecord } from '@builderforce/local-first';
import { getStoredUser } from '@/lib/auth';
import { privateUploadUrl } from '@/lib/canvasMediaStore';
import { accountHasWorkspaces } from '@/lib/localFirst/workspaceAccounts';
import { reportLocalFirstFailure, type LocalFirstFailureSink } from '@/lib/localFirst/reportLocalFirstFailure';
import type { BoardWriteContext } from './boardCommit';
import { attachBoardMedia } from './boardMedia';
import { CANVAS_BOARD, CANVAS_MEDIA, mediaIdsIn, mediaUrl, rewriteMediaRefs, type BoardPayload, type MediaPayload, type MediaRewrite } from './boardRecords';
import { uploadBackoffMs } from './mediaUploadQueue';

export interface AdoptOptions {
  /** Boards about to be deleted: media of theirs that cannot be copied REJECTS, before anything is written. */
  mustCopyFrom?: ReadonlySet<string>;
}

/** The id of board `boardId`'s own copy of media `sourceId`. */
export const adoptedMediaId = (boardId: string, sourceId: string): string => stableEntityId(`canvas-media-copy:${boardId}:${sourceId}`);

/** Whether the signed-in person has worked in both boards' workspaces on this device. */
const samePersonHolds = (from: EntityDestination, to: EntityDestination): boolean => {
  const user = getStoredUser();
  return !!user && from.kind === 'bound' && to.kind === 'bound' && !!from.tenantId && !!to.tenantId
    && accountHasWorkspaces(String(user.id), [from.tenantId, to.tenantId]);
};

interface MediaPlace { url: string; storageKey?: string }

interface ForeignMedia {
  id: string;
  /** Its manifest, when this device has one. A deleted board's still says where its upload is. */
  source?: LocalRecord<MediaPayload>;
  /** This board's own copy, made by an earlier save. */
  copy?: LocalRecord<MediaPayload>;
}

const placeOf = ({ id, payload }: LocalRecord<MediaPayload>): MediaPlace =>
  (payload.status === 'uploaded' && payload.storageKey ? { url: privateUploadUrl(payload.storageKey), storageKey: payload.storageKey } : { url: mediaUrl(id) });

async function foreignMediaIn(tx: LocalFirstTransaction, boardId: string, ids: readonly string[]): Promise<ForeignMedia[]> {
  const foreign: ForeignMedia[] = [];
  for (const id of ids) {
    const source = await tx.get<MediaPayload>(CANVAS_MEDIA, id);
    if (source?.payload.boardId === boardId) continue;
    const copy = await tx.get<MediaPayload>(CANVAS_MEDIA, adoptedMediaId(boardId, id));
    foreign.push({ id, ...(source ? { source } : {}), ...(copy && !copy.deletedAt ? { copy } : {}) });
  }
  return foreign;
}

/**
 * The adopter of one open board: given the content about to be written, the rewrite to apply to it, or
 * `undefined` when there is nothing to rewrite. It writes bytes and manifests, so it runs BEFORE the
 * content's own transaction, never inside it.
 */
export function boardMediaAdopter(ctx: BoardWriteContext, boardId: string, report: LocalFirstFailureSink = reportLocalFirstFailure) {
  const reported = new Set<string>();
  /** Media known to be this board's own. A manifest never changes its board, so it is looked up once. */
  const owned = new Set<string>();
  /** Copies that failed: how often, and when the next save may try again. */
  const failed = new Map<string, { times: number; retryAt: number }>();
  const now = (): number => (ctx.now?.() ?? new Date()).getTime();

  const copyBytes = async (id: string, name: string): Promise<MediaPlace> => {
    const file = await ctx.blobs?.get(id);
    if (!ctx.blobs || !file) throw new Error(`media_bytes_missing: ${id}`);
    const { url } = await attachBoardMedia(ctx, ctx.blobs, { boardId, mediaId: adoptedMediaId(boardId, id), file, name }, report);
    ctx.onMediaCopied?.();
    return { url };
  };

  /** Where this board may name the media; `undefined` while a failed copy waits, which `mustCopy` does not. */
  const adopt = async ({ id, source, copy }: ForeignMedia, home: LocalRecord<BoardPayload>, mustCopy: boolean): Promise<MediaPlace | undefined> => {
    if (copy) return placeOf(copy);
    if (!source) throw new Error(`media_manifest_missing: ${id}`);
    const sameWorkspace = destinationKey(source.destination) === destinationKey(home.destination);
    if (!sameWorkspace && source.destination.kind === 'bound' && !samePersonHolds(source.destination, home.destination)) throw new Error(`media_of_another_workspace: ${id}`);
    if (sameWorkspace && source.payload.status === 'uploaded' && source.payload.storageKey) return placeOf(source);
    const before = failed.get(id);
    if (before && !mustCopy && now() < before.retryAt) return undefined;
    try {
      return await copyBytes(id, source.payload.name);
    } catch (error) {
      const times = (before?.times ?? 0) + 1;
      failed.set(id, { times, retryAt: times === 1 ? 0 : now() + uploadBackoffMs(times - 1) });
      throw error;
    }
  };

  return async (content: unknown, options: AdoptOptions = {}): Promise<MediaRewrite | undefined> => {
    const ids = mediaIdsIn(content).filter((id) => !owned.has(id));
    if (ids.length === 0) return undefined;
    const { home, foreign } = await ctx.store.read(async (tx) => ({
      home: await tx.get<BoardPayload>(CANVAS_BOARD, boardId),
      foreign: await foreignMediaIn(tx, boardId, ids),
    }));
    // No board to give a copy to: the write that follows refuses, and says so.
    if (!home || home.deletedAt) return undefined;
    const elsewhere = new Set(foreign.map(({ id }) => id));
    for (const id of ids) if (!elsewhere.has(id)) owned.add(id);
    const places: Array<[string, MediaPlace]> = [];
    for (const media of foreign) {
      const mustCopy = media.source !== undefined && options.mustCopyFrom?.has(media.source.payload.boardId) === true;
      try {
        const place = await adopt(media, home, mustCopy);
        if (place) places.push([media.id, place]);
      } catch (error) {
        if (mustCopy) throw error;
        if (reported.has(media.id)) continue;
        reported.add(media.id);
        report('boardMediaAdopt', error);
      }
    }
    if (places.length === 0) return undefined;
    const rewrite: MediaRewrite = (value) => places.reduce((moved, [id, place]) => rewriteMediaRefs(moved, id, place), value);
    return rewrite;
  };
}
