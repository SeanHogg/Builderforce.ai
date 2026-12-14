/**
 * The workflow stage spans of EVERY run of a chat — its own run key and each sub-agent's — as the host
 * relayed them (`run.sync` → `applyRemoteRun`). The panel's "Copy diagnostics" adds them to the merged
 * trace, so `workflow.metrics` and the "Execution path" section describe the runs the host executed; the
 * trace alone carries none (spans are measurement, never persisted as steps).
 */

import { getRunWorkflow, workflowWithHistory, type BrainMessage, type BrainTraceEvent } from '@seanhogg/builderforce-brain-embedded';
import { announcedChildKeys } from '../chat/chatChildren';

export function chatWorkflowEvents(chatId: number | null, messages: readonly BrainMessage[]): BrainTraceEvent[] {
  if (chatId == null) return [];
  return workflowWithHistory(messages, [chatId, ...announcedChildKeys(chatId)].flatMap((key) => getRunWorkflow(key)));
}
