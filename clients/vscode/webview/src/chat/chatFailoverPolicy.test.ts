import { afterEach, describe, expect, it, vi } from 'vitest';
import { chatFailoverPolicy } from './chatFailoverPolicy';

const surface = { data: [{ id: 'plan/m' }], byo: { models: [{ id: 'or/a', vendor: 'openrouter' }, { id: 'or/b', vendor: 'openrouter' }] } };
const on = { autoSelectOnFailover: true, failoverModels: ['or/b'] };

afterEach(() => vi.restoreAllMocks());

describe('chatFailoverPolicy (diagnostics "Model failover:" line, PRD 51 D3)', () => {
  it('regression: a strict own-account pick with the saved list and the setting on auto-selects over the list', async () => {
    const policy = await chatFailoverPolicy({ model: 'or/a', modelStrict: true }, surface, async () => on);
    expect(policy).toEqual({ mode: 'auto-select', candidates: ['or/b'], notify: true });
  });

  it('regression: the setting off stops the turn - no policy that lets another model answer', async () => {
    const policy = await chatFailoverPolicy({ model: 'or/a', modelStrict: true }, surface, async () => ({ ...on, autoSelectOnFailover: false }));
    expect(policy.mode).toBe('none');
  });

  it('the BYO pool resolves from the routing mode, not a model', async () => {
    const policy = await chatFailoverPolicy({ model: 'or/a', modelStrict: false, routingMode: 'byo_pool' }, surface, async () => on);
    expect(policy.mode).toBe('auto-select');
    expect(policy.candidates).toEqual(['or/a', 'or/b']);
  });

  it('an auto (non-strict) choice is platform-funded: internal and silent', async () => {
    const policy = await chatFailoverPolicy({ model: 'plan/m', modelStrict: false }, surface, async () => on);
    expect(policy).toEqual({ mode: 'internal', candidates: [], notify: false });
  });

  it('regression: an unreadable preference falls to the default and says so (never a silent catch)', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const policy = await chatFailoverPolicy({ model: 'or/a', modelStrict: true }, surface, async () => { throw new Error('offline'); });
    expect(policy.mode).toBe('none');
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('offline'));
  });
});
