import type { Db } from '../database/connection';
import type { executions } from '../database/schema';

/** The only execution-row columns the runner stamps itself; `status` is never one (it lands through ExecutionRepository). */
export type ExecutionStamp = Pick<Partial<typeof executions.$inferInsert>, 'payload' | 'updatedAt'>;
import { prepareCloudRun } from '../../application/runtime/cloudPrepare';
import { initialCloudLimbicState, recordLimbicState } from '../../application/runtime/cloudLimbic';
import { loadPersonaSetpoints } from '../../application/artifact/capabilityContext';
import { parseExecutor, withRunSandbox } from '../../application/runtime/cloudDispatch';
import { childBrief, parseCloudChild } from '../../application/runtime/cloudChildRuns';
import type { RuntimeService } from '../../application/runtime/RuntimeService';
import type { RunSandboxHost } from '../../application/runtime/sandbox/runSandboxHost';
import { ExecutionStatus } from '../../domain/shared/types';
import type { Env } from '../../env';
import type { AlarmCursor } from './alarmCursor';
import { sandboxRunOf, type Cursor } from './cloudRunnerCursor';

/** What the prep tick needs from the DO that owns the run. */
export interface PrepTickContext {
  env: Env;
  db: Db;
  runtimeService: RuntimeService;
  sandboxHost: RunSandboxHost;
  cursors: AlarmCursor<Cursor>;
  patchExecution(
    run: { executionId: number; tenantId: number },
    set: ExecutionStamp,
    operation: string,
    logMessage: string,
  ): Promise<void>;
  /** End the run: release its sandbox, settle lineage, drop the cursor and alarm. */
  cleanup(executionId?: number): Promise<void>;
}

/**
 * The run's first tick: open its sandbox (whether it has a shell decides its tools and its
 * prompt), compile the prompt and personality levers, seed the limbic state, then move the
 * cursor on to the `loop` stage. A full container pool defers this tick; a refused sandbox
 * fails the run.
 */
export async function runPrepTick(cursor: Cursor, ctx: PrepTickContext): Promise<void> {
  const { env, db, cursors } = ctx;
  // The sandbox first: whether the run has a shell decides its tools and its prompt.
  const prepared = await ctx.sandboxHost.prepare(sandboxRunOf(cursor), parseExecutor(cursor.payload) === 'github_actions' ? 'github_actions' : 'durable', cursor.sandboxOpenWait);
  if ('wait' in prepared) {
    // Every container is in use: stay on the prep stage and retry on a later tick (the wait rides the cursor).
    cursor.sandboxOpenWait = prepared.wait;
    await cursors.save(cursor);
    await cursors.arm(prepared.delayMs);
    return;
  }
  if ('refused' in prepared) {
    const { code, error } = prepared.refused;
    await ctx.runtimeService.update(cursor.executionId, {
      status: ExecutionStatus.FAILED, errorMessage: `${code}: ${error}`,
    });
    await ctx.cleanup(cursor.executionId);
    return;
  }
  cursor.sandboxOpenWait = undefined;
  cursor.sandbox = prepared.kind;
  // Stamped on the row too, so run history and diagnostics can say whether this run
  // could build and test what it wrote.
  cursor.payload = withRunSandbox(cursor.payload, cursor.sandbox ?? 'none');
  await ctx.patchExecution(cursor, { payload: cursor.payload }, 'alarm', '[cloud-runner] sandbox stamp failed');
  const { systemPrompt, userContent, execParams, agentPsychometric, shipPolicy, standardsOverride } = await prepareCloudRun(
    env, db, cursor.executionId,
    { id: cursor.taskId, title: cursor.taskTitle, description: cursor.taskDescription },
    cursor.tenantId, cursor.projectId, cursor.agentLabel, cursor.model, cursor.artifacts, cursor.cloudAgentRef, cursor.payload,
    { shell: !!cursor.sandbox },
  );
  cursor.systemPrompt = systemPrompt;
  cursor.userContent = userContent;
  // The project's ship policy, read once here with the prompt that states it, enforced every tick.
  cursor.shipPolicy = shipPolicy;
  // The repository's own standards text, read with the workspace: the owner seam renders it every tick (`cloudRunHost`).
  cursor.standardsOverride = standardsOverride;
  // A sub-agent runs the same prompt as its owner with the sub-agent brief in front,
  // and its task as the first turn.
  const child = parseCloudChild(cursor.payload);
  if (child) Object.assign(cursor, childBrief(child, systemPrompt, standardsOverride));
  // Persona/agent personality exec levers — persisted so every loop tick applies
  // the same temperature (personality must hold across DO ticks, not just tick 1).
  cursor.execParams = execParams;
  // The current engine (V3) ALWAYS runs the limbic layer: seed the affective
  // state from the personality setpoints + the task. It's injected per-tick via
  // the loop's dynamicSystem seam (NOT baked into systemPrompt) and EVOLVES
  // across ticks. The agent's OWN personality contributes a setpoint too.
  cursor.limbic = true;
  cursor.limbicSetpoints = await loadPersonaSetpoints(env, db, cursor.artifacts?.personas ?? [], agentPsychometric);
  cursor.limbicState = initialCloudLimbicState(
    { title: cursor.taskTitle, description: cursor.taskDescription },
    cursor.limbicSetpoints,
  );
  await recordLimbicState(
    db,
    { tenantId: cursor.tenantId, cloudAgentRef: cursor.cloudAgentRef, executionId: cursor.executionId },
    cursor.limbicState,
  );
  cursor.stage = 'loop';
  await cursors.saveAndArm(cursor);
}
