import { describe, expect, it } from 'vitest';
import {
  EXPERT_GGUF_ARCHITECTURES,
  LOADABLE_GGUF_ARCHITECTURES,
  LEGACY_GGUF_ARCHITECTURES,
  MODEL_ARCHITECTURE_UNSUPPORTED,
  isLoadableArchitecture,
  localEngineRefusal,
} from './loadableArchitectures.js';

describe('isLoadableArchitecture', () => {
  it('regression: only the CPU families the released engine loads are listed, two of them with experts', () => {
    expect(LOADABLE_GGUF_ARCHITECTURES).toEqual(['qwen3', 'qwen35', 'llama', 'phi3', 'gemma3', 'mamba', 'qwen3moe', 'glm4moe']);
    expect(LEGACY_GGUF_ARCHITECTURES).toEqual(['qwen3']);
    for (const name of LOADABLE_GGUF_ARCHITECTURES) expect(isLoadableArchitecture(name)).toBe(true);
  });

  it('regression: naming a family with experts does not make it loadable', () => {
    expect(EXPERT_GGUF_ARCHITECTURES).toEqual(['qwen3moe', 'glm4moe']);
    for (const name of EXPERT_GGUF_ARCHITECTURES) expect(isLoadableArchitecture(name)).toBe(LOADABLE_GGUF_ARCHITECTURES.includes(name));
  });

  it('regression: other architectures and partial matches remain unsupported', () => {
    for (const name of ['mamba2', 'mamba3', 'Mamba', 'qwen2', 'qwen', 'deepseek2']) expect(isLoadableArchitecture(name)).toBe(false);
  });

  it('regression: the name is compared exactly, as the engine does', () => {
    for (const name of ['Qwen3', 'QWEN3', ' qwen3']) expect(isLoadableArchitecture(name)).toBe(false);
  });

  it('regression: an unknown family is not refused (older rows record none), even by an empty list', () => {
    for (const unknown of [null, undefined, '', '  ']) {
      expect(isLoadableArchitecture(unknown)).toBe(true);
      expect(isLoadableArchitecture(unknown, [])).toBe(true);
    }
  });

  it('takes the engine own list in place of the default', () => {
    expect(isLoadableArchitecture('mamba', ['mamba'])).toBe(true);
    expect(isLoadableArchitecture('llama', LEGACY_GGUF_ARCHITECTURES)).toBe(false);
    expect(isLoadableArchitecture('qwen3', ['llama'])).toBe(false);
    expect(isLoadableArchitecture('qwen3', [])).toBe(false);
  });
});

describe('localEngineRefusal', () => {
  it('refuses an unsupported family only for the formats bfi runs', () => {
    expect(localEngineRefusal({ format: 'gguf', architecture: 'mamba2' })).toBe(MODEL_ARCHITECTURE_UNSUPPORTED);
    expect(localEngineRefusal({ format: 'lora-adapter', architecture: 'mamba2' })).toBe(MODEL_ARCHITECTURE_UNSUPPORTED);
    for (const format of ['onnx', 'evermind', 'safetensors', 'hf-bundle', 'not-a-format']) {
      expect(localEngineRefusal({ format, architecture: 'mamba2' })).toBeUndefined();
    }
  });

  it('passes a loadable or unknown family, and honours a given list', () => {
    for (const format of ['gguf', 'lora-adapter']) {
      for (const architecture of LOADABLE_GGUF_ARCHITECTURES) {
        if (format === 'gguf' || ['qwen3', 'qwen35', 'llama', 'phi3', 'gemma3'].includes(architecture)) expect(localEngineRefusal({ format, architecture })).toBeUndefined();
        expect(localEngineRefusal({ format, architecture }, [])).toBe(MODEL_ARCHITECTURE_UNSUPPORTED);
      }
    }
    expect(localEngineRefusal({ format: 'gguf' })).toBeUndefined();
    expect(localEngineRefusal({ format: 'gguf', architecture: 'mamba' }, ['mamba'])).toBeUndefined();
  });

  it('regression: Mamba and expert families refuse adapters even when listed by the engine', () => {
    for (const architecture of ['mamba', 'qwen3moe', 'glm4moe']) {
      expect(localEngineRefusal({ format: 'gguf', architecture })).toBeUndefined();
      expect(localEngineRefusal({ format: 'lora-adapter', architecture })).toBe(MODEL_ARCHITECTURE_UNSUPPORTED);
      expect(localEngineRefusal({ format: 'lora-adapter', architecture }, [architecture])).toBe(MODEL_ARCHITECTURE_UNSUPPORTED);
    }
  });

  it('the code is stable', () => {
    expect(MODEL_ARCHITECTURE_UNSUPPORTED).toBe('architecture_unsupported');
  });
});
