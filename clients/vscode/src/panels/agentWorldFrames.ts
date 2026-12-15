/**
 * HOST → WEBVIEW: one Agent World Protocol v1 event (`@builderforce/agent-world` `ProtocolEvent`), from the host's
 * `AgentWorldHub` (`agentWorld/agentWorldHub.ts`). A panel that asks (`agentWorld.replay`) is first sent the hub's whole log, one frame per
 * event, then every new event. Paths and ranges only: no file contents, no secrets.
 */
export const AGENT_WORLD_EVENT_FRAME = 'agentWorld.event' as const;

/** WEBVIEW → HOST: the Agent World hook mounted and asks for the hub's log (then live events). Listed in `AGENT_WORLD_HOST_MESSAGES`. */
export const AGENT_WORLD_REPLAY_REQUEST = 'agentWorld.replay' as const;

/** WEBVIEW → HOST: open a replayed commit on GitHub. Carries `{ sha }` only; the host builds the URL from the workspace remote. */
export const AGENT_WORLD_OPEN_COMMIT = 'agentWorld.openCommit' as const;

/**
 * The envelope every event carries. The full union (`ProtocolEvent`) lives in `@builderforce/agent-world`; this file is
 * compiled by the webview too, where that source-only package is not part of this graph, so the frame names the shape
 * structurally and the Agent World surface narrows it with the package's own `isProtocolEvent`.
 */
export interface AgentWorldWireEvent {
  v: 1;
  seq: number;
  ts: number;
  stream?: string;
  type: string;
  [field: string]: unknown;
}

export interface AgentWorldEventFrame {
  type: typeof AGENT_WORLD_EVENT_FRAME;
  event: AgentWorldWireEvent;
  /** Set on frames answering `agentWorld.replay`: history, not live activity (a panel must not auto-swap on it). */
  replayed?: true;
}
