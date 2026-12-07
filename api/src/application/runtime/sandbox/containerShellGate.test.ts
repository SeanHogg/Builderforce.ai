import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  check: vi.fn(async (..._a: unknown[]): Promise<unknown> => null),
  report: vi.fn(),
}));
vi.mock('../../credits/containerMinutesGate', () => ({ containerMinutesGate: { check: h.check, settleSpan: vi.fn() } }));
vi.mock('../../observability/caughtErrorReporter', () => ({ reportCaughtError: h.report }));

import { containerShellRefusal, needsContainerShell } from './containerShellGate';

const shell = { title: 'Fix the failing unit tests', description: 'Run the suite.', payload: '{}' };
const plain = { title: 'Update the pricing headline', description: 'Copy only.', payload: '{}' };

beforeEach(() => vi.clearAllMocks());

describe('needsContainerShell', () => {
  it('is true for a shell run on the durable executor with a container bound', () => {
    expect(needsContainerShell({ executor: 'durable', containerBound: true, ...shell })).toBe(true);
  });

  it('is false for a run that needs no shell, an Actions run, or no container binding', () => {
    expect(needsContainerShell({ executor: 'durable', containerBound: true, ...plain })).toBe(false);
    expect(needsContainerShell({ executor: 'github_actions', containerBound: true, ...shell })).toBe(false);
    expect(needsContainerShell({ executor: 'durable', containerBound: false, ...shell })).toBe(false);
  });

  it('is true for a caller that states nothing about the run (previous behaviour)', () => {
    expect(needsContainerShell({ executor: 'durable', containerBound: true })).toBe(true);
  });

  it('an explicit shell tool in the payload is enough', () => {
    expect(needsContainerShell({ executor: 'durable', containerBound: true, ...plain, payload: JSON.stringify({ tools: ['bash'] }) })).toBe(true);
  });
});

describe('containerShellRefusal', () => {
  it('returns the gate refusal', async () => {
    const refusal = { code: 'container_minutes_exhausted', plan: 'free', actions: ['upgrade', 'buy_credits'] };
    h.check.mockResolvedValueOnce(refusal);
    expect(await containerShellRefusal({} as never, {} as never, { tenantId: 4 })).toBe(refusal);
    expect(h.check).toHaveBeenCalledWith({}, {}, 4);
  });

  it('a gate that cannot be read admits the run and reports the error', async () => {
    h.check.mockRejectedValueOnce(new Error('ledger unreachable'));
    expect(await containerShellRefusal({} as never, {} as never, { tenantId: 4, executionId: 9 })).toBeNull();
    expect(h.report).toHaveBeenCalledTimes(1);
  });
});
