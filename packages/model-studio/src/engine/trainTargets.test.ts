import { describe, expect, it } from 'vitest';
import { TRAIN_EXECUTORS, type TrainExecutor } from '@builderforce/model-artifact';
import { TRAINABLE_METHODS, checkTarget, executorChoices, resolveExecutor, resolveFormat } from './trainTargets';

describe('TRAINABLE_METHODS', () => {
  it('is TRAIN_METHODS minus rag-index', () => {
    expect(TRAINABLE_METHODS.map((entry) => entry.id)).toEqual(['lora', 'cpt', 'full']);
  });
});

describe('executorChoices', () => {
  it('lists every registry executor, with the formats each produces for the method', () => {
    const choices = executorChoices('lora', { browserFits: true });
    expect(choices.map((choice) => choice.id)).toEqual(TRAIN_EXECUTORS.map((executor) => executor.id));
    expect(choices.find((c) => c.id === 'browser-webgpu')).toEqual({ id: 'browser-webgpu', formats: ['evermind'] });
    expect(choices.find((c) => c.id === 'notebook')).toEqual({ id: 'notebook', formats: ['lora-adapter'] });
  });

  it('keeps bfi-local listed but disabled with its reason', () => {
    expect(executorChoices('lora', { browserFits: true }).find((c) => c.id === 'bfi-local')?.unavailable).toBe('executor-disabled');
  });

  it('marks an executor that cannot run the method as unsupported', () => {
    // bfi-local supports only lora in the registry.
    expect(executorChoices('cpt', { browserFits: true }).find((c) => c.id === 'bfi-local')?.unavailable).toBe('executor-unsupported');
    const onlyLora: TrainExecutor[] = [{ id: 'notebook', enabled: true, supports: [{ format: 'lora-adapter', method: 'lora' }] }];
    expect(executorChoices('full', { browserFits: true }, onlyLora)[0]?.unavailable).toBe('executor-unsupported');
  });

  it('regression: a base over the browser limit offers the notebook instead of failing', () => {
    const choices = executorChoices('lora', { browserFits: false });
    expect(choices.find((c) => c.id === 'browser-webgpu')?.unavailable).toBe('exceeds-browser-limit');
    expect(resolveExecutor(choices, 'browser-webgpu')?.id).toBe('notebook');
  });
});

describe('resolveExecutor / resolveFormat', () => {
  it('keeps an available choice and falls back from an unavailable one', () => {
    const choices = executorChoices('full', { browserFits: true });
    expect(resolveExecutor(choices, 'notebook')?.id).toBe('notebook');
    expect(resolveExecutor(choices, 'bfi-local')?.id).toBe('browser-webgpu');
  });

  it('defaults the format to the first the executor lists for the method', () => {
    const notebook = executorChoices('cpt', { browserFits: true }).find((c) => c.id === 'notebook')!;
    expect(resolveFormat(notebook, null)).toBe('safetensors');
    expect(resolveFormat(notebook, 'hf-bundle')).toBe('hf-bundle');
    expect(resolveFormat(notebook, 'evermind')).toBe('safetensors');
  });
});

describe('checkTarget', () => {
  it('accepts what pickExecutor lands on the chosen executor', () => {
    expect(checkTarget('lora', 'evermind', 'browser-webgpu')).toEqual({ ok: true });
    expect(checkTarget('cpt', 'safetensors', 'notebook')).toEqual({ ok: true });
  });

  it('refuses with the registry reason, or unsupported when the pick is another executor', () => {
    expect(checkTarget('lora', 'safetensors', 'notebook')).toEqual({ ok: false, reason: 'method-cannot-produce-format' });
    expect(checkTarget('lora', 'evermind', 'notebook')).toEqual({ ok: false, reason: 'executor-unsupported' });
  });
});
