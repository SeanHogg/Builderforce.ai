import { readAreaGroundRefusal } from '@builderforce/creation-canvas-contract';
import type { SetAreaOutcome } from '@builderforce/knowledge-graph-view';
import { ApiRequestError } from '@/lib/apiClient';

const blockerOf = (details: unknown): { id: string; title: string } | null => {
  const blocking = (details as { blocking?: { id?: unknown; title?: unknown } | null } | undefined)?.blocking;
  return typeof blocking?.id === 'string' ? { id: blocking.id, title: String(blocking.title ?? '') } : null;
};

/**
 * What the workspace says is in the way of an area, whatever was being done to the session: moved, started or merged. Null when the
 * error is about something else.
 */
export function groundAnswer(error: unknown): Extract<SetAreaOutcome, { ok: false }> | null {
  if (!(error instanceof ApiRequestError) || error.status !== 409) return null;
  const ground = readAreaGroundRefusal(error.details);
  if (ground) return { ok: false, ...ground };
  return error.code === 'session_area_overlap' ? { ok: false, reason: 'overlap', by: blockerOf(error.details) } : null;
}
