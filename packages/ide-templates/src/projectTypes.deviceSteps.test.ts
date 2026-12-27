import { describe, expect, it } from 'vitest';
import { PROJECT_TYPES, firstRunSteps, projectTypeById } from './projectTypes';

const kinds = (id: string) => firstRunSteps(projectTypeById(id)!).map((action) => action.kind);

describe('firstRunSteps', () => {
  it('puts "Get this machine ready" first for every type that runs a model on this machine', () => {
    for (const type of PROJECT_TYPES) {
      const steps = firstRunSteps(type);
      if (type.deviceSteps?.prepare) expect(steps[0], type.id).toEqual({ kind: 'prepareDevice' });
      else expect(steps.some((step) => step.kind === 'prepareDevice'), type.id).toBe(false);
    }
  });

  it('wires the shared step to the local-model types, the same step for each', () => {
    const prepared = PROJECT_TYPES.filter((type) => type.deviceSteps?.prepare).map((type) => type.id);
    expect(prepared).toEqual(['ai-existing', 'ai-knowledge-pack']);
    const first = prepared.map((id) => firstRunSteps(projectTypeById(id)!)[0]);
    expect(new Set(first.map((step) => JSON.stringify(step))).size).toBe(1);
  });

  it('offers "Try it on this machine" right after the model pick and before the studio', () => {
    expect(kinds('ai-existing')).toEqual(['prepareDevice', 'pickModel', 'offerTryOnDevice', 'command']);
    const offer = firstRunSteps(projectTypeById('ai-existing')!).find((step) => step.kind === 'offerTryOnDevice');
    expect(offer).toEqual({ kind: 'offerTryOnDevice', continueLabelKey: 'projectType.aiExisting.finetune' });
  });

  it('keeps the knowledge pack choice after the shared step, then opens the Model Studio', () => {
    expect(kinds('ai-knowledge-pack')).toEqual(['prepareDevice', 'choice', 'command']);
  });

  it('regression: a type without on-device steps runs its firstRun unchanged (the same array)', () => {
    for (const id of ['roblox', 'movie', 'ai-scratch', 'ai-optimization']) {
      const type = projectTypeById(id)!;
      expect(firstRunSteps(type)).toBe(type.firstRun);
    }
  });

  it('expands any entry generically, with no per-type branch', () => {
    const steps = firstRunSteps({
      firstRun: [{ kind: 'pickModel' }, { kind: 'command', command: 'builderforce.x' }],
      deviceSteps: { prepare: false, tryAfterPick: { continueLabelKey: 'k' } },
    });
    expect(steps.map((step) => step.kind)).toEqual(['pickModel', 'offerTryOnDevice', 'command']);
  });
});
