/**
 * Test doubles for hibernatable rooms: the workerd globals a room constructor touches, a
 * `DurableObjectState` that tracks the sockets it accepted, and a WebSocket that keeps
 * its attachment. Imported by tests only.
 *
 * Outside workerd there is no `WebSocketPair` and no `WebSocketRequestResponsePair`, and a
 * 101 `Response` cannot be built; {@link installRoomGlobals} supplies the first two and a
 * room under test overrides `switchingProtocols` for the third.
 */

export interface FakeSocket {
  ws: WebSocket;
  sent: string[];
  closed: Array<{ code?: number; reason?: string }>;
  /** The attachment the socket currently carries (what survives a hibernation). */
  attachment(): unknown;
}

/** A socket that records sends and keeps `serializeAttachment` state. */
export function fakeSocket(initialAttachment?: unknown): FakeSocket {
  const sent: string[] = [];
  const closed: Array<{ code?: number; reason?: string }> = [];
  let attachment: unknown = initialAttachment === undefined ? null : structuredClone(initialAttachment);
  const ws = {
    readyState: 1, // WebSocket.OPEN
    sent,
    send: (data: string) => { sent.push(data); },
    close: (code?: number, reason?: string) => { closed.push({ code, reason }); },
    serializeAttachment: (value: unknown) => { attachment = structuredClone(value); },
    deserializeAttachment: () => (attachment === null ? null : structuredClone(attachment)),
  };
  return { ws: ws as unknown as WebSocket, sent, closed, attachment: () => attachment };
}

/** What a double socket (from {@link fakeSocket} or the stubbed `WebSocketPair`) was sent, parsed as JSON frames. */
export function framesSentTo(ws: WebSocket): Array<Record<string, unknown>> {
  return (ws as unknown as { sent: string[] }).sent.map((raw) => JSON.parse(raw) as Record<string, unknown>);
}

/** Define the workerd-only globals a room needs, once. Safe to call repeatedly. */
export function installRoomGlobals(): void {
  const g = globalThis as Record<string, unknown>;
  g.WebSocketRequestResponsePair ??= class {
    constructor(readonly request: string, readonly response: string) {}
  };
  g.WebSocketPair ??= class {
    0 = fakeSocket().ws;
    1 = fakeSocket().ws;
  };
}

export interface FakeRoomState {
  state: DurableObjectState;
  /** Sockets accepted so far, with the tags they were accepted under. */
  accepted: Array<{ ws: WebSocket; tags: string[] }>;
  autoResponse: { request: string; response: string } | null;
}

/**
 * A `DurableObjectState` with the hibernation surface. `surviving` seeds sockets the
 * runtime "kept" across a wake (a constructor must rebuild its peers from them).
 */
export function fakeRoomState(surviving: WebSocket[] = []): FakeRoomState {
  installRoomGlobals();
  const accepted: FakeRoomState['accepted'] = surviving.map((ws) => ({ ws, tags: [] }));
  const fake: FakeRoomState = {
    accepted,
    autoResponse: null,
    state: {
      waitUntil: () => {},
      blockConcurrencyWhile: (fn: () => Promise<unknown>) => fn(),
      acceptWebSocket: (ws: WebSocket, tags: string[] = []) => { accepted.push({ ws, tags }); },
      getWebSockets: (tag?: string) =>
        accepted.filter((a) => tag === undefined || a.tags.includes(tag)).map((a) => a.ws),
      setWebSocketAutoResponse: (pair: { request: string; response: string }) => { fake.autoResponse = pair; },
    } as unknown as DurableObjectState,
  };
  return fake;
}
