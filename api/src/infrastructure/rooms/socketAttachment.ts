/**
 * Per-socket identity that survives hibernation.
 *
 * A hibernatable Durable Object can be evicted between two frames and rebuilt on the
 * next, so anything it knows about a SOCKET (who it is, which role, which channel) has
 * to ride on the socket itself — `serializeAttachment` — never in an instance Map that
 * a wake-up empties. The runtime keeps the attachment (2 KB at most) for the life of the
 * connection.
 *
 * Several owners write the same attachment — `PeerRelay` keeps the peer snapshot under
 * `peer`, a room keeps its own fields beside it — so every write is a MERGE, never a
 * replace. A socket without the attachment API (a unit-test double) simply carries
 * nothing and is not rehydratable.
 */

export type SocketAttachment = Record<string, unknown>;

/** What the socket carries, or `{}`. */
export function readAttachment<A extends SocketAttachment = SocketAttachment>(ws: WebSocket): A {
  const stored = ws.deserializeAttachment?.() as unknown;
  return stored && typeof stored === 'object' ? (stored as A) : ({} as A);
}

/** Merge `patch` into the socket's attachment (keys in `patch` win). */
export function patchAttachment(ws: WebSocket, patch: SocketAttachment): void {
  ws.serializeAttachment?.({ ...readAttachment(ws), ...patch });
}
