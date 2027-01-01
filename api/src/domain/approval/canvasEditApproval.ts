/**
 * An assigned agent's canvas change that waits for a person (`ask` access, an `askFirst` tool).
 *
 * The change itself is stored on the approval's `metadata` and applied by the decision handler, so what the person approves is
 * exactly what runs. Two rules follow, and both live here so every reader agrees on them:
 *   - only the server raises one (`SERVER_RAISED_ACTIONS`): a client that could write one could have any change applied;
 *   - its arguments are BOARD CONTENT. The approval queue is the workspace's, a board is its members', so a queue read never
 *     carries them (`withoutBoardContent`); the session's own read, which checks the board role, does.
 */
import { parseJsonObject } from '../shared/json';

export const CANVAS_EDIT_ACTION = 'canvas.agent_edit';

/** Actions whose approval has an effect the server must have prepared itself. No door may raise one on a caller's behalf. */
export const SERVER_RAISED_ACTIONS: readonly string[] = [CANVAS_EDIT_ACTION];

export interface CanvasEditRequest {
  sessionId: string;
  /** The assignment's agent ref (`seat:finance`, `manifest:writer`, a workspace agent's id). */
  agentRef: string;
  agentName: string | null;
  tool: string;
  args: Record<string, unknown>;
  /** What the person is asked about: the existing objects that need a person, and whether the call adds one. */
  objectIds: string[];
  creates: boolean;
  /** Identifies the same call asked twice, so a retrying agent raises one request. */
  callKey: string;
  /** The session-agent run the call belongs to. */
  runId: number | null;
}

const isRecord = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object' && !Array.isArray(value);
const text = (value: unknown): value is string => typeof value === 'string' && value.length > 0;

/** The stored request, or null when the row does not hold a whole one (which is then never applied). */
export function readCanvasEditRequest(row: { actionType: string | null; metadata: string | null }): CanvasEditRequest | null {
  const m = row.actionType === CANVAS_EDIT_ACTION ? parseJsonObject(row.metadata) : null;
  if (!m || !text(m.sessionId) || !text(m.agentRef) || !text(m.tool) || !text(m.callKey) || !isRecord(m.args)) return null;
  if (!Array.isArray(m.objectIds) || !m.objectIds.every(text) || typeof m.creates !== 'boolean') return null;
  return {
    sessionId: m.sessionId, agentRef: m.agentRef, agentName: text(m.agentName) ? m.agentName : null, tool: m.tool, args: m.args,
    objectIds: m.objectIds, creates: m.creates, callKey: m.callKey, runId: typeof m.runId === 'number' ? m.runId : null,
  };
}

/** The row as a workspace-wide reader may see it: which board, agent and tool, never the content the change carries. */
export function withoutBoardContent<T extends { actionType: string | null; metadata?: string | null }>(row: T): T {
  if (row.actionType !== CANVAS_EDIT_ACTION) return row;
  const m = parseJsonObject(row.metadata);
  const shown = { sessionId: m.sessionId, agentRef: m.agentRef, agentName: m.agentName, tool: m.tool, objectIds: m.objectIds, creates: m.creates, runId: m.runId };
  return { ...row, metadata: JSON.stringify(shown) };
}
