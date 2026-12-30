/**
 * Bounded sync import use cases (G17).
 *
 * Named importers, and nothing else. There is no `importEntity(type, body)`
 * writer: ticket, project, chat, message and usage go to their owning use case,
 * every other accepted history type goes to the mirror, and an unknown type is
 * rejected by the caller.
 * These functions write the domain row (or, for the mirror, no row) and return
 * the mapping fields a push transaction persists beside the receipt. The outcomes and gates they share are
 * in `importOutcomes.ts`; this module only names the importers and says which one owns a type.
 */

import { MIRROR_ENTITY_TYPES } from './importMirrorRecord';

export { importMirrorRecord, MIRROR_ENTITY_TYPES } from './importMirrorRecord';
export { importSyncedProject } from './importSyncedProject';
export { importSyncedTicket } from './importSyncedTicket';
export { importSyncedChat } from './importSyncedChat';
export { importSyncedMessage } from './importSyncedMessage';
export { importSyncedUsage } from './importSyncedUsage';
export { importSyncedChatTicketLink } from './importSyncedChatTicketLink';

export type SyncImporterName =
  | 'importSyncedTicket'
  | 'importSyncedProject'
  | 'importSyncedChat'
  | 'importSyncedMessage'
  | 'importSyncedUsage'
  | 'importSyncedChatTicketLink'
  | 'importSyncedRunOutcome'
  | 'importSyncedProjectMemoryFact'
  | 'importSyncedCanvasBoard'
  | 'importSyncedCanvasObject'
  | 'importSyncedCanvasEdge'
  | 'importSyncedCanvasTimeline'
  | 'importSyncedCanvasMedia'
  | 'importMirrorRecord';

/** Entity type → its owning importer. Data, not branches: a new owner is a new row. */
const OWNED_BY: Readonly<Record<string, SyncImporterName>> = {
  ticket: 'importSyncedTicket',
  project: 'importSyncedProject',
  // PRD 36.4: a VS Code chat, its transcript and its local usage land as real rows.
  chat: 'importSyncedChat',
  message: 'importSyncedMessage',
  usage: 'importSyncedUsage',
  // G21: a device's chat-to-ticket link lands as a real link row.
  'chat-ticket-link': 'importSyncedChatTicketLink',
  // PRD 41 §D1: a run's features, commit attribution and labels land in the run-outcomes tables.
  'run-outcome': 'importSyncedRunOutcome',
  // Studio local-first: a board, its objects and edges, its transcript and its media manifests
  // are written by the canvas context (`application/creation/sync`), never by the sync folder.
  'canvas-board': 'importSyncedCanvasBoard',
  'canvas-object': 'importSyncedCanvasObject',
  'canvas-edge': 'importSyncedCanvasEdge',
  'canvas-timeline': 'importSyncedCanvasTimeline',
  'canvas-media': 'importSyncedCanvasMedia',
  'project-memory-fact': 'importSyncedProjectMemoryFact',
};

/**
 * Which named importer owns this entity type. `null` means the push rejects
 * the type — it must not fall through into a generic payload writer.
 */
export function syncImporterFor(entityType: string): SyncImporterName | null {
  const owner = OWNED_BY[entityType];
  if (owner) return owner;
  if ((MIRROR_ENTITY_TYPES as readonly string[]).includes(entityType)) return 'importMirrorRecord';
  return null;
}

