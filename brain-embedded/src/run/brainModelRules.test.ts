import { describe, expect, it, vi } from 'vitest';
import type { ModelRequest, ModelTransport } from '@builderforce/agent-run';
import { brainModelRules } from './brainModelRules';

const request = (over: Partial<ModelRequest> = {}): ModelRequest => ({ messages: [], ...over });

function transport(served: string | undefined, over: Partial<ModelTransport> = {}) {
  const complete = vi.fn(async (_request: ModelRequest) => ({ content: 'ok', ...(served ? { model: served } : {}) }));
  return { complete, model: { complete, ...over } as unknown as ModelTransport };
}

describe('brainModelRules: a binding exclusion (a reviewer never runs on a model that wrote the change)', () => {
  it('a run with no binding behaves as before: the host picker, if any, and nothing else', () => {
    const { model } = transport('a/x');
    expect(brainModelRules(model, {})).toBe(model);
    const picked = brainModelRules(model, { pickFallbackModel: (tried) => (tried.includes('a/x') ? 'b/y' : 'a/x') });
    expect(picked.pickFallback?.(['a/x'])).toBe('b/y');
    // An exclusion that is only a hint is not enforced here.
    expect(brainModelRules(model, { excludeModels: ['a/x'] })).toBe(model);
  });

  it('regression: failover never lands on an excluded model (the host picker is asked as if they were already tried)', () => {
    const { model } = transport('c/z');
    const pickFallbackModel = vi.fn((tried: readonly string[]) => ['w/writer', 'r/other'].find((candidate) => !tried.includes(candidate)));
    const rules = brainModelRules(model, { excludeModels: ['w/writer'], excludeModelsBinding: true, pickFallbackModel });
    expect(rules.pickFallback?.(['c/z'])).toBe('r/other');
    expect(pickFallbackModel).toHaveBeenCalledWith(['c/z', 'w/writer']);
  });

  it('regression: with no host picker the shared selector over the transport surface is used, and it skips the excluded model too', () => {
    const surface = { byo: { models: [{ id: 'w/writer' }, { id: 'r/other' }] }, codingModels: [], data: [] };
    const { model } = transport('c/z', { fallbackSurface: () => surface as never });
    const rules = brainModelRules(model, { excludeModels: ['w/writer'], excludeModelsBinding: true });
    expect(rules.pickFallback?.(['c/z'])).toBe('r/other');
  });

  it('regression: a transport-supplied pickFallback is composed, not replaced: an excluded answer is skipped by asking again with it marked tried', () => {
    const own = vi.fn((tried: readonly string[]) => ['w/writer', 'x/second', 'r/other'].find((candidate) => !tried.includes(candidate) && (candidate !== 'x/second' || tried.includes('w/writer'))));
    // A picker that ignores the exclusion it was handed: it answers the excluded model first.
    const stubborn = vi.fn((tried: readonly string[]) => (tried.filter((id) => id === 'w/writer').length > 1 ? undefined : 'w/writer'));
    const { model } = transport('c/z', { pickFallback: own });
    const hostPicker = vi.fn(() => 'host/never');
    const rules = brainModelRules(model, { excludeModels: ['w/writer'], excludeModelsBinding: true, pickFallbackModel: hostPicker });
    expect(rules.pickFallback?.(['c/z'])).toBe('x/second');
    expect(hostPicker).not.toHaveBeenCalled();
    const { model: stubbornModel } = transport('c/z', { pickFallback: stubborn });
    const stubbornRules = brainModelRules(stubbornModel, { excludeModels: ['w/writer'], excludeModelsBinding: true });
    expect(stubbornRules.pickFallback?.(['c/z'])).toBeUndefined();
  });

  it('regression: the compaction summary call is held to the binding too: an excluded asked model is dropped and an excluded serve is reported', async () => {
    const summarize = vi.fn(async (_request: ModelRequest) => ({ content: 'sum', model: 'w/writer' }));
    const { model } = transport('r/other', { summarize });
    const onExcludedModelServed = vi.fn();
    const rules = brainModelRules(model, { excludeModels: ['w/writer'], excludeModelsBinding: true, onExcludedModelServed });
    await rules.summarize!(request({ model: 'w/writer' }));
    expect(summarize.mock.calls[0]![0]).not.toHaveProperty('model');
    expect(onExcludedModelServed).toHaveBeenCalledWith('w/writer');
    // A transport with no summarizer keeps none (the policy then uses `complete`, which is bound).
    expect(brainModelRules(transport('a/x').model, { excludeModels: ['w/writer'], excludeModelsBinding: true }).summarize).toBeUndefined();
  });

  it('regression: a model the policy asked for that is excluded (and not a hard pin) is dropped, so the gateway routes around it', async () => {
    const { model, complete } = transport('r/other');
    const rules = brainModelRules(model, { excludeModels: ['w/writer'], excludeModelsBinding: true });
    await rules.complete(request({ model: 'w/writer' }));
    expect(complete.mock.calls[0]![0]).not.toHaveProperty('model');
    await rules.complete(request({ model: 'ok/model' }));
    expect(complete.mock.calls[1]![0].model).toBe('ok/model');
    // The person's own pin is theirs to keep (the same-model notice tells them).
    await rules.complete(request({ model: 'w/writer', strict: true }));
    expect(complete.mock.calls[2]![0].model).toBe('w/writer');
  });

  it('regression: a turn an excluded model served anyway is reported, once per model', async () => {
    const { model } = transport('w/writer');
    const onExcludedModelServed = vi.fn();
    const rules = brainModelRules(model, { excludeModels: ['w/writer'], excludeModelsBinding: true, onExcludedModelServed });
    await rules.complete(request());
    await rules.complete(request());
    expect(onExcludedModelServed).toHaveBeenCalledTimes(1);
    expect(onExcludedModelServed).toHaveBeenCalledWith('w/writer');
  });
});
