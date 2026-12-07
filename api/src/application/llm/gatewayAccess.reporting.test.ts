/**
 * G16 (bug #12): the pre-auth bearer resolvers fail open, but a key-lookup outage must be
 * reported, not swallowed — otherwise a rate-limit bypass during an outage is invisible.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ report: vi.fn(), resolveKey: vi.fn() }));
vi.mock('../observability/caughtErrorReporter', () => ({ reportCaughtError: (...a: unknown[]) => mocks.report(...a) }));
vi.mock('../../infrastructure/auth/keyResolutionCache', () => ({ resolveKeyCached: (...a: unknown[]) => mocks.resolveKey(...a) }));

import { resolveBearerKeyLimit, resolveBearerTenantId } from './gatewayAccess';

function ctx(token: string) {
  return {
    env: { JWT_SECRET: 'test-secret' },
    req: { header: (n: string) => (n === 'Authorization' ? `Bearer ${token}` : undefined), query: () => undefined },
  } as never;
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.resolveKey.mockRejectedValue(new Error('KV down'));
});

describe('gateway bearer resolvers report a lookup outage', () => {
  it('regression: resolveBearerTenantId reports a failed key lookup and still fails open', async () => {
    expect(await resolveBearerTenantId(ctx('bfk_abc'))).toBeNull();
    expect(mocks.report).toHaveBeenCalledTimes(1);
    expect(mocks.report.mock.calls[0]![1]).toMatchObject({ source: 'application/llm/gatewayAccess.ts', operation: 'resolveBearerTenantId' });
  });

  it('regression: resolveBearerKeyLimit reports a failed key lookup and still fails open', async () => {
    expect(await resolveBearerKeyLimit(ctx('bfk_abc'))).toBeNull();
    expect(mocks.report).toHaveBeenCalledTimes(1);
    expect(mocks.report.mock.calls[0]![1]).toMatchObject({ operation: 'resolveBearerKeyLimit' });
  });

  it('an unverifiable JWT is the caller\'s mistake: null, and nothing is reported', async () => {
    expect(await resolveBearerTenantId(ctx('garbage'))).toBeNull();
    expect(mocks.report).not.toHaveBeenCalled();
  });
});
