/**
 * One object of a board, written from outside the board's own canvas. Only that object's content is sent: a whole-graph save
 * would also write back every other object as this webview last read it.
 */
import { ApiRequestError } from '@/lib/apiClient';
import { creationSessionsApi } from '@/lib/builderforceApi';
import { readLocalCreationSession, writeLocalCreationSession } from '@/lib/pendingWork';
import { requireToken } from '../bridge/workspaceToken';
import type { ObjectPatch } from './worldBoardEdits';

/** The board an object is saved to. */
export interface BoardTarget {
  sessionId: string;
  /** Kept on this device, with no account behind it. */
  local: boolean;
  /** Whether the person may change it. */
  editable: boolean;
  /** The server's revision of its graph when it was read. */
  revision: number;
}

/** A writer for one board's objects. It follows the revision its own saves produce. */
export function boardObjectWriter(target: BoardTarget): (objectId: string, patch: ObjectPatch) => Promise<void> {
  const { sessionId } = target;
  if (target.local) return (objectId, patch) => saveLocal(sessionId, objectId, patch);
  let { revision } = target;
  return async (objectId, content) => {
    await requireToken();
    // One key for the one change, so a repeat of a request that did arrive is answered with its first result.
    const key = crypto.randomUUID();
    const send = async () => {
      ({ revision } = await creationSessionsApi.applyCommands(sessionId, revision, key, [{ type: 'object.update', objectId, content }]));
    };
    try {
      await send();
    } catch (error) {
      if (!(error instanceof ApiRequestError && error.status === 409)) throw error;
      // Somebody else changed the board since: this change is only this object's fields, so it goes onto the board as it is now.
      revision = (await creationSessionsApi.get(sessionId)).session.canvasRevision;
      await send();
    }
  };
}

async function saveLocal(sessionId: string, objectId: string, patch: ObjectPatch): Promise<void> {
  const board = await readLocalCreationSession(sessionId);
  if (!board?.nodes.some(({ id }) => id === objectId)) throw new Error('The object is no longer on its board.');
  await writeLocalCreationSession(sessionId, {
    nodes: board.nodes.map((node) => (node.id === objectId ? { ...node, data: { ...node.data, ...patch } } : node)),
    edges: board.edges,
    ...(board.timeline ? { timeline: board.timeline } : {}),
  });
}
