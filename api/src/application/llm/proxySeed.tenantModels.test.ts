import { beforeEach, describe, expect, it, vi } from 'vitest';
import { buildCandidateChain, composeCompletionSeed } from './proxySeed';
import { resolveProxyConfig } from './proxyConfig';
import { ProxyFunding } from './proxyFunding';
import { FREE_MODEL_POOL } from './modelPool';
import { _resetMemoryCooldowns } from '../../infrastructure/auth/cooldownStore';
import type { VendorId } from './vendors';
import type { TenantSeedRouting } from './tenantSeedRows';
import type { TenantRoutingRow } from '../modelArtifacts/tenantRoutingRows';
import type { ChatCompletionRequest, LlmProxyOptions, ProxyEnv } from './proxyTypes';

// ---------------------------------------------------------------------------
// The gateway completion seed ranks the tenant's own promoted, role-opted models
// (`tenantSeedRows.ts`) exactly as the cloud-run pick does: a candidate for its role only,
// never ahead of an honoured caller pin, kept by the BYO execution boundary as the tenant's
// own, and reported through the `own_model.route` span writer.
// ---------------------------------------------------------------------------

const env: ProxyEnv = { OPENROUTER_API_KEY: 'or-free', OPENROUTER_API_KEY_PRO: 'or-pro' };
const none = () => [new Set<string>(), new Set<VendorId>()] as const;

const evermindRow: TenantRoutingRow = {
  model: 'evermind/models/7/art1',
  vendor: 'evermind',
  tier: 'STANDARD',
  residency: 'cloud',
  roles: ['code'],
  promoted: true,
  slug: 'support',
  artifactId: 'art1',
  traceId: 'a'.repeat(32),
};

beforeEach(() => { _resetMemoryCooldowns(); });

function routing(rows: readonly TenantRoutingRow[]) {
  const finish = vi.fn();
  const source: TenantSeedRouting = { rows: vi.fn(async () => rows), beginRoute: vi.fn(() => finish) };
  return { source, finish };
}

function runtime(source: TenantSeedRouting, opts: LlmProxyOptions = {}) {
  const cfg = resolveProxyConfig(env, { allowGatewayAuto: true, tenantRouting: source, ...opts });
  return { cfg, funding: new ProxyFunding(cfg) };
}

const turn = (role: string, model?: string): ChatCompletionRequest => ({
  messages: [{ role: 'user', content: 'answer the ticket' }],
  role,
  ...(model ? { model } : {}),
} as ChatCompletionRequest);

describe('composeCompletionSeed — tenant models', () => {
  it('regression: a promoted, role-opted evermind tenant model joins the seed for its role and not for another', async () => {
    const { source, finish } = routing([evermindRow]);
    const code = await composeCompletionSeed(runtime(source), turn('code'), undefined);
    expect(code.seed).toContain(evermindRow.model);
    expect(code.ownTenantModels?.has(evermindRow.model)).toBe(true);
    expect(finish).toHaveBeenCalledWith(expect.objectContaining({ role: 'code', row: evermindRow }));

    const review = routing([evermindRow]);
    const other = await composeCompletionSeed(runtime(review.source), turn('review'), undefined);
    expect(other.seed).not.toContain(evermindRow.model);
    expect(other.ownTenantModels).toBeUndefined();
    expect(review.source.beginRoute).not.toHaveBeenCalled();
  });

  it('regression: never leads over an honoured caller pin', async () => {
    const pin = FREE_MODEL_POOL[1] ?? FREE_MODEL_POOL[0]!;
    const { source } = routing([evermindRow]);
    const { seed, seedHead } = await composeCompletionSeed(runtime(source), turn('code', pin), pin);
    expect(seedHead[0]).toBe(pin);
    expect(seed[0]).toBe(pin);
    expect(seed).toContain(evermindRow.model);
  });

  it('an unpromoted row is no candidate', async () => {
    const { source } = routing([{ ...evermindRow, promoted: false }]);
    const { seed } = await composeCompletionSeed(runtime(source), turn('code'), undefined);
    expect(seed).not.toContain(evermindRow.model);
  });

  it('a strict pin reads no tenant rows', async () => {
    const { source } = routing([evermindRow]);
    const pin = FREE_MODEL_POOL[0]!;
    await composeCompletionSeed(runtime(source), { ...turn('code', pin), modelStrict: true } as ChatCompletionRequest, pin);
    expect(source.rows).not.toHaveBeenCalled();
  });

  it('regression: under the BYO execution boundary the tenant model is the tenant own and stays in the chain', async () => {
    const { source } = routing([evermindRow]);
    const rt = runtime(source, { allowGatewayAuto: false, tenantVendorKeys: { minimax: 'mm-key' } as never });
    expect(rt.funding.byoStrict).toBe(true);
    const { seed, seedHead, ownTenantModels } = await composeCompletionSeed(rt, turn('code'), undefined);
    expect(seed).toContain(evermindRow.model);
    const chain = buildCandidateChain(rt, seed, ...none(), undefined, seedHead, ownTenantModels);
    expect(chain).toContain(evermindRow.model);
    // Without the ownership set the boundary drops it like any operator model.
    expect(buildCandidateChain(rt, seed, ...none(), undefined, seedHead)).not.toContain(evermindRow.model);
  });
});
