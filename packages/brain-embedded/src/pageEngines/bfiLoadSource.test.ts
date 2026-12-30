import { describe, expect, it } from 'vitest';
import { bfiLoadSource } from './bfiLoadSource';

/** Which load options reach which engine: the model file's path is for a native one only. */
const opened = (extra: object = {}) => ({ stream: new ReadableStream<Uint8Array>(), bytes: 42, ...extra });
const FILE = '/models/a.gguf';
const native = {};
const wasm = { wasm: true as const };

describe('bfiLoadSource', () => {
  it('regression: gives a native engine the file\'s path beside the stream and the plan', () => {
    const source = bfiLoadSource(opened({ path: FILE }), { kvBudgetBytes: 4096 }, native);
    expect(source.bytes).toBe(42);
    expect(source.options).toEqual({ kvBudgetBytes: 4096, modelPath: FILE });
  });

  it('regression: the experts\' memory goes with a path, and never without one', () => {
    expect(bfiLoadSource(opened({ path: FILE }), {}, native, '24GiB').options).toEqual({ modelPath: FILE, expertMemory: '24GiB' });
    expect(bfiLoadSource(opened(), {}, native, '24GiB').options).toBeUndefined();
  });

  it('regression: the wasm gets neither, also over a store that has paths', () => {
    expect(bfiLoadSource(opened({ path: FILE }), {}, wasm, 'auto').options).toBeUndefined();
    expect(bfiLoadSource(opened({ path: FILE }), { kvBudgetBytes: 4096 }, wasm).options).toEqual({ kvBudgetBytes: 4096 });
  });

  it('an adapter row keeps its adapter beside its base\'s path', () => {
    const loraAdapter = { chunks: new ReadableStream<Uint8Array>(), totalBytes: 7, config: { r: 8 } };
    const { options } = bfiLoadSource(opened({ path: FILE, loraAdapter }), {}, native);
    expect(options).toMatchObject({ modelPath: FILE, loraAdapter: { totalBytes: 7, config: { r: 8 } } });
  });
});
