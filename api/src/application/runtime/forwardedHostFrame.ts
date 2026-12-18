/**
 * forwardedHostFrame — what the host-to-host door (`POST /api/agent-hosts/:id/forward`) lets one agent host send another.
 *
 * A host dispatch frame (`HOST_DISPATCH_FRAME_TYPES`, the ONE list the on-prem relay reads too: `task.assign` AND
 * `task.broadcast`) carries the server's decision for a run: the strict pin, sampling, directives and compiled governance gates.
 * Only the server dispatches a run, so a dispatch frame is REFUSED here, never re-decided: re-deciding it would scope its gates
 * by the `taskId` and `cloudAgentRef` the forwarding host chose, and a payload whose tenant-model ref was already dropped would
 * lose its directives. No legitimate host forwards one — the host-to-host senders (`agent-runtime` `remote-subagent`) send only
 * `remote.task` and its `remote.task.chunk` / `remote.task.result` callbacks.
 *
 * Every other frame passes through unchanged.
 */
import { isHostDispatchFrameType } from '@builderforce/agent-tools';

/** Why a forward was refused: the frame is a host dispatch frame, which only the server sends. */
export const DISPATCH_FRAME_NOT_FORWARDABLE = 'dispatch_frame_not_forwardable';

/** The frame to forward, or a refusal of a host dispatch frame. */
export type ForwardedHostFrame =
  | { ok: true; frame: Record<string, unknown> }
  | { ok: false; reason: typeof DISPATCH_FRAME_NOT_FORWARDABLE };

export function forwardedHostFrame(frame: Record<string, unknown>): ForwardedHostFrame {
  if (isHostDispatchFrameType(frame.type)) return { ok: false, reason: DISPATCH_FRAME_NOT_FORWARDABLE };
  return { ok: true, frame };
}
