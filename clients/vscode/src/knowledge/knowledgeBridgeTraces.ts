/**
 * The Knowledge bridge's side of trace recording: the Traces row's Turn on / Record again / Stop go to the extension's ONE
 * {@link TraceRecording}, and its state rides the sync status. A bridge (one per panel) only listens to it: disposing a bridge
 * unsubscribes, it never ends a recording.
 */

import type { KnowledgeSyncStatus, RecordTracesResult } from "./knowledgeProtocol";
import { activeTraceRecording } from "./traceRecording/recordingHost";
import { withRecordingState } from "./traceRecording/traceRecording";

export class BridgeTraces {
  private readonly unsubscribe: (() => void) | undefined;

  /** `changed`: a root's recording state moved, so its sources frame is posted and the row re-reads. */
  constructor(changed: (rootId: string) => void) {
    this.unsubscribe = activeTraceRecording()?.onChange(changed);
  }

  /** The sync status with the root's recording state on its Traces row. */
  withState(rootId: string, status: KnowledgeSyncStatus): KnowledgeSyncStatus {
    const recording = activeTraceRecording();
    return recording ? withRecordingState(status, recording.stateOf(rootId)) : status;
  }

  async record(rootId: string, rootPath: string): Promise<RecordTracesResult> {
    return (await activeTraceRecording()?.record(rootId, rootPath)) ?? { started: false, reason: "failed-to-start" };
  }

  /** Ends the root's recording (its task is terminated); true when one was running. */
  stop(rootId: string): boolean {
    return activeTraceRecording()?.stop(rootId) ?? false;
  }

  dispose(): void {
    this.unsubscribe?.();
  }
}
