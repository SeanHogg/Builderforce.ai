import { describe, expect, it } from 'vitest';
import { TRAIN_EXECUTORS, pickExecutor, type TrainExecutor } from './training';

describe('pickExecutor', () => {
  it('picks the browser trainer for an Evermind LoRA', () => {
    const pick = pickExecutor('evermind', 'lora');
    expect(pick.ok && pick.executor.id).toBe('browser-webgpu');
  });

  it('picks the notebook for a LoRA adapter over an HF base, skipping the disabled bfi-local row', () => {
    const pick = pickExecutor('lora-adapter', 'lora');
    expect(pick.ok && pick.executor.id).toBe('notebook');
  });

  it('refuses a method that cannot produce the format', () => {
    expect(pickExecutor('gguf', 'lora')).toEqual({ ok: false, reason: 'method-cannot-produce-format' });
    expect(pickExecutor('evermind', 'rag-index')).toEqual({ ok: false, reason: 'method-cannot-produce-format' });
  });

  it('refuses when no executor supports the pair', () => {
    expect(pickExecutor('evermind', 'lora', [])).toEqual({ ok: false, reason: 'no-executor' });
  });

  it('refuses with executor-disabled when only a disabled row supports the pair', () => {
    const onlyDisabled: TrainExecutor[] = TRAIN_EXECUTORS.filter((executor) => !executor.enabled);
    expect(onlyDisabled.map((executor) => executor.id)).toEqual(['bfi-local']);
    expect(pickExecutor('lora-adapter', 'lora', onlyDisabled)).toEqual({ ok: false, reason: 'executor-disabled' });
  });
});
