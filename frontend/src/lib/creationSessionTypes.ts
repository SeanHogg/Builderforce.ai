/**
 * A durable canvas session as the creation-sessions API sends it: the summary a library row lists, and the
 * objects and connections a board holds. Split out of `builderforceApi.ts` (re-exported there, so importers are unchanged).
 */

import type { SessionArea } from '@builderforce/creation-canvas-contract';
import type { CanvasPhase } from './canvasPhases';

export type CreationSessionRole = 'viewer' | 'commenter' | 'editor' | 'runner' | 'owner';

/** Whether a role on a board may change it: the server's `requireSession(c, 'editor')` rank check. */
export const canEditSession = (role: CreationSessionRole): boolean => role === 'editor' || role === 'runner' || role === 'owner';

export interface CreationSessionSummary {
  id: string;
  title: string;
  description: string | null;
  folderId?: string | null;
  folderName?: string | null;
  /** The tied folder's own Project tie, if any — distinct from `projectIds`,
   *  which is the session's own direct ties. */
  folderProjectId?: number | null;
  /** Its area on the World's ground; null until somebody places it. */
  worldArea?: SessionArea | null;
  status: 'active' | 'archived' | 'deleted';
  /** `frontier`: the arc stage a client last reported for the board (`PUT /:id/frontier`); absent on a board saved before frontiers were reported. */
  preview: { frontier?: CanvasPhase; objectCount?: number; kinds?: string[]; objects?: Array<{ id: string; kind: string; x: number; y: number; title: string; status?: string; resourceType?: string; resourceId?: string }> } | null;
  revision: number;
  lastActivityAt: string;
  createdAt: string;
  role: CreationSessionRole;
  pinned?: boolean;
  unread?: boolean;
  collaboratorCount?: number;
  projectIds?: number[];
  /** Conversation ('chat') or execution ('work') — the same vocabulary as
   *  `BrainChat.mode`. See lib/brain/chatModes.ts. */
  mode?: string | null;
}

export interface CreationSessionObject {
  id: string;
  kind: string;
  resourceType: string | null;
  resourceId: string | null;
  canvasData: { x?: number; y?: number; [key: string]: unknown };
  content: Record<string, unknown> | null;
  lockedBy?: string | null;
  lockExpiresAt?: string | null;
}

export interface CreationSessionConnection {
  id: string;
  sourceObjectId: string;
  targetObjectId: string;
  kind: string;
  label: string | null;
  metadata: Record<string, unknown> | null;
}
