import { describe, expect, it, vi } from 'vitest';
import type { Env } from '../../../env';
import { executionContainer, namedContainer } from './executionContainer';

function namespace() {
  const fetch = vi.fn(async (_input: string | Request, _init?: RequestInit) => new Response());
  const idFromName = vi.fn((name: string) => name);
  const binding = { get: () => ({ fetch }), idFromName } as unknown as DurableObjectNamespace;
  return { binding, fetch, idFromName };
}

describe('operator-selected task container routing', () => {
  it.each([[7056, 'wc-task:7056:exec:123'], [7057, 'exec:123']])('routes trusted task %i', async (task, name) => {
    const { binding, fetch, idFromName } = namespace();
    const env = { SANDBOX_EGRESS_TASKS: '7056', SANDBOX_EGRESS_TASK_TENANT: '1' } as Env;
    const req = new Request('https://agent-container/__preview__/health', {
      headers: { 'x-bf-internal-execution-id': '456', 'x-bf-internal-container-name': 'exec:456' },
    });
    await executionContainer(env, binding, 123, Number(task)).fetch(req);
    expect(idFromName).toHaveBeenCalledWith(name);
    const forwarded = fetch.mock.calls[0]![0] as Request;
    expect(forwarded.headers.get('x-bf-internal-execution-id')).toBe('123');
    expect(forwarded.headers.get('x-bf-internal-container-name')).toBe(name);
  });

  it('can retry a failed namespace resolution without forwarding the failed request', async () => {
    const { binding, fetch, idFromName } = namespace();
    idFromName.mockImplementationOnce(() => { throw new Error('namespace temporarily unavailable'); });
    const target = executionContainer({} as Env, binding, 123);
    await expect(target.fetch('https://agent-container/health')).rejects.toThrow('temporarily unavailable');
    expect(fetch).not.toHaveBeenCalled();
    await target.fetch('https://agent-container/health');
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('removes execution hints from other named container requests', async () => {
    const { binding, fetch } = namespace();
    await namedContainer(binding, 'managed-host:8').fetch('https://agent-container/health', {
      headers: { 'x-bf-internal-execution-id': '123' },
    });
    const headers = new Headers(fetch.mock.calls[0]![1]?.headers);
    expect(headers.get('x-bf-internal-container-name')).toBe('managed-host:8');
    expect(headers.has('x-bf-internal-execution-id')).toBe(false);
  });
});
