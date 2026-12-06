import { describe, expect, it, vi } from 'vitest';
import { PREVIEW_CONTROL_STOP_PATH } from '../runtime/previewSessions';
import { managedAgentHostContainerRuntime, managedHostNamespace } from './managedAgentHostRuntime';

function namespace(status = 200) {
  const fetch = vi.fn(async (_input: unknown, _init?: unknown) => new Response('ok', { status }));
  const idFromName = vi.fn((name: string) => ({ name }));
  return { ns: { get: () => ({ fetch }), idFromName } as never, fetch, idFromName };
}

describe('managed host container class', () => {
  it('regression: provisioning starts the host on MANAGED_AGENT_HOST_CONTAINER, not the run sandbox', async () => {
    const managed = namespace();
    const legacy = namespace();
    const runtime = managedAgentHostContainerRuntime({ MANAGED_AGENT_HOST_CONTAINER: managed.ns, AGENT_CONTAINER: legacy.ns });
    await expect(runtime.start({ requestId: 4, tenantId: 7, region: 'us-east' })).resolves.toEqual({ ok: true });
    expect(managed.idFromName).toHaveBeenCalledWith('managed-host:4');
    expect(managed.fetch).toHaveBeenCalledTimes(1);
  });

  it('regression: a host that started on the run-sandbox class is retired there when it re-provisions', async () => {
    const managed = namespace();
    const legacy = namespace();
    const runtime = managedAgentHostContainerRuntime({ MANAGED_AGENT_HOST_CONTAINER: managed.ns, AGENT_CONTAINER: legacy.ns });
    await runtime.start({ requestId: 4, tenantId: 7, region: 'us-east' });
    const req = legacy.fetch.mock.calls[0]![0] as Request;
    expect(new URL(req.url).pathname).toBe(PREVIEW_CONTROL_STOP_PATH);
  });

  it('stops the instance on both classes', async () => {
    const managed = namespace();
    const legacy = namespace();
    const runtime = managedAgentHostContainerRuntime({ MANAGED_AGENT_HOST_CONTAINER: managed.ns, AGENT_CONTAINER: legacy.ns });
    await runtime.stop({ requestId: 4 });
    expect(managed.fetch).toHaveBeenCalledTimes(1);
    expect(legacy.fetch).toHaveBeenCalledTimes(1);
  });

  it('falls back to AGENT_CONTAINER when the new binding is absent', () => {
    const legacy = namespace();
    expect(managedHostNamespace({ AGENT_CONTAINER: legacy.ns })).toBe(legacy.ns);
  });
});
