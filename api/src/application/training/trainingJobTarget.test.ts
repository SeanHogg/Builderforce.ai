import { describe, expect, it } from 'vitest';
import { defaultFormatFor, formatHfBase, isHfRepo, jobOutputFormat, parseHfBase, storableFormats } from './trainingJobTarget';

describe('trainingJobTarget', () => {
  it('derives the primary output from the executor registry', () => {
    expect(defaultFormatFor('browser-webgpu', 'cpt')).toBe('evermind');
    expect(defaultFormatFor('notebook', 'lora')).toBe('lora-adapter');
    expect(defaultFormatFor('notebook', 'cpt')).toBe('safetensors');
    expect(defaultFormatFor('notebook', 'rag-index')).toBeNull();
    expect(jobOutputFormat({ executor: 'browser-webgpu', method: 'full' })).toBe('evermind');
  });

  it('lets a job store what its method produces plus the conversions and merges of it', () => {
    expect(storableFormats('lora')).toEqual(expect.arrayContaining(['lora-adapter', 'evermind', 'safetensors', 'hf-bundle', 'gguf', 'onnx']));
    expect(storableFormats('cpt')).toEqual(expect.arrayContaining(['evermind', 'safetensors', 'hf-bundle', 'gguf', 'onnx']));
    expect(storableFormats('cpt')).not.toContain('lora-adapter');
    expect(storableFormats('rag-index')).toEqual([]);
  });

  it('regression: a recorded output format wins over the registry default', () => {
    expect(jobOutputFormat({ executor: 'notebook', method: 'cpt', outputFormat: 'hf-bundle' })).toBe('hf-bundle');
    expect(jobOutputFormat({ executor: 'notebook', method: 'cpt', outputFormat: null })).toBe('safetensors');
  });

  it('regression: a recorded output format bounds what the job may store to it and its conversions / merges', () => {
    expect(storableFormats('cpt', 'safetensors').sort()).toEqual(['gguf', 'onnx', 'safetensors']);
    expect(storableFormats('lora', 'lora-adapter')).toEqual(expect.arrayContaining(['lora-adapter', 'evermind', 'gguf', 'onnx']));
    expect(storableFormats('lora', 'evermind')).toEqual(['evermind']);
  });

  it('round-trips a pinned Hugging Face base, defaulting the revision to main', () => {
    expect(parseHfBase(formatHfBase('Qwen/Qwen3-0.6B', 'abc'))).toEqual({ repo: 'Qwen/Qwen3-0.6B', revision: 'abc' });
    expect(parseHfBase('Qwen/Qwen3-0.6B')).toEqual({ repo: 'Qwen/Qwen3-0.6B', revision: 'main' });
    expect(parseHfBase('evermind-tiny')).toBeNull();
    expect(parseHfBase('a/b@bad rev')).toBeNull();
    expect(isHfRepo('../etc/passwd')).toBe(false);
  });
});
