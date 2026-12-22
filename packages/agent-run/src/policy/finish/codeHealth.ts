/**
 * The finish policy's ONE route to the end-of-run code-health fix turn.
 *
 * A surface binds `FinishPorts.codeHealth` with the code-health STOP signature (structurally the shape run-delta's
 * `createCodeHealthStop` returns; agent-run never imports run-delta). The finish policy owns the mapping from the run's state
 * to that input - the written paths, the rounds already spent, the run's own request - so no surface re-derives it.
 *
 * No `node:*` imports, no DOM: this file is compiled into the Worker, the browser and Node.
 */

import { measureWorkflow, workflowScope } from "../../telemetry/workflowMetrics.js";
import type { PolicyContext } from "../hooks.js";

/** What the fix-turn stop is asked: the run's changed files, the rounds spent and the request that started the run. */
export interface CodeHealthStopInput {
  codeChanged: boolean;
  touchedFiles: readonly string[];
  roundsSpent?: number;
  /** The run's original request text. */
  task?: string;
}

/** The code-health stop: a bounded repair prompt for new findings in the touched files, or null. */
export type CodeHealthPort = (input: CodeHealthStopInput) => Promise<string | null>;

/** The finish policy's own cap on fix turns: once spent, the port is no longer asked, whatever it would answer. */
export const MAX_CODE_HEALTH_ROUNDS = 4;

/** Ask the code-health port about this run; a prompt that comes back spends one round (`finish.codeHealthRounds`). */
export async function askCodeHealth(
  port: CodeHealthPort | undefined,
  ctx: PolicyContext,
  touchedFiles: readonly string[],
): Promise<string | null> {
  if (!port) return null;
  const roundsSpent = ctx.state.finish.codeHealthRounds ?? 0;
  if (roundsSpent >= MAX_CODE_HEALTH_ROUNDS) return null;
  const scope = { ...workflowScope(ctx, ctx.step), operation: "code_health" as const };
  const prompt = await measureWorkflow(ctx.ports.events, scope, "finish", () => port({
    codeChanged: touchedFiles.length > 0,
    touchedFiles,
    roundsSpent,
    task: ctx.task.request ?? ctx.task.prompt,
  }), reply => reply ? "blocked" : "completed", undefined, reply => ({
    touchedFiles: touchedFiles.length, roundsSpent, repairRequested: Number(Boolean(reply)),
  }));
  if (prompt) ctx.state.finish = { ...ctx.state.finish, codeHealthRounds: roundsSpent + 1 };
  return prompt;
}
