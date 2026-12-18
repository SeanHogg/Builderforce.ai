/**
 * The host dispatch frames: the relay frames that hand a host a run, each carrying the run's JSON `payload` (the server's
 * strict-pin decision, its sampling and directives, and the compiled governance gates). ONE list, read by both sides: the
 * on-prem relay (`agent-runtime` `builderforce-relay`) runs every one of them through the same dispatch branch, and the API's
 * host-to-host `/forward` door refuses every one of them, since only the server dispatches a run (`forwardedHostFrame`). A new dispatch frame type
 * added here is handled by both at once.
 */
export const HOST_DISPATCH_FRAME_TYPES = ["task.assign", "task.broadcast"] as const;

/** A relay frame type that carries a dispatch payload. */
export type HostDispatchFrameType = (typeof HOST_DISPATCH_FRAME_TYPES)[number];

/** Whether a frame type is one of {@link HOST_DISPATCH_FRAME_TYPES}. */
export function isHostDispatchFrameType(type: unknown): type is HostDispatchFrameType {
  return typeof type === "string" && (HOST_DISPATCH_FRAME_TYPES as readonly string[]).includes(type);
}
