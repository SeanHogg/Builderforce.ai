import { describe, expect, it } from 'vitest';
import { readGgufArchitecture, validateArtifactFile, validateMagic } from './validators';

const ascii = (text: string): number[] => [...text].map((c) => c.charCodeAt(0));

function u32(value: number): number[] {
  const out = new Uint8Array(4);
  new DataView(out.buffer).setUint32(0, value, true);
  return [...out];
}

function u64(value: number): number[] {
  const out = new Uint8Array(8);
  new DataView(out.buffer).setBigUint64(0, BigInt(value), true);
  return [...out];
}

const ggufString = (text: string): number[] => [...u64(text.length), ...ascii(text)];

/** A GGUF v3 header with the given KVs (each already encoded as key + type + value). */
function ggufHeader(kvs: number[][]): Uint8Array {
  return new Uint8Array([...ascii('GGUF'), ...u32(3), ...u64(0), ...u64(kvs.length), ...kvs.flat()]);
}

describe('validateMagic', () => {
  it('safetensors: positive and negative', () => {
    const header = new TextEncoder().encode('{"__metadata__":{}}');
    expect(validateMagic('safetensors', new Uint8Array([...u64(header.length), ...header]))).toEqual({ ok: true });
    expect(validateMagic('safetensors', new Uint8Array([...u64(0), 0x7b])).ok).toBe(false);
    expect(validateMagic('safetensors', new Uint8Array([...u64(4), ...ascii('nope')])).ok).toBe(false);
    expect(validateMagic('safetensors', new Uint8Array([1, 2, 3])).ok).toBe(false);
  });

  it('gguf: positive and negative', () => {
    expect(validateMagic('gguf', ggufHeader([]))).toEqual({ ok: true });
    expect(validateMagic('gguf', new Uint8Array(ascii('GGUX'))).ok).toBe(false);
  });

  it('onnx: positive and negative', () => {
    expect(validateMagic('onnx', new Uint8Array([0x08, 0x08, 0x12, 0x00]))).toEqual({ ok: true });
    expect(validateMagic('onnx', new Uint8Array([0x0a, 0x08])).ok).toBe(false);
    expect(validateMagic('onnx', new Uint8Array([0x08, 0x00])).ok).toBe(false);
    expect(validateMagic('onnx', new Uint8Array([0x08])).ok).toBe(false);
  });

  it('evermind: positive ("EVM1" as a little-endian u32) and negative', () => {
    expect(validateMagic('evermind', new Uint8Array([...u32(0x45564d31), ...u32(1), ...u32(2)]))).toEqual({ ok: true });
    expect(validateMagic('evermind', new Uint8Array(ascii('EVM1'))).ok).toBe(false);
    expect(validateMagic('evermind', new Uint8Array([1])).ok).toBe(false);
  });

  it('json: positive and negative', () => {
    expect(validateMagic('json', new TextEncoder().encode('  \n{"r": 8}'))).toEqual({ ok: true });
    expect(validateMagic('json', new TextEncoder().encode('[1]')).ok).toBe(false);
    expect(validateMagic('json', new Uint8Array()).ok).toBe(false);
  });
});

describe('validateArtifactFile', () => {
  it('a single-file format uses its own validator whatever the path', () => {
    expect(validateArtifactFile('gguf', 'model.bin', ggufHeader([])).ok).toBe(true);
    expect(validateArtifactFile('gguf', 'model.gguf', new Uint8Array([0x08, 0x08])).ok).toBe(false);
  });

  it('a bundle checks each member by extension and accepts opaque members', () => {
    expect(validateArtifactFile('lora-adapter', 'adapter_config.json', new TextEncoder().encode('{}')).ok).toBe(true);
    expect(validateArtifactFile('lora-adapter', 'adapter_model.safetensors', new Uint8Array([1, 2])).ok).toBe(false);
    expect(validateArtifactFile('hf-bundle', 'tokenizer.model', new Uint8Array([0xff])).ok).toBe(true);
  });
});

describe('readGgufArchitecture', () => {
  const archKv = [...ggufString('general.architecture'), ...u32(8), ...ggufString('qwen3')];

  it('reads the architecture when it is the first key', () => {
    expect(readGgufArchitecture(ggufHeader([archKv]))).toBe('qwen3');
  });

  it('skips earlier keys of fixed, string and array types', () => {
    const u32Kv = [...ggufString('general.file_type'), ...u32(4), ...u32(7)];
    const strKv = [...ggufString('general.name'), ...u32(8), ...ggufString('Bonsai')];
    const arrKv = [...ggufString('general.tags'), ...u32(9), ...u32(8), ...u64(2), ...ggufString('a'), ...ggufString('bc')];
    expect(readGgufArchitecture(ggufHeader([u32Kv, strKv, arrKv, archKv]))).toBe('qwen3');
  });

  it('returns null when the key is absent, the chunk is cut short, or it is not GGUF', () => {
    expect(readGgufArchitecture(ggufHeader([]))).toBeNull();
    const full = ggufHeader([archKv]);
    expect(readGgufArchitecture(full.subarray(0, full.length - 2))).toBeNull();
    expect(readGgufArchitecture(new Uint8Array(ascii('ONNX....')))).toBeNull();
  });
});
