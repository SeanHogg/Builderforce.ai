import { describe, expect, it, vi } from 'vitest';
import { evermindModule, OwnModelNotOwnedVendorError } from './evermind';
import { VendorFatalError } from './types';
import { buildEvermindFixtureStore as fixtureStore } from '../__fixtures__/evermindModel';
import type { FinishOwnModelServe, OwnModelRefScope } from '../../modelArtifacts/ownModelRefScope';
import * as runtime from '../evermindRuntime';

/**
 * The Evermind vendor's tenant check and serve span (`ownModelRefScope.ts`): a prefix the
 * caller's tenant does not own is refused before a byte is read; an owned one is served and
 * timed. The generation is mocked so the assertions do not depend on what a fixture emits.
 */
vi.mock('../evermindRuntime', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../evermindRuntime')>();
  return {
    ...actual,
    loadEvermindModel: vi.fn(actual.loadEvermindModel),
    evermindGenerate: vi.fn(async () => ({
      content: 'The deployment finished successfully and every health check passed on the first attempt.',
      usage: { prompt_tokens: 4, completion_tokens: 8, total_tokens: 12 },
    })),
  };
});

const REF = 'evermind-models/9/vendor-fixture';
const call = (scope: OwnModelRefScope | undefined) =>
  evermindModule.call({
    apiKey: 'local',
    model: REF,
    messages: [{ role: 'user', content: 'how did the deploy go?' }],
    uploads: fixtureStore(REF),
    ...(scope ? { ownModelScope: scope } : {}),
  });

describe('evermind vendor — the tenant check', () => {
  it('regression: a prefix the tenant does not own is refused (422, cascadable) and nothing is loaded', async () => {
    vi.mocked(runtime.loadEvermindModel).mockClear();
    const err = await call({ owns: async () => false }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(OwnModelNotOwnedVendorError);
    expect(err).toBeInstanceOf(VendorFatalError);
    expect((err as VendorFatalError).status).toBe(422);
    expect((err as Error).message).toContain('model_not_owned');
    expect((err as Error).message).not.toContain('9');
    expect(runtime.loadEvermindModel).not.toHaveBeenCalled();
  });

  it('regression: an owned prefix is served', async () => {
    const result = await call({ owns: async () => true });
    expect(result.content).toBeTruthy();
  }, 30000);
});

describe('evermind vendor — the own_model.serve span', () => {
  it('regression: a served call finishes ONE span with the stage metrics', async () => {
    const finish = vi.fn<FinishOwnModelServe>();
    const beginServe = vi.fn(() => finish);
    await call({ owns: async () => true, beginServe });
    expect(beginServe).toHaveBeenCalledWith(REF, `evermind/${REF}`);
    expect(finish).toHaveBeenCalledTimes(1);
    const [metrics, error] = finish.mock.calls[0]!;
    expect(error).toBeUndefined();
    expect(metrics).toMatchObject({ engine: 'evermind-cloud', outputTokens: 8 });
    expect(typeof metrics.loadMs).toBe('number');
    expect(typeof metrics.firstTokenMs).toBe('number');
    expect(typeof metrics.decodeTokensPerSec).toBe('number');
    expect(typeof metrics.cacheHit).toBe('boolean');
  }, 30000);

  it('a failed serve still finishes its span, with the error, and rethrows', async () => {
    vi.mocked(runtime.evermindGenerate).mockRejectedValueOnce(new Error('generation failed'));
    const finish = vi.fn<FinishOwnModelServe>();
    await expect(call({ owns: async () => true, beginServe: () => finish })).rejects.toThrow();
    expect(finish).toHaveBeenCalledTimes(1);
    expect(finish.mock.calls[0]![1]).toBeDefined();
  }, 30000);

  it('regression: no scope fails CLOSED — refused, typed, and nothing is loaded', async () => {
    vi.mocked(runtime.loadEvermindModel).mockClear();
    await expect(call(undefined)).rejects.toBeInstanceOf(OwnModelNotOwnedVendorError);
    expect(runtime.loadEvermindModel).not.toHaveBeenCalled();
  });
});
