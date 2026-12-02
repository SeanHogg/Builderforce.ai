/**
 * ACP client over the agent-host relay. The browser speaks the Agent Client Protocol to
 * the host's `AcpGatewayAgent` (agent-runtime/src/acp/relay-channels.ts): each JSON-RPC
 * message rides one `acp.message` frame tagged with this tab's `channelId`. The relay
 * broadcasts host frames to every browser on the host, so frames for other channels are
 * ignored here.
 */
import {
  ClientSideConnection,
  PROTOCOL_VERSION,
  type AnyMessage,
  type InitializeResponse,
  type ListSessionsResponse,
  type LoadSessionResponse,
  type NewSessionResponse,
  type PromptResponse,
  type RequestPermissionRequest,
  type RequestPermissionResponse,
  type SessionNotification,
} from '@agentclientprotocol/sdk';
import { AgentHostGateway, type GatewayEvent } from './agentHostGateway';
import { agentHosts } from './builderforceApi';

/** Relay frame type; must match `ACP_RELAY_FRAME` in agent-runtime/src/acp/relay-stream.ts. */
export const ACP_RELAY_FRAME = 'acp.message';

/** ACP requires an absolute cwd; a browser has none, and the relay host ignores it for prompts. */
const BROWSER_CWD = '/';

export type AcpRelayConnectionState = 'connecting' | 'connected' | 'offline';

/** A call made, or still waiting, while the relay or its host was unreachable. */
export class AcpRelayDisconnectedError extends Error {
  constructor() {
    super('agent host relay is not connected');
    this.name = 'AcpRelayDisconnectedError';
  }
}

export interface AcpRelayClientOptions {
  agentHostId: number;
  onSessionUpdate: (notification: SessionNotification) => void;
  /** The host asks before running a gated tool; resolve with the chosen option. */
  onPermission: (request: RequestPermissionRequest) => Promise<RequestPermissionResponse>;
  onConnectionChange: (state: AcpRelayConnectionState) => void;
}

function isJsonRpcMessage(value: unknown): value is AnyMessage {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
    (value as { jsonrpc?: unknown }).jsonrpc === '2.0'
  );
}

export class AcpRelayClient {
  readonly channelId = crypto.randomUUID();
  private readonly gateway: AgentHostGateway;
  private readonly connection: ClientSideConnection;
  private inbound!: ReadableStreamDefaultController<AnyMessage>;
  private state: AcpRelayConnectionState = 'connecting';
  private initialized: Promise<InitializeResponse> | null = null;
  /** Rejecters for in-flight calls: the SDK never settles a request whose answer was lost. */
  private readonly inFlight = new Set<(err: Error) => void>();

  constructor(private readonly opts: AcpRelayClientOptions) {
    const readable = new ReadableStream<AnyMessage>({
      start: (controller) => {
        this.inbound = controller;
      },
    });
    const writable = new WritableStream<AnyMessage>({
      write: (payload) => {
        if (!this.gateway.send({ type: ACP_RELAY_FRAME, channelId: this.channelId, payload })) {
          throw new AcpRelayDisconnectedError();
        }
      },
    });
    this.connection = new ClientSideConnection(
      () => ({
        sessionUpdate: async (notification) => opts.onSessionUpdate(notification),
        requestPermission: (request) => opts.onPermission(request),
      }),
      { readable, writable },
    );
    this.gateway = new AgentHostGateway({
      url: agentHosts.wsUrl(opts.agentHostId),
      reconnect: true,
      onEvent: (ev) => this.handleGatewayEvent(ev),
    });
  }

  newSession(): Promise<NewSessionResponse> {
    return this.call(() => this.connection.newSession({ cwd: BROWSER_CWD, mcpServers: [] }));
  }

  loadSession(sessionId: string): Promise<LoadSessionResponse> {
    return this.call(() => this.connection.loadSession({ sessionId, cwd: BROWSER_CWD, mcpServers: [] }));
  }

  listSessions(): Promise<ListSessionsResponse> {
    return this.call(() => this.connection.unstable_listSessions({}));
  }

  prompt(sessionId: string, text: string): Promise<PromptResponse> {
    return this.call(() => this.connection.prompt({ sessionId, prompt: [{ type: 'text', text }] }));
  }

  cancel(sessionId: string): Promise<void> {
    return this.call(() => this.connection.cancel({ sessionId }));
  }

  setMode(sessionId: string, modeId: string): Promise<void> {
    return this.call(async () => {
      await this.connection.setSessionMode({ sessionId, modeId });
    });
  }

  setModel(sessionId: string, modelId: string): Promise<void> {
    return this.call(async () => {
      await this.connection.unstable_setSessionModel({ sessionId, modelId });
    });
  }

  destroy(): void {
    this.gateway.destroy();
    this.failInFlight();
    this.inbound.close();
  }

  /** Initialize once per channel, then run `fn`, failing fast while disconnected. */
  private call<T>(fn: () => Promise<T>): Promise<T> {
    if (this.state !== 'connected') return Promise.reject(new AcpRelayDisconnectedError());
    return new Promise<T>((resolve, reject) => {
      this.inFlight.add(reject);
      this.initialize()
        .then(fn)
        .then(resolve, reject)
        .finally(() => this.inFlight.delete(reject));
    });
  }

  private initialize(): Promise<InitializeResponse> {
    this.initialized ??= this.connection
      .initialize({ protocolVersion: PROTOCOL_VERSION, clientCapabilities: {} })
      .catch((err: unknown) => {
        this.initialized = null;
        throw err;
      });
    return this.initialized;
  }

  private handleGatewayEvent(ev: GatewayEvent): void {
    switch (ev.type) {
      case 'connected':
      case 'agent_host_online':
        this.setState('connected');
        return;
      case 'reconnecting':
        this.setState('connecting');
        return;
      case 'disconnected':
      case 'agent_host_offline':
        this.setState('offline');
        // A restarted host has a fresh channel that has not been initialized.
        this.initialized = null;
        this.failInFlight();
        return;
      case 'message': {
        const data = ev.data as { type?: unknown; channelId?: unknown; payload?: unknown } | null;
        if (data?.type !== ACP_RELAY_FRAME || data.channelId !== this.channelId) return;
        if (isJsonRpcMessage(data.payload)) this.inbound.enqueue(data.payload);
        return;
      }
    }
  }

  private setState(state: AcpRelayConnectionState): void {
    if (this.state === state) return;
    this.state = state;
    this.opts.onConnectionChange(state);
  }

  private failInFlight(): void {
    for (const reject of this.inFlight) reject(new AcpRelayDisconnectedError());
    this.inFlight.clear();
  }
}
