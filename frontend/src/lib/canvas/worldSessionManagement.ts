/**
 * WHAT IS DONE TO A WHOLE SESSION FROM THE WORLD (`SessionManagement`), for the web and for the editor, whose World is this same page:
 * a session of the workspace through the API, a draft in this device's store. Neither knows the other, so each act asks `ground` which
 * it is. A draft has no workspace to merge it in; the World does not offer that.
 */
import { SessionDesk, type SessionManagement, type SessionOutcome } from '@builderforce/knowledge-graph-view';
import { isSessionRefusal, type SessionContents } from '@builderforce/creation-canvas-contract';
import { renameBoard } from '@/components/navigation/useBoardRenames';
import { ApiRequestError } from '@/lib/apiClient';
import { creationSessionsApi } from '@/lib/builderforceApi';
import { clearPutAwayDrafts, createLocalCreationBoard, readLocalCreationSession, updateLocalCreationSession } from '@/lib/pendingWork';
import { recordedFailure } from '@/lib/reportError';
import { noteWorldTitle, readWorldSessions } from './worldSessionsStore';

/** One for the page: a step can be taken back in another session's World than the one it was done in. */
const desk = new SessionDesk();
/** The drafts deleted on this page. They are in no list, so this is what tells them from the workspace's. */
const draftsAway = new Set<string>();

export interface ManagedGround {
  /** Whose workspace (`person:workspace`); null for somebody with none. */
  whose: string | null;
  /** Only this device has it. */
  isDraft(id: string): boolean;
  /** It is gone: whoever is in it goes to the whole World. */
  left(id: string): void;
  openChat(id: string): void;
  openObject(id: string, objectId: string): void;
}

const DONE = { ok: true } as const;
const FAILED = { ok: false, reason: 'failed' } as const;

/** What a draft holds, as the workspace says it of its own sessions. */
async function draftContents(id: string): Promise<SessionContents | null> {
  const draft = await readLocalCreationSession(id);
  return draft && {
    id, title: draft.title, stamp: draft.updatedAt, objects: draft.nodes.map((node) => ({ id: node.id, title: String(node.data.title ?? ''), kind: node.data.kind })),
    messages: draft.timeline?.length ?? 0, links: draft.edges.length, agents: [], running: false, canEdit: true, canDelete: true,
  };
}

export function manageSessions({ whose, isDraft, left, openChat, openObject }: ManagedGround): SessionManagement {
  const readAgain = async () => { if (whose !== null) await readWorldSessions(whose); };

  /** Does it, and says why not. `what` names it in the report. */
  async function attempt<Given extends object>(what: string, act: () => Promise<SessionOutcome<Given>>): Promise<SessionOutcome<Given>> {
    try {
      return await act();
    } catch (error) {
      if (error instanceof ApiRequestError && error.status === 409 && isSessionRefusal(error.code)) {
        // What the person saw is out of date.
        await readAgain();
        return { ok: false, reason: error.code };
      }
      return recordedFailure<SessionOutcome<Given>>(what, FAILED)(error);
    }
  }
  /** The draft's own record says it, and the list of drafts follows that record. An answer means this device has no such draft. */
  const putAway = async (id: string, away: boolean): Promise<SessionOutcome> => (await updateLocalCreationSession(id, { putAway: away }) ? FAILED : DONE);

  return {
    desk,
    openChat,
    openObject,

    create: ({ title, area }) => attempt('Starting a session on the ground', async () => {
      if (whose === null) {
        const id = createLocalCreationBoard({ title, stickies: [] });
        return await updateLocalCreationSession(id, { worldArea: area }) ? FAILED : { ok: true, id };
      }
      const { session: { id } } = await creationSessionsApi.create({ title });
      try {
        await creationSessionsApi.setWorldArea(id, area);
      } catch (error) {
        // It was to stand there and nowhere else: the person chooses again, and no second empty session stays behind.
        await creationSessionsApi.remove(id).catch(recordedFailure('Removing a session that has no place', null));
        await readAgain();
        if (error instanceof ApiRequestError && error.status === 409) return { ok: false, reason: 'session_area_overlap' };
        throw error;
      }
      await readAgain();
      return { ok: true, id };
    }),

    rename: (id, title) => attempt('Renaming a session', async () => {
      const outcome = await renameBoard(id, { title });
      if (outcome.kind === 'refused') throw outcome.error;
      if (outcome.kind === 'kept') return FAILED;
      if (whose !== null) noteWorldTitle(whose, id, title);
      return DONE;
    }),

    contents: (id) => (isDraft(id) ? draftContents(id) : creationSessionsApi.contents(id)).catch(recordedFailure('Reading what is in a session', null)),

    merge: (targetId, request) => attempt('Merging two sessions', async () => {
      const { mergeId } = await creationSessionsApi.merge(targetId, request, { expectedErrors: [409] });
      await readAgain();
      return { ok: true, mergeId };
    }),

    unmerge: (targetId, mergeId) => attempt('Taking a merge back', async () => {
      await creationSessionsApi.unmerge(targetId, mergeId);
      await readAgain();
      return DONE;
    }),

    remove: (id) => attempt('Deleting a session', async () => {
      if (isDraft(id)) {
        // Those of an earlier page go first, so this one stays until the next.
        await clearPutAwayDrafts();
        const outcome = await putAway(id, true);
        if (outcome.ok) { draftsAway.add(id); left(id); }
        return outcome;
      }
      await creationSessionsApi.remove(id, { expectedErrors: [409] });
      left(id);
      await readAgain();
      return DONE;
    }),

    restore: (id) => attempt('Bringing a session back', async () => {
      if (draftsAway.has(id)) {
        const outcome = await putAway(id, false);
        if (outcome.ok) draftsAway.delete(id);
        return outcome;
      }
      await creationSessionsApi.restore(id);
      await readAgain();
      return DONE;
    }),
  };
}
