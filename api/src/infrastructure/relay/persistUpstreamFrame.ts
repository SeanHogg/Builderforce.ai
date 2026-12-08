/**
 * Where each classified upstream frame goes once the relay has broadcast it: the batched
 * persist queue, a one-off API call, or the chat buffer. The DO supplies the sinks.
 */

import type { HostApiClient } from './hostApiClient';
import type { HostPersistQueue } from './hostPersistQueue';
import type { UpstreamFrame } from './upstreamFrames';

export interface UpstreamFrameSinks {
  api: HostApiClient;
  persistQueue: HostPersistQueue;
  /** A complete chat message from the host: log it and add it to history. */
  onChatMessage(role: string, text: string): void;
}

export function persistUpstreamFrame(msg: UpstreamFrame, sinks: UpstreamFrameSinks): void {
  const { api, persistQueue } = sinks;
  switch (msg.type) {
    // --- P0-1: remote.result — forward result back to source agentHost ---
    case 'remote.result':
      void api.forwardRemoteResult(msg);
      return;
    // --- P2-2: usage.snapshot — persist token telemetry ---
    case 'usage.snapshot':
      persistQueue.event('/usage-snapshot', msg);
      return;
    // --- file.change — persist per-agent file-change traceability ---
    case 'file.change': {
      // A frame naming no task or path can address no row; don't queue it.
      const change = msg as unknown as { taskId?: unknown; path?: unknown };
      if (change.taskId != null && change.path) persistQueue.event('/file-change', msg);
      return;
    }
    // --- channel.status — the host's verdict on a channel it brought up ---
    case 'channel.status':
      // Dropped when it names no channel: the registry matches on `(platform, name)`, so a
      // frame missing either cannot address a row and posting it would update nothing.
      if (msg.platform && msg.name && msg.status) void api.call('/channel-status', msg, 'persistChannelStatus');
      return;
    // --- P2-4: tool.audit — persist tool call record ---
    case 'tool.audit':
      persistQueue.event('/tool-audit', msg);
      return;
    // --- P3-3: approval.request — persist approval and notify clients ---
    case 'approval.request':
      void api.call('/approval-request', msg, 'persistApprovalRequest');
      return;
    case 'chat.message':
      if (!msg.role || typeof msg.text !== 'string') return;
      sinks.onChatMessage(msg.role, msg.text);
      return;
    default:
      return;
  }
}
