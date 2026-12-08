import { describe, expect, it, vi } from 'vitest';

const reportCaughtError = vi.fn();
vi.mock('../observability/caughtErrorReporter', () => ({ reportCaughtError: (...a: unknown[]) => reportCaughtError(...a) }));

import { rotationWasCut, stampFailoverDisabled } from './proxyFailoverDisabled';
import type { ProxyResult } from './proxyTypes';

const failed = (body: string, status = 429) => ({
  response: new Response(body, { status, headers: { 'content-type': 'application/json', 'content-length': String(body.length) } }),
}) as unknown as ProxyResult;

describe('rotationWasCut', () => {
  it('is true only when a multi-account chain was shortened', () => {
    expect(rotationWasCut(3, 1)).toBe(true);
    expect(rotationWasCut(1, 1)).toBe(false);
    expect(rotationWasCut(0, 0)).toBe(false);
    expect(rotationWasCut(3, 3)).toBe(false);
  });
});

describe('stampFailoverDisabled', () => {
  it('regression: a cut byo_pool failure carries FAILOVER_DISABLED / auto_select_off, keeping status and details', async () => {
    const out = await stampFailoverDisabled(failed(JSON.stringify({ error: { message: 'busy', code: 429, type: 'rate_limit_error', details: { failovers: [] } } })));
    const body = await out.response.json() as { error: Record<string, unknown> };
    expect(out.response.status).toBe(429);
    expect(body.error).toMatchObject({ code: 'FAILOVER_DISABLED', reason: 'auto_select_off', message: 'busy', type: 'rate_limit_error', details: { failovers: [] } });
  });

  it('leaves a success untouched', async () => {
    const ok = { response: new Response('{}', { status: 200 }) } as unknown as ProxyResult;
    expect(await stampFailoverDisabled(ok)).toBe(ok);
  });

  it('reports (never skips) a body that is not JSON and returns the result as it was', async () => {
    reportCaughtError.mockClear();
    const result = failed('upstream exploded');
    const out = await stampFailoverDisabled(result);
    expect(out).toBe(result);
    expect(reportCaughtError).toHaveBeenCalledTimes(1);
  });
});
