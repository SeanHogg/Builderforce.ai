import { describe, expect, it } from 'vitest';
import { inferenceModeForModelPick } from './inferenceModeForModelPick';

describe('inferenceModeForModelPick', () => {
  // Changed deliberately: the on-device row (`local/ollama/qwen`) used to select Specific; an on-device pick now sets Local only.
  it('a hosted model or the connected-accounts pool under Hybrid selects Specific', () => {
    expect(inferenceModeForModelPick('hybrid', { mode: 'model', model: 'direct/kimi-code/k3' })).toBe('specific');
    expect(inferenceModeForModelPick('hybrid', { mode: 'byo_pool' })).toBe('specific');
  });

  it('regression: picking a model on this device sets Local only', () => {
    expect(inferenceModeForModelPick('hybrid', { mode: 'model', model: 'local/ollama/qwen' })).toBe('local-only');
    expect(inferenceModeForModelPick('specific', { mode: 'model', model: 'local/ollama/qwen' })).toBe('local-only');
    expect(inferenceModeForModelPick('local-only', { mode: 'model', model: 'local/ollama/qwen' })).toBeNull();
  });

  // Changed deliberately: Auto from Local only used to change nothing; the Builderforce pool now sets Hybrid.
  it('Auto (the Builderforce pool) sets Hybrid from Specific or Local only, and leaves Hybrid alone', () => {
    expect(inferenceModeForModelPick('specific', { mode: 'auto' })).toBe('hybrid');
    expect(inferenceModeForModelPick('local-only', { mode: 'auto' })).toBe('hybrid');
    expect(inferenceModeForModelPick('hybrid', { mode: 'auto' })).toBeNull();
  });

  it('a pick already on Specific changes nothing', () => {
    expect(inferenceModeForModelPick('specific', { mode: 'model', model: 'meta/llama' })).toBeNull();
    expect(inferenceModeForModelPick('specific', { mode: 'byo_pool' })).toBeNull();
  });

  it('Local only keeps an ON-DEVICE pick, read from the runtime registry', () => {
    expect(inferenceModeForModelPick('local-only', { mode: 'model', model: 'local/ollama/qwen' })).toBeNull();
    // Kimi Code is local in grammar but hosted (`onDevice: false`): Local only would set it aside.
    expect(inferenceModeForModelPick('local-only', { mode: 'model', model: 'local/kimi-code/k3' })).toBe('specific');
    expect(inferenceModeForModelPick('local-only', { mode: 'model', model: 'direct/kimi-code/k3' })).toBe('specific');
    expect(inferenceModeForModelPick('local-only', { mode: 'byo_pool' })).toBe('specific');
  });

  it('an UNDECIDED Local only is never lifted by a pick — the first-run question still asks', () => {
    expect(inferenceModeForModelPick('local-only', { mode: 'model', model: 'direct/kimi-code/k3' }, { undecided: true })).toBeNull();
    expect(inferenceModeForModelPick('local-only', { mode: 'byo_pool' }, { undecided: true })).toBeNull();
    // Undecided Hybrid is not a privacy promise: the pick still runs as picked.
    expect(inferenceModeForModelPick('hybrid', { mode: 'model', model: 'meta/llama' }, { undecided: true })).toBe('specific');
    // Nor does Auto lift an undecided Local only to Hybrid.
    expect(inferenceModeForModelPick('local-only', { mode: 'auto' }, { undecided: true })).toBeNull();
  });
});
