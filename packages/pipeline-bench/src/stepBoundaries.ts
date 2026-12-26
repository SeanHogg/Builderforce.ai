/**
 * How a run crossed from one step to the next, read off its spans. A durable store is handed a checkpoint at every step, so its run
 * leaves the kernel: `settle`, then a new `kernel`. A store that keeps nothing (`RunStore.durable: false`) has nothing to checkpoint, so
 * its run crosses inside ONE kernel loop. The two are different on purpose. The compared path leaves the durable crossing out
 * ({@link stepCheckpointSpans}), and `stepBoundaryFindings` (`consistency.ts`) holds each surface to the crossing its own store calls for.
 */

import { isModelSpan, operationScopeOf, type WorkflowMetric } from "@builderforce/agent-run";

/** One run's step boundaries (the owner run, or one sub-agent). */
export interface StepBoundaries {
  child: boolean;
  /** What the run's own closed settle spans say of its store (counter `durable`). Absent ⇒ none says (an older recording). */
  durable?: boolean;
  /** Steps entered with no settle since the step before: right inside one kernel loop, a lost checkpoint on a durable store. */
  unsettled: number;
  /** Times the run settled and opened a new kernel in the same invocation: right for a durable store, wrong for one that keeps nothing. */
  reopened: number;
  /**
   * Times the run settled and opened a new kernel with no model request since the kernel before: a checkpoint of no step, wrong for any
   * store. A run interrupted before its request (an eviction: a failed settle) and re-armed in a new invocation is not one. The
   * crossing marked may be the step's own: an extra one placed after the step's request has that request behind it. Not seen: an extra
   * one between two requests of ONE step (a retry on another model), since each side has a request.
   */
  idle: number;
}

interface Crossing { settle: number; kernel: number; restarted: boolean; idle: boolean }

interface Lane extends StepBoundaries {
  crossings: Crossing[];
  /** The settle no kernel has followed yet, whether it closed failed, and whether a new invocation (`start`) followed it. */
  open?: { settle: number; failed: boolean; restarted: boolean };
  /** A settle and a new kernel came since the last kernel operation. */
  settled: boolean;
  /** The model was asked since the kernel last opened, answered or not. What a step does before its request, or a tool call after it, is not enough. */
  asked: boolean;
  /** The highest step a turn's kernel operation ran at. */
  step?: number;
}

/** A span's identity: its opening and closing copies share it, and a sub-agent numbered by its own process never shares its owner's. */
export const spanKey = (m: Pick<WorkflowMetric, "runId" | "id">): string => `${m.runId ?? ""}:${m.id}`;

/** Every run's lane. `ordered` holds each span once, in opening order (`orderedSpans`); `metrics` also holds their closed copies. */
function lanesOf(ordered: readonly WorkflowMetric[], metrics: readonly WorkflowMetric[]): Map<string | undefined, Lane> {
  const lanes = new Map<string | undefined, Lane>();
  // Read off the closed copies, like the durability below: an opening copy is still `running`.
  const failedSettles = new Set(metrics.filter((m) => m.stage === "settle" && !m.operation && m.status === "failed").map(spanKey));
  ordered.forEach((m, i) => {
    let lane = lanes.get(m.runId);
    if (!lane) lanes.set(m.runId, lane = { child: Boolean(m.depth || m.parentRunId), unsettled: 0, reopened: 0, idle: 0, crossings: [], settled: false, asked: false });
    if (isModelSpan(m.operation)) lane.asked = true;
    // An operation of the RUN (the closing synthesis) runs after the loop, on the step count the loop left: it enters no step.
    if (m.stage === "kernel" && m.operation && operationScopeOf(m.stage, m.operation) !== "run") {
      if (lane.step !== undefined && m.step > lane.step && !lane.settled) lane.unsettled += 1;
      lane.step = Math.max(lane.step ?? m.step, m.step);
      lane.settled = false;
    } else if (m.operation) {
      return;
    } else if (m.stage === "settle") {
      lane.open = { settle: i, failed: failedSettles.has(spanKey(m)), restarted: false };
    } else if (m.stage === "start" && lane.open) {
      lane.open.restarted = true;
    } else if (m.stage === "kernel" && lane.open) {
      const { settle, failed, restarted } = lane.open;
      const idle = !lane.asked && !(failed && restarted);
      lane.crossings.push({ settle, kernel: i, restarted, idle });
      if (!restarted) lane.reopened += 1;
      if (idle) lane.idle += 1;
      lane.settled = true;
      lane.asked = false;
      delete lane.open;
    }
  });
  // Read off the CLOSED settle spans: an opening copy carries no counters. Any `durable: 0` decides.
  for (const m of metrics) {
    const says = m.stage === "settle" && !m.operation ? m.counters?.durable : undefined;
    const lane = says === undefined ? undefined : lanes.get(m.runId);
    if (lane) lane.durable = says !== 0 && lane.durable !== false;
  }
  return lanes;
}

/** Every run's step boundaries, the owner's and each sub-agent's. */
export function stepBoundaries(ordered: readonly WorkflowMetric[], metrics: readonly WorkflowMetric[]): StepBoundaries[] {
  return [...lanesOf(ordered, metrics).values()].map(({ child, durable, unsettled, reopened, idle }) => ({ child, unsettled, reopened, idle, ...(durable === undefined ? {} : { durable }) }));
}

/**
 * The positions in `ordered` of the step checkpoints' own spans: a mid-run `settle` and the `kernel` that reopens after it. Only for a
 * run whose store states its durability, since only that run is judged by its boundaries instead. A store that keeps nothing and
 * re-enters through a new invocation (a resumed pause) did not checkpoint a step, so its spans stay on the path. So do those of an
 * idle crossing ({@link StepBoundaries.idle}): with no model request since the one before, there was no step to checkpoint.
 */
export function stepCheckpointSpans(ordered: readonly WorkflowMetric[], metrics: readonly WorkflowMetric[]): Set<number> {
  const spans = new Set<number>();
  for (const lane of lanesOf(ordered, metrics).values()) {
    if (lane.durable === undefined) continue;
    for (const { settle, kernel, restarted, idle } of lane.crossings) if (!idle && (lane.durable || !restarted)) spans.add(settle).add(kernel);
  }
  return spans;
}
