import { useMemo } from 'react';
import { createOptionalContext } from './canvasSliceContext';
import type { CanvasObject, CanvasObjectData, CreationObjectKind } from '@/domains/canvas/domain/canvasObject';
import type { WorldAgentsRequest } from '@builderforce/knowledge-graph-view';
import type { RoomOccupant } from '@builderforce/stage3d/pure';
import type { CardActBoardBinding } from './cardActRunner';
import type { ManifestAgentNode } from '@/lib/canvas/manifestAgents';
import type { AwaitingServer } from '@/lib/canvas/awaitingServer';
import type { CanvasSurfaceId } from '@/lib/canvasSurfaces';

/**
 * THE BOARD, AS A SURFACE THAT IS NOT THE BOARD READS AND EDITS IT.
 *
 * ── WHY THIS IS PUBLISHED AND NOT PASSED ─────────────────────────────────────
 * The room's stations (the approval desk, the metrics board, a widget on a stand)
 * and a third-party widget framed on a flat card all need the same three things: the
 * board's objects as they are now, who is looking, and a way to change an object that
 * is the SAME way a person's edit changes it. Threaded as props, each would be one
 * more entry on the room's list and one more on every card — the growth
 * `cardActRunner.tsx` describes, moved sideways. So the board publishes this ONCE,
 * beside the card-act runner, and a station or a widget host reads it.
 *
 * ── THE BOARD IS STILL EDITED THROUGH ITS OWN PATHS ──────────────────────────
 * `edits.patch` IS the canvas's `updateNodeData`, `edits.remove` IS `deleteObjects`
 * (locks and all), and `edits.add` is the card-act binding's factory — nothing here
 * reaches `setNodes` by a route the board did not already have. `edits` is null for a
 * viewer who cannot edit, so a consumer asks one question to know whether it may.
 */

export interface CanvasBoardViewer {
  userId: string;
  displayName: string;
}

export interface CanvasBoardEdits {
  patch: (objectId: string, patch: Partial<CanvasObjectData>) => void;
  /** Adds one object of `kind`, near `near` when given, and returns its id. */
  add: (kind: CreationObjectKind, fields: Partial<CanvasObjectData>, near?: { x: number; y: number }) => string;
  remove: (objectIds: readonly string[]) => void;
}

/** Opens an agent in the World's Agents tab. `tab`: another tab of that panel instead (what waits for an answer, the Systems, the map). `onlyFrom`: does nothing when another surface is in front by then. */
export type OpenWorldAgent = (agentId?: string, options?: { onlyFrom?: CanvasSurfaceId; tab?: NonNullable<WorldAgentsRequest['tab']> }) => void;

export interface CanvasBoardBridge {
  sessionId: string;
  title: string;
  /** `'local'` is a draft on this device — nothing a server resolves (a widget) can mount. */
  persistence: 'local' | 'server';
  objects: readonly CanvasObject[];
  /** `objects` is the session's whole board: it was read, and with a server behind it, reconciled with that. Only then does "none there" mean none. */
  settled: boolean;
  /**
   * The session app's manifest text when its files live in a workspace rather than on code cards (a starter kit's
   * app), else null. Its declared agents are projected once, as `agentNodes`.
   */
  appManifest: string | null;
  /**
   * The session app's agents as agent nodes (`manifest:<id>`, `appManifestAgentNodes`) — THE projection, computed once
   * per board and read by every surface that shows an agent (the room's desks, its figures, the board's cards).
   */
  agentNodes: readonly ManifestAgentNode[];
  openWorldAgent?: OpenWorldAgent;
  /** The PERSON looking, or null when the board cannot say who that is. Never an agent. */
  viewer: CanvasBoardViewer | null;
  /** Null when this viewer may not edit the board. */
  edits: CanvasBoardEdits | null;
  /** The canvas's one notice line. */
  notice: (message: string) => void;
  /** Why the server cannot be asked about this session, when it cannot. A read takes its id from `serverSessionOf`. */
  awaitingServer?: AwaitingServer | null;
}

/**
 * The session to ask the server about, or null when it holds none: a draft on this device, or one it does not hold
 * (`AwaitingServer`), which it answers "not found". EVERY read and poll keyed by the board's session takes its id from here.
 */
export function serverSessionOf(board: Pick<CanvasBoardBridge, 'sessionId' | 'persistence' | 'awaitingServer'> | null): string | null {
  return board?.persistence === 'server' && !board.awaitingServer ? board.sessionId : null;
}

export interface CanvasBoardBridgeInput {
  sessionId: string;
  title: string;
  persistence: 'local' | 'server';
  objects: readonly CanvasObject[];
  settled: boolean;
  appManifest: string | null;
  agentNodes: readonly ManifestAgentNode[];
  openWorldAgent?: OpenWorldAgent;
  /** The card-act binding — its factory and its node writer are the add path. */
  act: CardActBoardBinding;
  /** The board's own edit and delete paths, or null when this viewer cannot edit. */
  patch: ((objectId: string, patch: Partial<CanvasObjectData>) => void) | null;
  remove: ((objectIds: readonly string[]) => void) | null;
  /** Which roster row is the viewer, and the roster it is a row of. */
  selfId: string | null;
  occupants: readonly RoomOccupant[];
  awaitingServer?: AwaitingServer | null;
}

/** Build the bridge for one board. The board mounts it once and publishes it. */
export function useCanvasBoardBridgeFor(input: CanvasBoardBridgeInput): CanvasBoardBridge {
  const { sessionId, title, persistence, objects, settled, appManifest, agentNodes, openWorldAgent, act, patch, remove, selfId, occupants } = input;
  const { awaitingServer = null } = input;
  const viewer = useMemo<CanvasBoardViewer | null>(() => {
    const row = selfId ? occupants.find((occupant) => occupant.userId === selfId) : undefined;
    // An occupant with no kind is a person (`RoomOccupant`); an agent is never the viewer.
    if (!selfId || !row || row.kind === 'agent') return null;
    return { userId: selfId, displayName: row.displayName?.trim() || selfId };
  }, [occupants, selfId]);
  const edits = useMemo<CanvasBoardEdits | null>(() => (patch && remove ? {
    patch,
    remove,
    add: (kind, fields, near) => {
      const node = act.create(kind, near ?? { x: 0, y: 0 });
      const created: CanvasObject = { ...node, data: { ...node.data, ...fields } };
      act.setNodes((current) => [...current, created]);
      return created.id;
    },
  } : null), [act, patch, remove]);
  return useMemo(() => ({
    sessionId, title, persistence, objects, settled, appManifest, agentNodes, openWorldAgent, viewer, edits, notice: act.setNotice,
    awaitingServer,
  }), [act.setNotice, agentNodes, openWorldAgent, appManifest, awaitingServer, edits, objects, persistence, sessionId, settled, title, viewer]);
}

/** The board's provider, and its read: null outside one (a preview, an embed, a test) — a consumer renders nothing then. */
export const [CanvasBoardBridgeProvider, useCanvasBoardBridge] = createOptionalContext<CanvasBoardBridge>();
