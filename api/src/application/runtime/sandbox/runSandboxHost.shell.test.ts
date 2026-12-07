/**
 * The prep tick provisions a container ONLY for a run that needs a shell, and only when the plan's
 * container minutes allow it.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  open: vi.fn(),
  spec: vi.fn(async () => ({ executionId: 9 })),
  record: vi.fn(async (..._a: unknown[]) => undefined),
  gate: vi.fn(async (..._a: unknown[]): Promise<unknown> => null),
}));
vi.mock('./runSandbox', async (orig) => ({ ...(await orig<Record<string, unknown>>()), openRunSandbox: h.open }));
vi.mock('./sandboxOpenSpec', () => ({ buildSandboxOpenSpec: h.spec }));
vi.mock('../cloudToolEvents', () => ({ recordCloudToolEvent: h.record }));
vi.mock('../../credits/containerMinutesGate', () => ({ containerMinutesGate: { check: h.gate, settleSpan: vi.fn() } }));

import { RunSandboxHost } from './runSandboxHost';

const base = { executionId: 9, tenantId: 1, projectId: 2, taskId: 3 };
const shellRun = { ...base, taskTitle: 'Fix the failing unit tests', taskDescription: 'Run the suite and make it pass.', payload: '{}' };
const plainRun = { ...base, taskTitle: 'Update the pricing page headline', taskDescription: 'Copy only.', payload: '{}' };
const env = { AGENT_CONTAINER: { idFromName: (n: string) => n, get: () => ({ fetch: async () => new Response('') }) } } as never;
const host = (e: never = env) => new RunSandboxHost(e, {} as never, { get: async () => undefined, put: async () => undefined });

const REFUSAL = {
  code: 'container_minutes_exhausted', plan: 'pro', used: 500, limit: 500, unit: 'minutes', actions: ['upgrade', 'buy_credits'],
};

beforeEach(() => {
  vi.clearAllMocks();
  h.open.mockResolvedValue({ ok: true });
  h.gate.mockResolvedValue(null);
});

describe('RunSandboxHost.prepare: a run that needs no shell', () => {
  it('regression: a non-shell run never provisions a container', async () => {
    expect(await host().prepare(plainRun, 'durable')).toEqual({ kind: undefined });
    expect(h.spec).not.toHaveBeenCalled();
    expect(h.open).not.toHaveBeenCalled();
    expect(h.gate).not.toHaveBeenCalled(); // and draws no container minutes
  });

  it('regression: a payload with only git-API tools stays on the runner', async () => {
    const run = { ...plainRun, payload: JSON.stringify({ tools: ['read_file', 'commit_file'] }) };
    expect(await host().prepare(run, 'durable')).toEqual({ kind: undefined });
    expect(h.open).not.toHaveBeenCalled();
  });
});

describe('RunSandboxHost.prepare: a run that needs a shell', () => {
  it('opens the container after the minutes gate allows it', async () => {
    expect(await host().prepare(shellRun, 'durable')).toEqual({ kind: 'container' });
    expect(h.gate).toHaveBeenCalledWith(expect.anything(), env, 1);
    expect(h.open).toHaveBeenCalledTimes(1);
    expect(h.gate.mock.invocationCallOrder[0]).toBeLessThan(h.open.mock.invocationCallOrder[0]!);
  });

  it('an explicit shell tool in the payload is enough', async () => {
    const run = { ...plainRun, payload: JSON.stringify({ tools: ['bash'] }) };
    expect(await host().prepare(run, 'durable')).toEqual({ kind: 'container' });
  });

  it('regression: container_minutes_exhausted refuses the shell, provisions nothing, and says why', async () => {
    h.gate.mockResolvedValue(REFUSAL);
    const out = await host().prepare(shellRun, 'durable');
    expect(out).toMatchObject({ refused: { code: 'container_minutes_exhausted', error: expect.stringContaining('container minutes') } });
    expect(h.spec).not.toHaveBeenCalled();
    expect(h.open).not.toHaveBeenCalled();
    expect(h.record.mock.calls[0]![1]).toMatchObject({
      toolName: 'runtime.sandbox',
      detail: { opened: false, reason: 'container_minutes_exhausted', needs: expect.arrayContaining(['test']) },
      result: expect.stringContaining('container minutes'),
    });
  });

  it('regression: an out-of-minutes shell run is refused, not run without a shell', async () => {
    h.gate.mockResolvedValue(REFUSAL);
    const out = await host().prepare(shellRun, 'durable');
    expect(out).not.toHaveProperty('kind');
    expect(out).toMatchObject({ refused: { code: 'container_minutes_exhausted', refusal: REFUSAL } });
  });

  it('a gate that cannot be read admits the run (it bounds spend, it is not a second outage)', async () => {
    h.gate.mockRejectedValue(new Error('ledger unreachable'));
    expect(await host().prepare(shellRun, 'durable')).toEqual({ kind: 'container' });
  });

  it('an Actions run keeps its runner and never meets the container gate', async () => {
    expect(await host().prepare(plainRun, 'github_actions')).toEqual({ kind: 'actions' });
    expect(h.gate).not.toHaveBeenCalled();
  });

  it('with no container bound the run has no shell, and the gate is not consulted', async () => {
    expect(await host({} as never).prepare(shellRun, 'durable')).toEqual({ kind: undefined });
    expect(h.gate).not.toHaveBeenCalled();
  });

  it('a caller that states nothing about the run keeps the previous behaviour (sandbox opens)', async () => {
    expect(await host().prepare(base, 'durable')).toEqual({ kind: 'container' });
  });
});
