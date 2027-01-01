/**
 * OPEN A BOARD, LOCAL FIRST — render what this device holds, then reconcile with the server behind it.
 *
 * Open order (design §2): (1) read the board from the store and hand it over at once; (2) when the
 * board has a server and the network is up, reconcile in the BACKGROUND; (3) never block the render
 * on the network, and never report "load failed" while a replica exists — a failed read is the
 * outcome `offline`, with the replica still the thing on screen.
 *
 * The server is reached through ONE port, `BoardReconcileSource`: a board-scoped `/api/sync/v1/pull`
 * (`pullBoardSource.ts`, WC-G009). A board the pull does not carry (not readable, access revoked) is a
 * failed read — the outcome `offline`, with the replica kept.
 *
 * Which board wins reuses what the canvas already has rather than a second rule: `adoptRemoteBoard`
 * decides whether the server's board is newer and translates its graph (and says what it could not
 * render). The rebase, when this device still has unsent edits, is the read-in itself: records with an
 * unsynced local edit (pending, or held back for its media) or a newer accepted version are never
 * overwritten (`ingestFromServer`), so the store holds the server's board with this device's edits over it.
 */

import { givenBoardName } from '@builderforce/creation-canvas-contract';
import type { EntityDestination, LocalFirstStore } from '@builderforce/local-first';
import { adoptRemoteBoard } from '../../application/AdoptRemoteBoard';
import { boardSignature, type CanvasSessionPort } from '../../application/PersistCanvas';
import type { CanvasBoard, RejectedCanvasObject } from '../../domain/canvasBoard';
import { reportLocalFirstFailure, type LocalFirstFailureSink } from '@/lib/localFirst/reportLocalFirstFailure';
import { ingestFromServer, mappedKeysOf, pendingIdsOf, readBoard, seedFromServer, type BoardReplica } from './boardReplica';
import type { ServerBoardSnapshot } from './boardRecords';

/** How a board's server copy is read (`createPullBoardSource`; tests pass a fake). */
export interface BoardReconcileSource {
  read(boardId: string): Promise<ServerBoardSnapshot>;
}

export interface BoardOpenOptions {
  store: LocalFirstStore;
  /** The destination a server board's records are snapshotted under: the signed-in account's. */
  destination: EntityDestination;
  /** Absent for a board that only exists here (a guest's). */
  source?: BoardReconcileSource;
  isOnline?: () => boolean;
  /** Runs a board WRITE behind this tab's other writes of the board (`BoardSession.exclusive`). */
  exclusive?: <T>(work: () => Promise<T>) => Promise<T>;
  report?: LocalFirstFailureSink;
  now?: () => Date;
}

export type ReconcileOutcome =
  /** No source, no network, or the read failed: the replica (if any) stays on screen. */
  | { kind: 'offline'; error?: string }
  /** The replica is as new as the server's board. */
  | { kind: 'current' }
  | {
    kind: 'seeded' | 'replaced' | 'rebased';
    replica: BoardReplica;
    /** For a rebase, the board to show: the stored one, read after the server's was read in. */
    rebased?: CanvasBoard;
    /** Objects the server's board carried that this build cannot render. */
    rejected: RejectedCanvasObject[];
  };

export interface OpenedBoard {
  /** What the device holds right now; undefined when the board was never here. */
  replica?: BoardReplica;
  /** Settles when the background reconcile has finished (and never rejects). */
  reconciled: Promise<ReconcileOutcome>;
}

/** The canvas's read port, over the reconcile source; it remembers the snapshot it read so the store can take it too. */
function sessionPortOver(source: BoardReconcileSource, captured: { snapshot?: ServerBoardSnapshot }): CanvasSessionPort {
  return {
    async read(boardId) {
      const snapshot = await source.read(boardId);
      captured.snapshot = snapshot;
      return { graph: snapshot.graph, revision: snapshot.revision, title: snapshot.title, members: [] };
    },
    // Studio writes through the journal; a graph replace is not a thing this port does.
    replaceGraph: () => Promise.reject(new Error('studio_writes_through_the_journal')),
  };
}

/** Read a board this device does not hold from its server source and put it in the replica. Throws when the read fails. */
export async function seedBoardFromSource(
  options: Pick<BoardOpenOptions, 'store' | 'destination' | 'now'> & { source: BoardReconcileSource },
  boardId: string,
): Promise<BoardReplica | undefined> {
  const snapshot = await options.source.read(boardId);
  await seedFromServer(options.store, snapshot, options.destination, { now: options.now });
  return readBoard(options.store, boardId);
}

/** Name, roster, transcript, and read permissions can change without a Canvas graph revision. */
function changedAtCurrentRevision(snapshot: ServerBoardSnapshot, replica: BoardReplica): boolean {
  const header = replica.header.payload;
  if (givenBoardName(snapshot.title) !== givenBoardName(header.title)) return true;
  if (snapshot.folder !== undefined && snapshot.folder !== header.serverFolder) return true;
  if (snapshot.branchParentId !== undefined && snapshot.branchParentId !== header.branchParentId) return true;
  if (snapshot.role !== undefined && snapshot.role !== header.role) return true;
  const messages = new Set(replica.timeline.map(({ clientMessageId }) => clientMessageId));
  if (snapshot.timeline.some(({ clientMessageId }) => !messages.has(clientMessageId))) return true;
  const isRedacted = (value: unknown) => (value as { redacted?: boolean } | null)?.redacted === true;
  const redactedIds = new Set(replica.board.nodes.filter(({ data }) => isRedacted(data)).map(({ id }) => id));
  return snapshot.graph.objects.some(({ id, content }) => isRedacted(content) !== redactedIds.has(id));
}

export async function reconcileBoard(options: BoardOpenOptions, boardId: string, replica?: BoardReplica): Promise<ReconcileOutcome> {
  const { source } = options;
  if (!source || options.isOnline?.() === false) return { kind: 'offline' };
  const report = options.report ?? reportLocalFirstFailure;
  const captured: { snapshot?: ServerBoardSnapshot } = {};
  const port = sessionPortOver(source, captured);
  try {
    if (!replica) {
      const seeded = await seedBoardFromSource({ ...options, source }, boardId);
      return seeded ? { kind: 'seeded', replica: seeded, rejected: seeded.rejected } : { kind: 'offline', error: 'seed_not_readable' };
    }
    // Unsent edits are not "unsaved": the journal holds them, so they never block adoption — they rebase.
    const signature = boardSignature(replica.board);
    // Before the snapshot is requested: what the server already held, so a create accepted while it is in flight is not read as a deletion.
    const mappedBefore = await mappedKeysOf(options.store, boardId, options.destination);
    const decision = await adoptRemoteBoard(boardId, { saving: false, signature, savedSignature: signature, revision: replica.serverRevision ?? -1 }, port,
      () => captured.snapshot !== undefined && changedAtCurrentRevision(captured.snapshot, replica));
    if (!decision.adopt || !captured.snapshot) return { kind: 'current' };
    const snapshot = captured.snapshot;
    // The read-in is a WRITE of this board: it takes its turn behind the session's own commits (and they behind it),
    // so it never lands between a commit's read and its write.
    const exclusive = options.exclusive ?? (<T>(work: () => Promise<T>) => work());
    const applied = await exclusive(async () => {
      const unsentIds = await pendingIdsOf(options.store, boardId);
      await ingestFromServer(options.store, snapshot, options.destination, { replaceMissing: true, mappedBefore, ...(options.now ? { now: options.now } : {}) });
      return { pending: unsentIds, fresh: await readBoard(options.store, boardId) };
    });
    const { pending, fresh } = applied;
    if (!fresh) return { kind: 'offline', error: 'replica_lost' };
    if (pending.size === 0) return { kind: 'replaced', replica: fresh, rejected: decision.rejected };
    // The store's board IS the rebase. The snapshot is older than a write the server accepted while it was in
    // flight, and the read-in knows it (the row's mapping is ahead), so no row is taken from the snapshot itself:
    // on screen, an older value would be saved back over the newer one.
    return { kind: 'rebased', replica: fresh, rebased: fresh.board, rejected: decision.rejected };
  } catch (error) {
    // The expected failure is the network being down; it is still REPORTED, never swallowed, and the
    // replica stays the board on screen.
    report('boardOpen.reconcile', error);
    return { kind: 'offline', error: error instanceof Error ? error.message : String(error) };
  }
}

export async function openBoard(options: BoardOpenOptions, boardId: string): Promise<OpenedBoard> {
  const replica = await readBoard(options.store, boardId);
  return { ...(replica ? { replica } : {}), reconciled: reconcileBoard(options, boardId, replica) };
}
