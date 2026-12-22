import type { Context } from 'hono';
import type { HonoEnv } from '../../env';
import type { HostIdentity } from '../../application/agentHost/hostTelemetryIngest';

export interface HostAuthDeps<E extends HonoEnv> {
  verifyAgentHostApiKey: (c: Context<E>, id: number, key?: string) => Promise<{ tenantId: number | string } | null | undefined>;
  extractAgentHostKey: (c: Context<E>) => string | undefined;
}

export function hostAuthenticator<E extends HonoEnv>(deps: HostAuthDeps<E>) {
  return async (c: Context<E>): Promise<HostIdentity | null> => {
    const agentHostId = Number(c.req.param('id'));
    const agentHost = await deps.verifyAgentHostApiKey(c, agentHostId, deps.extractAgentHostKey(c));
    return agentHost ? { tenantId: Number(agentHost.tenantId), agentHostId } : null;
  };
}
