import { describe, expect, it } from 'vitest';
import { validateArtifactFiles } from './artifactFiles';

const enc = (text: string): Uint8Array => new TextEncoder().encode(text);

function le(value: number, width: 4 | 8): number[] {
  const out = new Uint8Array(width);
  const view = new DataView(out.buffer);
  if (width === 4) view.setUint32(0, value, true);
  else view.setBigUint64(0, BigInt(value), true);
  return [...out];
}

const ggufString = (text: string): number[] => [...le(text.length, 8), ...enc(text)];
const gguf = (arch?: string): Uint8Array =>
  new Uint8Array([
    ...enc('GGUF'), ...le(3, 4), ...le(0, 8), ...le(arch ? 1 : 0, 8),
    ...(arch ? [...ggufString('general.architecture'), ...le(8, 4), ...ggufString(arch)] : []),
  ]);
const evermind = new Uint8Array([...le(0x45564d31, 4), ...le(1, 4), ...le(2, 4)]);

describe('validateArtifactFiles', () => {
  it('refuses an empty upload', () => {
    expect(validateArtifactFiles('gguf', []).ok).toBe(false);
  });

  // regression: an Evermind artifact is its .evermind primary PLUS a tokenizer.json sidecar (Phase 1b upload).
  it('accepts an Evermind primary with its declared tokenizer sidecar', () => {
    expect(validateArtifactFiles('evermind', [
      { path: 'model.evermind', bytes: evermind },
      { path: 'tokenizer.json', bytes: enc('{"vocab":{}}') },
    ])).toEqual({ ok: true, primary: 'model.evermind', architecture: null });
  });

  it('checks a sidecar with its own validator', () => {
    expect(validateArtifactFiles('evermind', [
      { path: 'model.evermind', bytes: evermind },
      { path: 'tokenizer.json', bytes: enc('not json') },
    ])).toMatchObject({ ok: false, path: 'tokenizer.json' });
  });

  it('refuses a file the format does not declare', () => {
    expect(validateArtifactFiles('gguf', [
      { path: 'm.gguf', bytes: gguf('qwen3') },
      { path: 'notes.txt', bytes: enc('hi') },
    ])).toMatchObject({ ok: false, path: 'notes.txt' });
  });

  it('needs exactly one primary', () => {
    expect(validateArtifactFiles('gguf', [{ path: 'a.gguf', bytes: gguf('qwen3') }, { path: 'b.gguf', bytes: gguf('qwen3') }]).ok).toBe(false);
    expect(validateArtifactFiles('evermind', [{ path: 'tokenizer.json', bytes: enc('{}') }]).ok).toBe(false);
  });

  it('a GGUF primary yields its architecture and must name one', () => {
    expect(validateArtifactFiles('gguf', [{ path: 'm.gguf', bytes: gguf('qwen35') }])).toEqual({ ok: true, primary: 'm.gguf', architecture: 'qwen35' });
    expect(validateArtifactFiles('gguf', [{ path: 'm.gguf', bytes: gguf() }])).toMatchObject({ ok: false, path: 'm.gguf' });
  });

  it('refuses a primary with the wrong magic', () => {
    expect(validateArtifactFiles('onnx', [{ path: 'm.onnx', bytes: enc('GGUF') }])).toMatchObject({ ok: false, path: 'm.onnx' });
  });

  it('regression: refuses adapter members in different folders before validating bytes', () => {
    expect(validateArtifactFiles('lora-adapter', [
      { path: 'a/adapter_config.json', bytes: enc('{}') },
      { path: 'b/adapter_model.safetensors', bytes: enc('weights') },
    ])).toEqual({ ok: false, reason: 'lora-adapter: required files must occur exactly once in one directory' });
  });

  // The weights are held to the LoRA rule now (lora.ts, ported from the deleted loraArtifact.ts),
  // so the fixture is a real PEFT adapter: peft_type in the config, lora_A/lora_B tensors in bounds.
  it('a LoRA adapter bundle needs its config and weights, each checked', () => {
    const loraHeader = enc(JSON.stringify({ 'm.lora_A.weight': { data_offsets: [0, 2] }, 'm.lora_B.weight': { data_offsets: [2, 4] } }));
    const loraWeights = new Uint8Array([...le(loraHeader.length, 8), ...loraHeader, 0, 0, 0, 0]);
    expect(validateArtifactFiles('lora-adapter', [
      { path: 'a/adapter_config.json', bytes: enc('{"peft_type":"LORA","r":8}') },
      { path: 'a/adapter_model.safetensors', bytes: loraWeights },
      { path: 'a/README.md', bytes: enc('# adapter') },
    ])).toEqual({ ok: true, primary: null, architecture: null });
    expect(validateArtifactFiles('lora-adapter', [{ path: 'adapter_config.json', bytes: enc('{}') }])).toEqual({
      ok: false,
      reason: 'lora-adapter: missing adapter_model.safetensors',
    });
    expect(validateArtifactFiles('lora-adapter', [
      { path: 'adapter_config.json', bytes: enc('{}') },
      { path: 'adapter_model.safetensors', bytes: enc('junk-bytes') },
    ])).toMatchObject({ ok: false, path: 'adapter_model.safetensors' });
  });
});
