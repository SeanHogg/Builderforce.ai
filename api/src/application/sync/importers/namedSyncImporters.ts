/**
 * The importer factory — binds the named importers to ONE transaction.
 *
 * The push's unit of work (`SyncStores.transact`) calls this with its own
 * transaction handle, so the importer's domain write (the `tasks` / `projects` /
 * `brain_chats` / `brain_chat_messages` row) commits or rolls back together with
 * the mapping, projection, change row and receipt. Before this seam the importers
 * wrote through the request's outer handle, and a receipt rollback left an
 * orphaned domain row behind.
 *
 * The usage importer is the one exception, and it is structural: `llm_usage_log`
 * lives in another database, so it writes through the {@link SyncUsageLedger} port
 * (deduped by idempotency key), not through `tx`. A chat's run steps are the same
 * case — the message importer writes them through {@link SyncStepStore}, and so are a
 * run's outcomes (PRD 41 §D1, operational endpoint) through {@link SyncRunOutcomeStore}.
 *
 * There is no payload-writer fallback: an entity type with no owning importer
 * is rejected by the push before this is reached.
 */

import type { Tx } from '../../../infrastructure/database/connection';
import type { Env } from '../../../env';
import { projectMemoryFactImporter } from '../../memory/importSyncedProjectMemoryFact';
import type { SyncNamedImporters, SyncStepStore, SyncUsageLedger } from '../syncPorts';
import { importMirrorRecord } from './importMirrorRecord';
import { importSyncedChat } from './importSyncedChat';
import { importSyncedMessage } from './importSyncedMessage';
import { importSyncedProject } from './importSyncedProject';
import { importSyncedTicket } from './importSyncedTicket';
import { importSyncedChatTicketLink } from './importSyncedChatTicketLink';
import { importSyncedUsage } from './importSyncedUsage';
import { importSyncedRunOutcome, type SyncRunOutcomeStore } from '../../runOutcomes/importSyncedRunOutcome';
import type { RunDeltaImportPorts } from '../../runDelta/runDeltaPorts';
import { runDeltaWriter } from '../../runDelta/runDeltaStore';
import type { CanvasSyncPorts } from '../../creation/sync/canvasSyncPorts';
import { importSyncedCanvasBoard } from '../../creation/sync/importSyncedCanvasBoard';
import { importSyncedCanvasEdge } from '../../creation/sync/importSyncedCanvasEdge';
import { importSyncedCanvasMedia } from '../../creation/sync/importSyncedCanvasMedia';
import { importSyncedCanvasObject } from '../../creation/sync/importSyncedCanvasObject';
import { importSyncedCanvasTimeline } from '../../creation/sync/importSyncedCanvasTimeline';

export function namedSyncImporters(
  tx: Tx,
  usage: SyncUsageLedger,
  steps: SyncStepStore,
  runOutcomes: SyncRunOutcomeStore,
  /** PRD 41 §C14: the run-delta mirror's evidence blob store and cache bump; its rows ride `tx`. */
  runDelta: Omit<RunDeltaImportPorts, 'writer'>,
  /** Studio local-first: the canvas importers' plan check and once-per-chunk snapshot; their rows ride `tx`. */
  canvas: CanvasSyncPorts,
  env: Env,
): SyncNamedImporters {
  const runDeltaPorts: RunDeltaImportPorts = { ...runDelta, writer: runDeltaWriter(tx) };
  return {
    importSyncedProjectMemoryFact: projectMemoryFactImporter(tx, env),
    importSyncedTicket: (event, ctx, stores) => importSyncedTicket(event, ctx, stores, tx),
    importSyncedProject: (event, ctx, stores) => importSyncedProject(event, ctx, stores, tx),
    importSyncedChat: (event, ctx, stores) => importSyncedChat(event, ctx, stores, tx),
    importSyncedMessage: (event, ctx, stores) => importSyncedMessage(event, ctx, stores, tx, steps),
    importSyncedUsage: (event, ctx, stores) => importSyncedUsage(event, ctx, stores, usage),
    importSyncedChatTicketLink: (event, ctx, stores) => importSyncedChatTicketLink(event, ctx, stores, tx),
    importSyncedRunOutcome: (event, ctx, stores) => importSyncedRunOutcome(event, ctx, stores, runOutcomes),
    importSyncedCanvasBoard: (event, ctx, stores) => importSyncedCanvasBoard(event, ctx, stores, tx, canvas),
    importSyncedCanvasObject: (event, ctx, stores) => importSyncedCanvasObject(event, ctx, stores, tx, canvas),
    importSyncedCanvasEdge: (event, ctx, stores) => importSyncedCanvasEdge(event, ctx, stores, tx, canvas),
    importSyncedCanvasTimeline: (event, ctx, stores) => importSyncedCanvasTimeline(event, ctx, stores, tx),
    importSyncedCanvasMedia: (event, ctx, stores) => importSyncedCanvasMedia(event, ctx, stores, tx),
    importMirrorRecord: (event, ctx, stores) => importMirrorRecord(event, ctx, stores, runDeltaPorts),
  };
}
