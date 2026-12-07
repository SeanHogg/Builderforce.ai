import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ check: vi.fn(async (..._a: unknown[]): Promise<unknown> => null) }));
vi.mock('../credits/containerMinutesGate', () => ({ containerMinutesGate: { check: h.check, settleSpan: vi.fn() } }));

import { shellRunStartRefusal } from './shellRunStartRefusal';

const REFUSAL = { code: 'container_minutes_exhausted', plan: 'free', actions: ['upgrade', 'buy_credits'] };
const env = { AGENT_CONTAINER: {} } as never;
const shell = { tenantId: 1, executionId: 9, surface: 'durable' as const, title: 'Fix the failing tests', description: null, payload: undefined };

beforeEach(() => h.check.mockReset().mockResolvedValue(null));

describe('shellRunStartRefusal', () => {
  it('refuses a shell run the gate refuses, leading the message with the code', async () => {
    h.check.mockResolvedValue(REFUSAL);
    const out = await shellRunStartRefusal(env, {} as never, shell);
    expect(out).toMatchObject({ reason: 'container_minutes_exhausted', planLimit: REFUSAL });
    expect(out?.message).toMatch(/^container_minutes_exhausted: /);
  });

  it('never consults the gate for a non-shell run, an Actions run, or with no container bound', async () => {
    h.check.mockResolvedValue(REFUSAL);
    expect(await shellRunStartRefusal(env, {} as never, { ...shell, title: 'Update the headline' })).toBeNull();
    expect(await shellRunStartRefusal(env, {} as never, { ...shell, surface: 'github_actions' })).toBeNull();
    expect(await shellRunStartRefusal({} as never, {} as never, shell)).toBeNull();
    expect(h.check).not.toHaveBeenCalled();
  });

  it('admits a shell run the gate allows', async () => {
    expect(await shellRunStartRefusal(env, {} as never, shell)).toBeNull();
  });
});
