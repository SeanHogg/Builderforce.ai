import { describe, expect, it, vi } from 'vitest';
import type { ChildFlowModel } from './childFlowPlan';
import { createOwnerFlowState, reviewerExcludedModels, type OwnerFlowPorts } from './ownerFlowState';

const DISTINCT: ChildFlowModel = { excludeOwnerModel: true };

function state(over: Partial<OwnerFlowPorts<number>> = {}, served: Record<number, string[]> = {}) {
  const notify = vi.fn();
  const report = vi.fn();
  const flow = createOwnerFlowState<number>({
    ownerRequested: () => undefined,
    ownerServed: () => ['m/owner'],
    servedBy: (key) => served[key] ?? [],
    notifySameModel: notify,
    report,
    pollMs: 2,
    maxWaitMs: 60,
    ...over,
  });
  return { flow, notify, report, served };
}

describe('reviewerExcludedModels', () => {
  it('regression: the owner requested + served models and every writer child served model, once each', () => {
    expect(reviewerExcludedModels('a/b', ['vendor/served', 'a/b'], ['w/1', 'vendor/served'])).toEqual(['a/b', 'vendor/served', 'w/1']);
    expect(reviewerExcludedModels(undefined, [], [])).toEqual([]);
  });
});

describe('createOwnerFlowState', () => {
  it('regression: a reviewer excludes the owner served models and a finished writer child served models', async () => {
    const { flow } = state({}, { 7: ['w/writer'] });
    flow.beginWriter(7).done();
    const pick = await flow.pickFor('review', DISTINCT, {});
    expect(pick.excludeModels).toEqual(['m/owner', 'w/writer']);
    expect(pick.excludeModelsBinding).toBe(true);
  });

  it('regression: a reviewer spawned in the same batch as a running writer waits until the writer served a turn, then excludes its model', async () => {
    const served: Record<number, string[]> = {};
    const { flow } = state({}, served);
    flow.beginWriter(7);
    let picked = false;
    const pending = flow.pickFor('review', DISTINCT, {}).then((pick) => { picked = true; return pick; });
    await new Promise((resolve) => setTimeout(resolve, 15));
    expect(picked).toBe(false);
    served[7] = ['w/late-writer'];
    const pick = await pending;
    expect(pick.excludeModels).toEqual(['m/owner', 'w/late-writer']);
  });

  it('a reviewer does not wait for a writer that finished without serving, nor for a stopped wait', async () => {
    const { flow } = state();
    flow.beginWriter(7).done();
    expect((await flow.pickFor('review', DISTINCT, {})).excludeModels).toEqual(['m/owner']);
    const second = state();
    second.flow.beginWriter(8);
    const controller = new AbortController();
    const waiting = second.flow.pickFor('review', DISTINCT, {}, controller.signal);
    controller.abort();
    expect((await waiting).excludeModels).toEqual(['m/owner']);
  });

  it('a writer that never serves is reported after the longest wait, and the reviewer still routes', async () => {
    const { flow, report } = state({ maxWaitMs: 10 });
    flow.beginWriter(7);
    const pick = await flow.pickFor('review', DISTINCT, {});
    expect(pick.excludeModels).toEqual(['m/owner']);
    expect(report).toHaveBeenCalledTimes(1);
  });

  it('regression: a code child never waits and carries no binding', async () => {
    const { flow } = state();
    flow.beginWriter(7);
    const pick = await flow.pickFor('code', undefined, { model: 'owner/m', modelStrict: true });
    expect(pick).toEqual({ model: 'owner/m', modelStrict: true });
  });

  it('regression: a reviewer pinned to a model that wrote the change keeps the pin and raises the notice, ONCE per owner run', async () => {
    const { flow, notify } = state({}, { 7: ['w/writer'] });
    flow.beginWriter(7).done();
    const pinned: ChildFlowModel = { selection: { mode: 'model', model: 'w/writer' } };
    const first = await flow.pickFor('review', pinned, {});
    expect(first).toMatchObject({ model: 'w/writer', modelStrict: true });
    await flow.pickFor('verify', pinned, {});
    expect(notify).toHaveBeenCalledTimes(1);
    expect(notify).toHaveBeenCalledWith('w/writer');
  });

  it('a pin on the OWNER served model raises the notice too (not only the executor pin)', async () => {
    const { flow, notify } = state();
    await flow.pickFor('review', { selection: { mode: 'model', model: 'm/owner' } }, {});
    expect(notify).toHaveBeenCalledWith('m/owner');
  });

  it('regression: a model that served the review despite the exclusion is reported and raises the notice', async () => {
    const { flow, notify, report } = state();
    const pick = await flow.pickFor('review', DISTINCT, {});
    pick.onExcludedModelServed?.('m/owner');
    expect(report).toHaveBeenCalledTimes(1);
    expect(notify).toHaveBeenCalledWith('m/owner');
  });

  it('regression: dispose forgets the writers and the notices told (the owner run ended)', async () => {
    const { flow, notify } = state({}, { 7: ['w/writer'] });
    flow.beginWriter(7).done();
    flow.dispose();
    expect((await flow.pickFor('review', DISTINCT, {})).excludeModels).toEqual(['m/owner']);
    const pinned: ChildFlowModel = { selection: { mode: 'model', model: 'm/owner' } };
    await flow.pickFor('review', pinned, {});
    flow.dispose();
    await flow.pickFor('review', pinned, {});
    expect(notify).toHaveBeenCalledTimes(2);
  });
});
