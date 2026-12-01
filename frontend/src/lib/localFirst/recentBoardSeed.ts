/**
 * Composition for recent-board seeding: the workspace's most recent boards (one `list` call), read in
 * ONE board-scoped sync pull and put in the device's replica with local writes only
 * (`domains/canvas/application/seedRecentBoards.ts` owns the rule).
 */

import { seedRecentBoards, RECENT_BOARD_SEED_LIMIT, type SeedRecentBoardsResult } from '@/domains/canvas/application/seedRecentBoards';
import { listBoards, seedFromServer } from '@/domains/canvas/infrastructure/localFirst/boardReplica';
import { pullBoardSnapshots } from '@/domains/canvas/infrastructure/localFirst/pullBoardSource';
import { creationSessionsApi, type CreationSessionSummary } from '@/lib/builderforceApi';
import { reportLocalFirstFailure } from './reportLocalFirstFailure';
import { getStudioRuntime, studioDestination } from './studioRuntime';

/** Seed the signed-in workspace's recent boards. A guest, or a device with no durable store, seeds nothing. */
export async function seedRecentWorkspaceBoards(): Promise<SeedRecentBoardsResult> {
  const destination = studioDestination();
  const runtime = await getStudioRuntime();
  if (destination.kind !== 'bound' || !runtime) return { seeded: 0, failed: 0 };
  const roles = new Map<string, CreationSessionSummary['role']>();
  return seedRecentBoards({
    list: async () => {
      const { sessions } = await creationSessionsApi.list('active', null, { offset: 0, limit: RECENT_BOARD_SEED_LIMIT });
      for (const session of sessions) roles.set(session.id.toLowerCase(), session.role);
      return sessions;
    },
    heldIds: async () => new Set((await listBoards(runtime.store)).map((board) => board.boardId)),
    read: (boardIds) => pullBoardSnapshots({ transport: runtime.transport, destination }, boardIds),
    seed: (snapshot) => seedFromServer(runtime.store, { ...snapshot, role: roles.get(snapshot.id.toLowerCase()) ?? 'viewer' }, destination),
    report: reportLocalFirstFailure,
  }).catch((error: unknown) => {
    // The list or the held-board read failed (offline, outage): reported, and the next sign-in tries again.
    reportLocalFirstFailure('seedRecentWorkspaceBoards', error);
    return { seeded: 0, failed: 0 };
  });
}
