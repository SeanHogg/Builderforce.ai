import type { AnyMessage, Stream } from "@agentclientprotocol/sdk";

/** Relay frame type carrying one ACP JSON-RPC message between a browser and this host. */
export const ACP_RELAY_FRAME = "acp.message";

export type AcpRelayFrame = { type: typeof ACP_RELAY_FRAME; channelId: string; payload: unknown };

export type AcpRelayStream = {
  stream: Stream;
  /** Feed one inbound payload; anything that is not a JSON-RPC 2.0 object is dropped. */
  push(payload: unknown): void;
  /** End the inbound side; the connection reading it shuts down. */
  close(): void;
};

export function isJsonRpcMessage(value: unknown): value is AnyMessage {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value) &&
    (value as { jsonrpc?: unknown }).jsonrpc === "2.0"
  );
}

/**
 * An ACP {@link Stream} carried over relay frames instead of stdio: outbound messages
 * become `acp.message` frames tagged with `channelId`, inbound payloads arrive via `push`.
 */
export function createAcpRelayStream(
  send: (frame: AcpRelayFrame) => void,
  channelId: string,
): AcpRelayStream {
  let inbound!: ReadableStreamDefaultController<AnyMessage>;
  let closed = false;

  const readable = new ReadableStream<AnyMessage>({
    start(controller) {
      inbound = controller;
    },
  });
  const writable = new WritableStream<AnyMessage>({
    write(payload) {
      if (closed) {
        // Surfaces through the SDK's write-queue error log rather than reaching a gone browser.
        throw new Error(`ACP relay channel ${channelId} is closed`);
      }
      send({ type: ACP_RELAY_FRAME, channelId, payload });
    },
  });

  return {
    stream: { readable, writable },
    push(payload) {
      if (closed || !isJsonRpcMessage(payload)) {
        return;
      }
      inbound.enqueue(payload);
    },
    close() {
      if (closed) {
        return;
      }
      closed = true;
      inbound.close();
    },
  };
}
