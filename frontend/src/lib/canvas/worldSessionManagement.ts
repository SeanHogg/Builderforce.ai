/**
 * WHAT IS DONE TO A WHOLE SESSION FROM THE WORLD (`SessionManagement`), for the web and for the editor, whose World is this same page:
 * a session of the workspace through the API, a draft in this device's store. Neither knows the other, so each act asks `ground` which
 * it is. A draft has no workspace to merge it in; the World does not offer that.
 */
import { SessionDesk, type SessionManagement, type SessionOutcome } from '@builderforce/knowledge-graph-view';
import { isSessionRefusal, type SessionContents } from '@builderforce/creation-canvas-contract';
import { ApiRequestError } from '@/lib/apiClient';
import { creationSessionsApi } from '@/lib/builderforceApi';
import { createLocalCreationBoard, readLocalCreationSession, updateLocalCreationSession } from '@/lib/pendingWork';
import { isPlanLimitError } from '@/lib/planLimitError';
import { recordedFailure } from '@/lib/reportError';
import { setSessionArchived } from './archiveSession';
import { boardsAreSent, sendAfterReturn } from './boardsSent';
import { groundAnswer } from './groundAnswer';
import { renameBoard } from './renameBoard';
import { noteWorldTitle, readWorldSessions, worldSessionsState } from './worldSessionsStore';

interface Kept {
  desk: SessionDesk;
  /** The drafts deleted on this page. They are in no list, so this is what tells them from the workspace's. */
  draftsAway: Set<string>;
}
/**
 * One for the page and for each person in a workspace (`ManagedGround.whose`): a step can be taken back in another session's World than
 * the one it was done in, and never in another workspace's.
 */
const keptOf = new Map<string | null, Kept>();
function keptFor(whose: string | null): Kept {
  const kept = keptOf.get(whose) ?? { desk: new SessionDesk(), draftsAway: new Set() };
  keptOf.set(whose, kept);
  return kept;
}

/** How long what a session holds waits for this device's last edits of it, which change its stamp. */
const READ_LIMIT_MS = 3_000;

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
const UNSENT = { ok: false, reason: 'unsent' } as const;

/** What a draft holds, as the workspace says it of its own sessions. */
async function draftContents(id: string): Promise<SessionContents | null> {
  const draft = await readLocalCreationSession(id);
  return draft && {
    id, title: draft.title, stamp: draft.updatedAt, objects: draft.nodes.map((node) => ({ id: node.id, title: String(node.data.title ?? ''), kind: node.data.kind })),
    messages: draft.timeline?.length ?? 0, links: draft.edges.length, agents: [], people: [], running: false, canEdit: true, canDelete: true,
  };
}

export function manageSessions({ whose, isDraft, left, openChat, openObject }: ManagedGround): SessionManagement {
  const { desk, draftsAway } = keptFor(whose);
  const readAgain = async () => { if (whose !== null) await readWorldSessions(whose); };

  /** Does it, and says why not. `what` names it in the report. */
  async function attempt<Given extends object>(what: string, act: () => Promise<SessionOutcome<Given>>): Promise<SessionOutcome<Given>> {
    try {
      return await act();
    } catch (error) {
      const refused = groundAnswer(error)
        ?? (error instanceof ApiRequestError && error.status === 409 && isSessionRefusal(error.code) ? { ok: false as const, reason: error.code } : null);
      if (refused) {
        // What the person saw is out of date.
        await readAgain();
        return refused;
      }
      if (isPlanLimitError(error)) return { ok: false, reason: 'planLimit' };
      return recordedFailure<SessionOutcome<Given>>(what, FAILED)(error);
    }
  }
  /** The draft's own record says it, and the list of drafts follows that record. An answer means this device has no such draft. */
  const putAway = async (id: string, away: boolean): Promise<SessionOutcome> => (await updateLocalCreationSession(id, { putAway: away }) ? FAILED : DONE);

  return {
    desk,
    openChat,
    openObject,

    create: ({ title, area }) => attempt<{ id: string }>('Starting a session on the ground', async () => {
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
        throw error;
      }
      await readAgain();
      return { ok: true, id };
    }),

    rename: (id, title) => attempt('Renaming a session', async () => {
      // The workspace takes the name away: one that is still to be sent from here would bring it back.
      if (title === null && !isDraft(id) && !await boardsAreSent([id])) return UNSENT;
      const outcome = await renameBoard(id, { title });
      if (outcome.kind === 'refused') throw outcome.error;
      if (outcome.kind === 'kept') return FAILED;
      if (whose !== null) noteWorldTitle(whose, id, title ?? '');
      return DONE;
    }),

    contents: async (id) => {
      try {
        if (isDraft(id)) return await draftContents(id);
        // What cannot be sent in time is told when the two are merged; what the workspace has can be read all the same.
        await boardsAreSent([id], READ_LIMIT_MS).catch(recordedFailure('Sending the last edits of a session', false));
        return await creationSessionsApi.contents(id);
      } catch (error) {
        return recordedFailure('Reading what is in a session', null)(error);
      }
    },

    merge: (targetId, request) => attempt<{ mergeId: string }>('Merging two sessions', async () => {
      if (!await boardsAreSent([targetId, request.sourceSessionId])) return UNSENT;
      const { mergeId } = await creationSessionsApi.merge(targetId, request, { expectedErrors: [409] });
      await readAgain();
      return { ok: true, mergeId };
    }),

    unmerge: (targetId, mergeId) => attempt('Taking a merge back', async () => {
      await creationSessionsApi.unmerge(targetId, mergeId);
      await readAgain();
      return DONE;
    }),

    archive: (id) => attempt('Archiving a session', async () => {
      // The World does not offer it for a draft, which has no library to go to.
      if (isDraft(id)) return FAILED;
      await setSessionArchived(id, true);
      left(id);
      await readAgain();
      return DONE;
    }),

    unarchive: (id) => attempt('Taking a session out of the archive', async () => {
      await setSessionArchived(id, false);
      await readAgain();
      return DONE;
    }),

    remove: (id) => attempt('Deleting a session', async () => {
      if (isDraft(id)) {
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
      try {
        await creationSessionsApi.restore(id);
        await readAgain();
      } catch (error) {
        if (!(error instanceof ApiRequestError) || error.status !== 404) throw error;
        // It is not deleted any more when somebody brought it back elsewhere: then the ground has it.
        await readAgain();
        if (!worldSessionsState().answer?.sessions.some((session) => session.id === id)) throw error;
      }
      void sendAfterReturn([id]);
      return DONE;
    }),
  };
}
