/**
 * The HOST's timed steps of a run — its setup before `startRun` (policy gates, directives, grounding, identity bind,
 * tool catalog, model setup), the gated start's journal and change set, a local agent's turn — measured into the
 * run key's cell (`runWorkflowSink`), so they sit on the same execution path as the kernel's stages and reach the
 * panel with them. Each operation's stage is the protocol's (`WORKFLOW_OPERATIONS`), never chosen here.
 *
 * No `vscode` import: tested directly.
 */

import { WORKFLOW_OPERATIONS, measureWorkflow, type WorkflowOperation, type WorkflowScope } from "@builderforce/agent-run";
import { runWorkflowSink } from "@seanhogg/builderforce-brain-embedded";
import { HOST_ENTRY_POINT } from "./runExecutor";

export type HostMeasure = <T>(operation: WorkflowOperation, action: () => Promise<T> | T, counters?: (value: T) => Record<string, number>) => Promise<T>;

/** A measurer of one run's host steps, on run key `key`. The scope names the run (and its executor / parent when known). */
export function hostWorkflow(key: number, scope: Omit<WorkflowScope, "operation" | "step" | "entryPoint">): HostMeasure {
  const sink = runWorkflowSink(key);
  return (operation, action, counters) =>
    measureWorkflow(sink, { ...scope, entryPoint: HOST_ENTRY_POINT, step: 0, operation }, WORKFLOW_OPERATIONS[operation], action, undefined, undefined, counters);
}
