/**
 * THE TRANSCRIPT OF ONE OPEN BOARD — each message is appended once, and names only media its board holds.
 *
 * A new message is given the board's own media before it is written (`boardMediaAdopt.ts`). One that is already
 * stored and still names another board's is given it too, at the first save and at each later one until it is
 * done, as long as it was not sent: the server never changes a message, so neither does this device after that.
 *
 * Only messages that name media are looked up. A transcript with none costs nothing here.
 */

import { isMergedMessageId } from '@builderforce/creation-canvas-contract';
import type { LocalFirstStore } from '@builderforce/local-first';
import type { LocalCreationSnapshot } from '../../domain/boardSnapshot';
import { appendTimelineMessage, type BoardWriteContext } from './boardCommit';
import type { AdoptOptions, boardMediaAdopter } from './boardMediaAdopt';
import { CANVAS_MEDIA, CANVAS_TIMELINE, mediaIdsIn, timelineRecordId, type MediaPayload, type TimelinePayload } from './boardRecords';
import { isSent } from './heldBackRows';

export type StoredTimeline = NonNullable<LocalCreationSnapshot['timeline']>;

/** A stored message, and the media it names that this board does not hold (`boardId`: whose it is, when known). */
interface StoredMessage {
  payload: TimelinePayload;
  sent: boolean;
  others: Array<{ id: string; boardId?: string }>;
}

function storedMessages(store: LocalFirstStore, boardId: string, messageIds: ReadonlySet<string>): Promise<StoredMessage[]> {
  return store.read(async (tx) => {
    const found: StoredMessage[] = [];
    for (const messageId of messageIds) {
      const row = await tx.get<TimelinePayload>(CANVAS_TIMELINE, timelineRecordId(boardId, messageId));
      if (!row || row.deletedAt) continue;
      const others: StoredMessage['others'] = [];
      for (const id of mediaIdsIn(row.payload)) {
        const owner = (await tx.get<MediaPayload>(CANVAS_MEDIA, id))?.payload.boardId;
        if (owner !== boardId) others.push({ id, ...(owner ? { boardId: owner } : {}) });
      }
      found.push({ payload: row.payload, sent: await isSent(tx, row), others });
    }
    return found;
  });
}

export interface BoardTranscript {
  /**
   * Give what is about to be written its media, and return the write. Rejects, with no message written or changed,
   * when a board about to be deleted (`mustCopyFrom`) holds media that a message cannot be given a copy of.
   */
  prepare(messages: StoredTimeline, options?: AdoptOptions): Promise<() => Promise<void>>;
  /** Messages the store holds: they are never appended again. */
  follow(stored: readonly TimelinePayload[]): void;
}

export function openBoardTranscript(ctx: BoardWriteContext, boardId: string, adoptMedia: ReturnType<typeof boardMediaAdopter>): BoardTranscript {
  const written = new Set<string>();
  /** The stored messages that name media. */
  const naming = new Set<string>();
  /** Those of them that may still have to be given this board's own. */
  const unsettled = new Set<string>();

  const note = (message: { clientMessageId: string }): void => {
    const { clientMessageId } = message;
    if (written.has(clientMessageId)) return;
    written.add(clientMessageId);
    if (mediaIdsIn(message).length === 0) return;
    naming.add(clientMessageId);
    unsettled.add(clientMessageId);
  };

  return {
    async prepare(messages, options = {}) {
      // What a merge copied in is the workspace's to write: it comes with the board's read-in, and goes with it when the merge is undone.
      const fresh = messages.filter(({ clientMessageId }) => !written.has(clientMessageId) && !isMergedMessageId(clientMessageId));
      const { mustCopyFrom } = options;
      // Before a board is deleted, also the messages another tab may have stored here unseen by this session.
      const looked = new Set(mustCopyFrom
        ? [...naming, ...fresh.filter((message) => mediaIdsIn(message).length > 0).map((message) => message.clientMessageId)]
        : unsettled);
      const stored = looked.size > 0 ? await storedMessages(ctx.store, boardId, looked) : [];
      for (const { payload, sent, others } of stored) {
        if (sent && others.some((media) => media.boardId !== undefined && mustCopyFrom?.has(media.boardId))) {
          throw new Error(`media_in_sent_message: ${payload.clientMessageId}`);
        }
      }
      const unsent = stored.filter(({ sent, others }) => !sent && others.length > 0);
      const content = [...fresh, ...unsent.map(({ payload }) => payload)];
      const ownMedia = content.length > 0 ? await adoptMedia(content, options) : undefined;

      return async () => {
        for (const message of ownMedia ? ownMedia(fresh) : fresh) {
          if (written.has(message.clientMessageId)) continue;
          await appendTimelineMessage(ctx, boardId, {
            clientMessageId: message.clientMessageId,
            role: message.role,
            body: message.body,
            ...(message.metadata ? { metadata: message.metadata } : {}),
            createdAt: message.createdAt,
          });
          note(message);
        }
        const waiting = new Set<string>();
        for (const { payload, others } of unsent) {
          if (ownMedia) await appendTimelineMessage(ctx, boardId, payload, ownMedia);
          const named = mediaIdsIn(ownMedia ? ownMedia(payload) : payload);
          if (others.some(({ id }) => named.includes(id))) waiting.add(payload.clientMessageId);
        }
        for (const id of looked) if (!waiting.has(id)) unsettled.delete(id);
      };
    },
    follow(stored) {
      for (const message of stored) note(message);
    },
  };
}
