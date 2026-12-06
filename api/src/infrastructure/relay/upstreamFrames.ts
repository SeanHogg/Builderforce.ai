/**
 * The frames a connected host sends the relay, as one typed shape.
 *
 * Every field is optional because the relay reads a frame the HOST wrote: it validates
 * the few fields each branch needs, never the whole object. Declared here rather than
 * inline in the relay's handler so the room class holds protocol decisions, not a
 * thirty-field type literal.
 */
export interface UpstreamFrame {
  type?: string;
  role?: string;
  text?: string;
  session?: string;
  // remote.result
  taskCorrelationId?: string;
  fromAgentHostId?: string | number;
  result?: string;
  status?: string;
  error?: string | null;
  // channel.status
  platform?: string;
  name?: string;
  // usage.snapshot
  sessionKey?: string;
  inputTokens?: number;
  outputTokens?: number;
  contextTokens?: number;
  contextWindowMax?: number;
  compactionCount?: number;
  ts?: string;
  // tool.audit
  runId?: string;
  toolCallId?: string;
  toolName?: string;
  args?: unknown;
  durationMs?: number;
  // workflow.update
  workflowId?: string;
  taskId?: string;
  // approval.request
  actionType?: string;
  description?: string;
  metadata?: unknown;
  expiresAt?: string;
  requestedBy?: string;
}

/** A parsed frame (see `parseJsonFrame`) read as an {@link UpstreamFrame}; null stays null. */
export function classifyUpstreamFrame(parsed: Record<string, unknown> | null): UpstreamFrame | null {
  return parsed as UpstreamFrame | null;
}
