/**
 * A non-strict caller hint (an agent's `base_model`, a canvas soft pin) on an
 * operator-paid model must not reach the chain while paid overflow is CLOSED — Free, or a
 * paid plan at zero credits. The hint is dropped in ONE owner, `composeCompletionSeed`.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { composeCompletionSeed, paidHintRefused } from './proxySeed';
import { resolveProxyConfig } from './proxyConfig';
import { ProxyFunding } from './proxyFunding';
import { tierForModel } from './vendors';
import { _resetMemoryCooldowns } from '../../infrastructure/auth/cooldownStore';
import type { ChatCompletionRequest, LlmProxyOptions, ProxyEnv } from './proxyTypes';

const env: ProxyEnv = { OPENROUTER_API_KEY: 'or-free', OPENROUTER_API_KEY_PRO: 'or-pro' };
const PAID = 'deepseek/deepseek-v4-flash';
const body: ChatCompletionRequest = { messages: [{ role: 'user', content: 'hi' }] };

function runtime(opts: LlmProxyOptions) {
  const cfg = resolveProxyConfig(env, opts);
  return { cfg, funding: new ProxyFunding(cfg) };
}

beforeEach(() => { _resetMemoryCooldowns(); });

describe('composeCompletionSeed — paid caller hint with overflow closed', () => {
  it('fixture: the hinted model is operator-paid', () => {
    expect(tierForModel(PAID)).not.toBe('FREE');
  });

  it('regression: a Pro tenant at zero credits with a paid agent base_model does not dispatch it on operator keys', async () => {
    const rt = runtime({ productName: 'builderforceLLMPro', disablePaidOverflow: true });
    const { seed, seedHead } = await composeCompletionSeed(rt, body, PAID);
    expect(seed).not.toContain(PAID);
    expect(seedHead).not.toContain(PAID);
  });

  it('regression: a Free tenant\'s paid hint is not appended behind the free pool', async () => {
    const rt = runtime({ disablePaidOverflow: true });
    const { seed } = await composeCompletionSeed(rt, body, PAID);
    expect(seed).not.toContain(PAID);
  });

  it('a funded Pro tenant (overflow open) still leads with its hint', async () => {
    const rt = runtime({ productName: 'builderforceLLMPro' });
    const { seed } = await composeCompletionSeed(rt, body, PAID);
    expect(seed[0]).toBe(PAID);
  });

  it('a hint the tenant serves with its own key is kept with overflow closed', async () => {
    const rt = runtime({ disablePaidOverflow: true, openRouterModelKeys: { [PAID]: 'tenant-or-key' } });
    expect(rt.funding.isOwnerServedModel(PAID)).toBe(true);
    const { seed } = await composeCompletionSeed(rt, body, PAID);
    expect(seed).toContain(PAID);
  });
});

describe('paidHintRefused', () => {
  const notOwned = { isOwnerServedModel: () => false };
  const owned = { isOwnerServedModel: () => true };

  it('refuses a paid hint only when overflow is closed', () => {
    expect(paidHintRefused(PAID, true, notOwned)).toBe(true);
    expect(paidHintRefused(PAID, false, notOwned)).toBe(false);
  });

  it('never refuses the tenant\'s own model, an empty hint or a non-string', () => {
    expect(paidHintRefused(PAID, true, owned)).toBe(false);
    expect(paidHintRefused('  ', true, notOwned)).toBe(false);
    expect(paidHintRefused(undefined, true, notOwned)).toBe(false);
  });
});
