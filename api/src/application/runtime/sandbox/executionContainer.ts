import { taskIdForRolloutExecution } from './executionRolloutTask';
import type { Env } from '../../../env';
import { buildDatabase } from '../../../infrastructure/database/connection';
import { executionRolloutIds, executionSelected } from './executionRollout';

type ContainerFetch = (input: string | Request, init?: RequestInit) => Promise<Response>;

/** Replace identity hints at the trusted Worker boundary, including requests forwarded from a browser. */
function fetchNamedContainer(ns: DurableObjectNamespace, name: string, executionId?: number): ContainerFetch {
  const stub = ns.get(ns.idFromName(name));
  return (input, init) => {
    const headers = new Headers(init?.headers ?? (typeof input === 'string' ? undefined : input.headers));
    headers.set('x-bf-internal-container-name', name);
    headers.delete('x-bf-internal-execution-id');
    if (executionId !== undefined) headers.set('x-bf-internal-execution-id', String(executionId));
    return typeof input === 'string'
      ? stub.fetch(input, { ...init, headers })
      : stub.fetch(new Request(input, { ...init, headers }));
  };
}

export function namedContainer(ns: DurableObjectNamespace, name: string) {
  return { fetch: fetchNamedContainer(ns, name) };
}

/** Only the run's database record (or its trusted runner context) can select a task's isolated instance. */
export function executionContainer(env: Env, ns: DurableObjectNamespace, executionId: number, trustedTaskId?: number) {
  const setting = env.SANDBOX_EGRESS_TASKS;
  async function resolveTarget() {
    let name = `exec:${executionId}`;
    if (executionRolloutIds(setting).length) {
      const tenantId = Number(env.SANDBOX_EGRESS_TASK_TENANT);
      if (!Number.isSafeInteger(tenantId) || tenantId < 1) throw new Error('Task rollout requires a tenant');
      const taskId = trustedTaskId ?? await taskIdForRolloutExecution(buildDatabase(env), executionId, { tenantId });
      if (executionSelected(setting, taskId ?? undefined)) name = `wc-task:${taskId}:exec:${executionId}`;
    }
    return fetchNamedContainer(ns, name, executionId);
  }
  let target: Promise<ContainerFetch> | undefined;
  return {
    async fetch(input: string | Request, init?: RequestInit) {
      target ??= resolveTarget().catch((error: unknown) => {
        target = undefined;
        throw error;
      });
      return (await target)(input, init);
    },
  };
}
