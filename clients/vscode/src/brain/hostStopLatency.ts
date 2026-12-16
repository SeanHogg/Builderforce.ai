/**
 * The Brain run host's Stop latency: press → the run AND its sub-agent tree settled, as the `finish.user_stop` span
 * (`stopLatency.ts`). The span is written into the run's own cell, relayed to the panels, and saved into the chat the run lives
 * in (a sub-agent's: its owner's). Split out so `brainRunHost.ts` stays the run lifecycle.
 */
import { runWorkflowSink, savedChatOf, workflowMetricRow, type BrainRunPersistence } from "@seanhogg/builderforce-brain-embedded";
import { createStopLatency, type StopLatency } from "../run/stopLatency";
import type { RunRelay } from "../run/runRelay";
import type { ChildRuns } from "../child/childRuns";
import { hostLog } from "../host/hostLog";
import { messageOf } from "../shared/messageOf";

export interface HostStopLatencyDeps {
  /** The run's tree is still busy: the run, a start still pending, or a live sub-agent below it. */
  busy(key: number): boolean;
  /** The key's host setup is still in flight: its cell changes ride the run's first live frame, so they are not relayed here. */
  opening(key: number): boolean;
  relay: Pick<RunRelay, "sync">;
  registry: Pick<ChildRuns, "lineageOf">;
  persistence: BrainRunPersistence;
}

export function createHostStopLatency(deps: HostStopLatencyDeps): StopLatency {
  return createStopLatency({
    busy: deps.busy,
    sink: key => ({
      workflow(metric) {
        runWorkflowSink(key).workflow?.(metric);
        if (metric.status === "running") return;
        // A grandchild can settle after the root released its relay subscription and saved its history.
        if (!deps.opening(key)) deps.relay.sync(key);
        if (!metric.runId) return;
        const row = workflowMetricRow(metric.runId, [metric]);
        const chatId = savedChatOf(key, deps.registry.lineageOf(key));
        if (row) return deps.persistence.sendMessages(chatId, [row]).then(() => undefined)
          .catch(error => hostLog(`[workflow] could not save Stop latency: ${messageOf(error)}`));
      },
    }),
  });
}
