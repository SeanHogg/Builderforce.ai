import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ admit: vi.fn() }));
vi.mock('../ratelimit/tenantWindows', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../ratelimit/tenantWindows')>()),
  admitTenantWindow: h.admit,
}));

import { admitDispatchWindow } from './dispatchWindow';
import { admissionOutcome, ADMISSION_REFUSALS } from './dispatchAdmission';

beforeEach(() => {
  h.admit.mockReset();
});

describe('admitDispatchWindow', () => {
  it('proceeds while the tenant has room, taking one slot from the dispatch window', async () => {
    h.admit.mockResolvedValue({ allowed: true, used: 3, limit: 25, resetsAt: 'x' });
    expect(await admitDispatchWindow({} as never, 41)).toBeNull();
    expect(h.admit).toHaveBeenCalledWith({}, 'dispatch', 41);
  });

  it('refuses with the window ceiling and the time it reopens when the window is full', async () => {
    h.admit.mockResolvedValue({ allowed: false, used: 25, limit: 25, resetsAt: '2026-12-06T10:05:00.000Z' });
    const refusal = await admitDispatchWindow({} as never, 41);
    expect(refusal).toMatchObject({ code: 'dispatch_window_full', limit: 25, resetsAt: '2026-12-06T10:05:00.000Z' });
    expect(refusal?.message).toContain('2026-12-06T10:05:00.000Z');
  });

  it('proceeds when no counter is bound', async () => {
    h.admit.mockResolvedValue(null);
    expect(await admitDispatchWindow({} as never, 41)).toBeNull();
  });

  it('regression: a counter that throws admits the dispatch (the window is not a second outage)', async () => {
    h.admit.mockRejectedValue(new Error('durable object unreachable'));
    expect(await admitDispatchWindow({} as never, 41)).toBeNull();
  });
});

describe('the refusal as the dispatcher reports it', () => {
  const refusal = { code: 'dispatch_window_full', limit: 25, resetsAt: '2026-12-06T10:05:00.000Z', message: 'Window full.' } as const;
  const ctx = { tenantId: 1, taskId: 2, cloudAgentRef: 'a', lane: 'todo', submittedBy: 'system:lane-auto' };

  it('regression: an autonomous dispatch is `deferred` (no failed run), a person\'s Run now is not', async () => {
    expect(await admissionOutcome({} as never, {} as never, refusal, { ...ctx, force: false }))
      .toEqual({ executionId: null, refusal: { reason: 'dispatch_window_full', message: 'Window full.' }, deferred: true });
    expect(await admissionOutcome({} as never, {} as never, refusal, { ...ctx, force: true }))
      .toEqual({ executionId: null, refusal: { reason: 'dispatch_window_full', message: 'Window full.' } });
  });

  it('is an admission refusal, so the route treats it as backpressure rather than a guess', () => {
    expect(ADMISSION_REFUSALS.has('dispatch_window_full')).toBe(true);
  });
});
