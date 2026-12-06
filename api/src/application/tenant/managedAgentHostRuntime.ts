import { namedContainer } from '../runtime/sandbox/executionContainer';
/**
 * Cloudflare container adapter for managed AgentHost provisioning.
 *
 * A managed host runs on `MANAGED_AGENT_HOST_CONTAINER` (ManagedAgentHostContainerDO:
 * `instance_type = "basic"`, idle sleep). The start (GET /health, same probe as cloud
 * dispatch) and stop (`PREVIEW_CONTROL_STOP_PATH`) seams are the run sandbox's. One
 * Durable Object per hosting request (`idFromName('managed-host:<requestId>')`) — not a
 * third runtime, and not a fake host.
 *
 * Hosts provisioned before that class existed live on the `AGENT_CONTAINER` namespace under
 * the same instance name. Their next start lands on the new class (a fresh instance there,
 * which is the re-provision) and retires the old instance; `stop` reaches both. A
 * deployment without the new binding keeps provisioning on `AGENT_CONTAINER`.
 */
import { probeContainerHealth } from '../runtime/cloudDispatch';
import { PREVIEW_CONTROL_STOP_PATH } from '../runtime/previewSessions';
import { reportCaughtError } from '../observability/caughtErrorReporter';
import type { Env } from '../../env';

export function managedHostInstanceName(requestId: number): string {
  return `managed-host:${requestId}`;
}

export interface ManagedAgentHostRuntime {
  start(input: { requestId: number; tenantId: number; region: string }): Promise<
    { ok: true } | { ok: false; reason: string }
  >;
  stop(input: { requestId: number }): Promise<void>;
}

type RuntimeEnv = Pick<Env, 'AGENT_CONTAINER'> & Pick<Partial<Env>, 'MANAGED_AGENT_HOST_CONTAINER'>;

/** The namespace a managed host runs on: its own class when bound, else the legacy run-sandbox one. */
export function managedHostNamespace(env: RuntimeEnv): DurableObjectNamespace | undefined {
  return env.MANAGED_AGENT_HOST_CONTAINER ?? env.AGENT_CONTAINER;
}

export function managedAgentHostContainerRuntime(env: RuntimeEnv): ManagedAgentHostRuntime {
  const stopInstance = async (ns: DurableObjectNamespace, requestId: number): Promise<void> => {
    const stub = namedContainer(ns, managedHostInstanceName(requestId));
    await stub.fetch(new Request(`https://agent-container${PREVIEW_CONTROL_STOP_PATH}`, { method: 'POST' }));
  };
  return {
    async start({ requestId }) {
      const ns = managedHostNamespace(env);
      if (!ns) {
        return {
          ok: false,
          reason: `${env.MANAGED_AGENT_HOST_CONTAINER ? 'MANAGED_AGENT_HOST_CONTAINER' : 'AGENT_CONTAINER'} binding is not configured`,
        };
      }
      try {
        const stub = namedContainer(ns, managedHostInstanceName(requestId));
        const healthy = await probeContainerHealth(stub);
        if (!healthy) return { ok: false, reason: 'managed host container health check failed' };
        // Re-provision: a host that started on the run-sandbox class leaves it for the new one.
        if (env.MANAGED_AGENT_HOST_CONTAINER && env.AGENT_CONTAINER) {
          await stopInstance(env.AGENT_CONTAINER, requestId).catch((error: unknown) => {
            reportCaughtError(error, {
              source: 'application/tenant/managedAgentHostRuntime.ts',
              operation: 'start.retireLegacyInstance',
              context: { requestId },
              level: 'warning',
            });
          });
        }
        return { ok: true };
      } catch (error) {
        reportCaughtError(error, {
          source: 'application/tenant/managedAgentHostRuntime.ts',
          operation: 'start',
          context: { requestId },
        });
        return { ok: false, reason: error instanceof Error ? error.message : 'container start failed' };
      }
    },
    async stop({ requestId }) {
      const namespaces = [...new Set([env.MANAGED_AGENT_HOST_CONTAINER, env.AGENT_CONTAINER].filter(
        (ns): ns is DurableObjectNamespace => Boolean(ns),
      ))];
      for (const ns of namespaces) {
        try {
          await stopInstance(ns, requestId);
        } catch (error) {
          reportCaughtError(error, {
            source: 'application/tenant/managedAgentHostRuntime.ts',
            operation: 'stop',
            context: { requestId },
            level: 'warning',
          });
        }
      }
    },
  };
}
