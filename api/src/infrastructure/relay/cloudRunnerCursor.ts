import type { AgentExecParams } from '@builderforce/agent-tools';
import type { ShipPolicy } from '@builderforce/agent-tools/run-guards';
import type { LimbicState } from '@seanhogg/builderforce-memory-engine/limbic';
import type { CloudLoopState } from '../../application/runtime/cloudAgentEngine';
import type { RunSandboxKind } from '../../application/runtime/sandbox/runSandboxHost';
import type { SandboxOpenWait } from '../../application/runtime/sandbox/sandboxOpenWait';
import type { ResolvedArtifacts } from '../../domain/shared/types';

/** The body of `POST /start`: everything the run needs that is not derived on a tick. */
export interface StartBody {
  executionId: number;
  tenantId: number;
  projectId: number;
  taskId: number;
  taskTitle: string;
  taskDescription: string | null;
  cloudAgentRef?: string;
  agentLabel: string;
  /** JSON execution payload — parsed for `model`. */
  payload?: string;
  artifacts?: ResolvedArtifacts;
}

export type Stage = 'prep' | 'loop';

/** The run's persisted state between alarm ticks (the alarm-cursor payload). */
export interface Cursor extends StartBody {
  stage: Stage;
  model?: string;
  systemPrompt?: string;
  userContent?: string;
  loop?: CloudLoopState;
  /** V3 (limbic) only — the evolving affective state injected per tick via the
   *  loop's dynamicSystem seam, plus the personality setpoints it relaxes toward.
   *  Plain JSON (Record<string,number>) so it survives DO cursor persistence. */
  limbic?: boolean;
  limbicState?: LimbicState;
  limbicSetpoints?: LimbicState;
  /** Execution levers compiled from the agent's/personas' personality (resolved on
   *  the prep tick, reused every loop tick so personality applies across DO ticks). */
  execParams?: AgentExecParams;
  /** The run's sandbox (decided on the prep tick): the shell and working tree. */
  sandbox?: RunSandboxKind;
  /** When the loop started waiting for its Actions runner to poll. */
  sandboxWaitSince?: number;
  /** The prep tick found the container pool full: when that began and how often it has been retried. */
  sandboxOpenWait?: SandboxOpenWait;
  /** The run's ship policy (PRD 48), mapped from the project's settings on the prep tick and
   *  enforced on every loop tick — plain JSON, so it survives cursor persistence. */
  shipPolicy?: ShipPolicy;
  /** The bound repository's `.builderforce/standards.md`, read on the prep tick (`prepareCloudRun`): the owner run's standards
   *  seam and its sub-agents' render it in place of the registry's text on every tick. Absent ⇒ the registry's. */
  standardsOverride?: string;
}

/** What the run's sandbox host needs to know about the run. */
export function sandboxRunOf(cursor: Cursor) {
  return {
    executionId: cursor.executionId, tenantId: cursor.tenantId, projectId: cursor.projectId, taskId: cursor.taskId,
    ...(cursor.cloudAgentRef ? { cloudAgentRef: cursor.cloudAgentRef } : {}),
    // What the prep tick reads to decide whether this run needs a shell (and so a container).
    taskTitle: cursor.taskTitle, taskDescription: cursor.taskDescription, payload: cursor.payload,
  };
}
