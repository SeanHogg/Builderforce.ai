import { afterEach, describe, expect, it, vi } from 'vitest';
import { createHostApiClient } from './hostApiClient';

const identity = { agentHostId: 5, apiKey: 'k-secret' };

function client(opts: { who?: typeof identity | null; env?: unknown } = {}) {
  const reportError = vi.fn();
  const api = createHostApiClient({
    env: opts.env ?? { SELF_URL: 'https://self.test' },
    identity: () => (opts.who === undefined ? identity : opts.who),
    reportError,
  });
  return { api, reportError };
}

afterEach(() => vi.unstubAllGlobals());

describe('createHostApiClient', () => {
  it('regression: call() POSTs the body to this host\'s endpoint as the host', async () => {
    const fetchMock = vi.fn(async () => new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', fetchMock);

    await client().api.call('/tool-audit', { events: [1] }, 'persistBatch');

    expect(fetchMock).toHaveBeenCalledWith('https://self.test/api/agent-hosts/5/tool-audit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer k-secret' },
      body: JSON.stringify({ events: [1] }),
    });
  });

  it('falls back to the production API when no SELF_URL is bound', async () => {
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => new Response(null));
    vi.stubGlobal('fetch', fetchMock);

    await client({ env: {} }).api.call('/presence', { connected: true }, 'presenceAttach');

    expect(fetchMock.mock.calls[0]![0]).toBe('https://api.builderforce.ai/api/agent-hosts/5/presence');
  });

  it('sends nothing before the host has an identity', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const { api } = client({ who: null });

    await api.call('/presence', {}, 'presenceAttach');
    await api.forwardRemoteResult({ fromAgentHostId: 9 });

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('reports a failed write under the caller\'s operation instead of throwing', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('network'); }));
    const { api, reportError } = client();

    await api.call('/messages', {}, 'persistBatch');

    expect(reportError).toHaveBeenCalledWith(expect.any(Error), { operation: 'persistBatch' });
  });

  it('forwards a remote.result to the SOURCE host, stamped with this host as the sender', async () => {
    const fetchMock = vi.fn(async () => new Response(null));
    vi.stubGlobal('fetch', fetchMock);

    await client().api.forwardRemoteResult({ taskCorrelationId: 't1', fromAgentHostId: 9, result: 'done', status: 'ok', error: null });

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, { body: string; headers: Record<string, string> }];
    expect(url).toBe('https://self.test/api/agent-hosts/9/relay-result');
    expect(init.headers.Authorization).toBe('Bearer k-secret');
    expect(JSON.parse(init.body)).toEqual({ type: 'remote.result', taskCorrelationId: 't1', fromAgentHostId: 5, result: 'done', status: 'ok', error: null });
  });

  it('drops a remote.result that names no source host', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    await client().api.forwardRemoteResult({ result: 'orphan' });

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('reports a failed forward under persistRemoteResult', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('boom'); }));
    const { api, reportError } = client();

    await api.forwardRemoteResult({ fromAgentHostId: 9 });

    expect(reportError).toHaveBeenCalledWith(expect.any(Error), { operation: 'persistRemoteResult' });
  });
});
