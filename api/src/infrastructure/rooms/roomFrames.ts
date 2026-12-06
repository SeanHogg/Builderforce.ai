/**
 * The frames every room sends the same way.
 *
 * Four rooms each declared their own greeting (`{type:'connected'}`, `{type:'hello', id}`,
 * `{type:'hello', id, self}`); this is the one shape. `type` is `hello` unless a surface
 * already ships a client that reads another word (the canvas room's `connected`).
 */

export const ROOM_HELLO = 'hello';

/** The frame a room sends a socket right after it connects: `{ type, ...fields }`. */
export function helloFrame(fields: Record<string, unknown> = {}, type: string = ROOM_HELLO): Record<string, unknown> {
  return { type, ...fields };
}

/**
 * The text a client may send to keep a connection warm, and the answer the runtime
 * gives WITHOUT waking the room (`setWebSocketAutoResponse`). A hibernated room needs no
 * server-side heartbeat — an interval would keep it resident, which is exactly the cost
 * hibernation exists to remove.
 */
export const ROOM_PING = 'ping';
export const ROOM_PONG = 'pong';
