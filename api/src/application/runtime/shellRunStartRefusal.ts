/**
 * The dispatch-time container-minutes check: a cloud run that will need a shell, in a workspace whose
 * container minutes are used and whose credits cannot cover more, is refused BEFORE it starts, so the
 * person sees the plan-limit wall at once instead of a run that quietly has no shell. The durable
 * runner asks the same question at prep (`RunSandboxHost.prepare`) as the backstop for a run whose
 * minutes ran out in between; both go through `sandbox/containerShellGate`.
 *
 * The message LEADS with the code, exactly as the runner's refusal does, so the failed run reads as a
 * plan limit everywhere (`classifyRunFailure` -> `quota_exhausted`; the run's failure line offers the wall).
 */
import type { Env } from '../../env';
import type { Db } from '../../infrastructure/database/connection';
import type { CloudSurface } from './cloudDispatch';
import { containerShellRefusal, needsContainerShell, SHELL_MINUTES_EXHAUSTED_MESSAGE } from './sandbox/containerShellGate';
import type { CloudStartRefusal } from './dispatchAdmission';

interface ShellRunStartArgs {
  tenantId: number;
  executionId: number;
  /** Where the agent asked the run to execute; an Actions run has its own runner and draws no container. */
  surface: CloudSurface;
  title: string;
  description: string | null;
  payload: string | undefined;
}

/** The refusal for a run that needs a shell with no container minutes left, or null (admit). */
export async function shellRunStartRefusal(env: Env, db: Db, args: ShellRunStartArgs): Promise<CloudStartRefusal | null> {
  const needed = needsContainerShell({
    executor: args.surface === 'github_actions' ? 'github_actions' : 'durable',
    containerBound: !!env.AGENT_CONTAINER,
    title: args.title, description: args.description, payload: args.payload,
  });
  if (!needed) return null;
  const planLimit = await containerShellRefusal(db, env, { tenantId: args.tenantId, executionId: args.executionId });
  if (!planLimit) return null;
  return { reason: 'container_minutes_exhausted', message: `${planLimit.code}: ${SHELL_MINUTES_EXHAUSTED_MESSAGE}`, planLimit };
}
