/**
 * regression: OWN-G012 review — `api/src/domain/training/loraArtifact.ts` and its test were deleted
 * without porting. The behaviour lives here now (`readLoraSafetensors`, wired as the
 * `lora-safetensors` validator of a LoRA adapter's `adapter_model.safetensors`), and the deleted
 * test cases run against it unchanged in substance.
 */
import { describe, expect, it } from 'vitest';
import { adapterConfigPeftType, readLoraSafetensors } from './lora';
import { validateArtifactFiles } from './artifactFiles';

function artifact(header: Record<string, unknown>, payloadBytes = 8): Uint8Array {
  const json = new TextEncoder().encode(JSON.stringify(header));
  const bytes = new Uint8Array(8 + json.length + payloadBytes);
  new DataView(bytes.buffer).setBigUint64(0, BigInt(json.length), true);
  bytes.set(json, 8);
  return bytes;
}

/** The deleted test's assertions: `toThrow(/x/)` became `{ ok: false, reason: /x/ }`. */
describe('readLoraSafetensors (ported validateLoRASafetensors)', () => {
  it('accepts a bounded LoRA A/B adapter', () => {
    const result = readLoraSafetensors(artifact({
      __metadata__: { peft_type: 'LORA', rank: '2' },
      'model.embed.lora_A.weight': { dtype: 'F16', shape: [2, 2], data_offsets: [0, 4] },
      'model.embed.lora_B.weight': { dtype: 'F16', shape: [2, 2], data_offsets: [4, 8] },
    }));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.metadata.rank).toBe('2');
    expect(result.tensorNames).toHaveLength(2);
  });

  it('rejects non-LoRA and out-of-bounds artifacts', () => {
    const notLora = readLoraSafetensors(artifact({ __metadata__: { peft_type: 'FULL' } }));
    expect(notLora.ok === false && notLora.reason).toMatch(/not a LoRA/i);
    const outOfBounds = readLoraSafetensors(artifact({
      __metadata__: { peft_type: 'LORA' },
      'x.lora_A.weight': { data_offsets: [0, 4] },
      'x.lora_B.weight': { data_offsets: [4, 999] },
    }));
    expect(outOfBounds.ok === false && outOfBounds.reason).toMatch(/bounds/i);
  });

  it('takes peft_type from the adapter_config.json beside it (as PEFT writes it)', () => {
    const weights = artifact({ __metadata__: { format: 'pt' }, 'a.lora_A.weight': { data_offsets: [0, 4] }, 'a.lora_B.weight': { data_offsets: [4, 8] } });
    expect(readLoraSafetensors(weights).ok).toBe(false);
    expect(readLoraSafetensors(weights, { peftType: 'LORA' }).ok).toBe(true);
  });

  it('a head-only read checks bounds against the declared size, and refuses a header past the head', () => {
    const full = artifact({ __metadata__: { peft_type: 'LORA' }, 'a.lora_A.weight': { data_offsets: [0, 4] }, 'a.lora_B.weight': { data_offsets: [4, 900] } }, 900);
    const head = full.subarray(0, full.length - 900);
    expect(readLoraSafetensors(head, { size: full.length }).ok).toBe(true);
    expect(readLoraSafetensors(head).ok).toBe(false);
    expect(readLoraSafetensors(full.subarray(0, 20), { size: full.length })).toMatchObject({ ok: false, reason: expect.stringMatching(/header budget/) });
  });

  it('a missing A or B half is refused', () => {
    const onlyA = readLoraSafetensors(artifact({ __metadata__: { peft_type: 'LORA' }, 'a.lora_A.weight': { data_offsets: [0, 4] } }));
    expect(onlyA.ok === false && onlyA.reason).toMatch(/LoRA B/);
  });
});

describe('adapterConfigPeftType', () => {
  it('reads peft_type, null otherwise', () => {
    const enc = (s: string) => new TextEncoder().encode(s);
    expect(adapterConfigPeftType(enc('{"peft_type":"LORA","r":8}'))).toBe('LORA');
    expect(adapterConfigPeftType(enc('{"r":8}'))).toBeNull();
    expect(adapterConfigPeftType(enc('not json'))).toBeNull();
  });
});

describe('regression: the lora-adapter format validates its weights with the LoRA validator', () => {
  const enc = (s: string) => new TextEncoder().encode(s);
  const loraWeights = artifact({ __metadata__: { format: 'pt' }, 'm.lora_A.weight': { data_offsets: [0, 4] }, 'm.lora_B.weight': { data_offsets: [4, 8] } });

  it('accepts PEFT weights whose config declares LORA', () => {
    expect(validateArtifactFiles('lora-adapter', [
      { path: 'adapter_config.json', bytes: enc('{"peft_type":"LORA","r":8}') },
      { path: 'adapter_model.safetensors', bytes: loraWeights },
    ]).ok).toBe(true);
  });

  it('refuses a plain safetensors file posing as an adapter', () => {
    const plain = artifact({ __metadata__: {}, 'model.weight': { data_offsets: [0, 8] } });
    expect(validateArtifactFiles('lora-adapter', [
      { path: 'adapter_config.json', bytes: enc('{"peft_type":"LORA"}') },
      { path: 'adapter_model.safetensors', bytes: plain },
    ])).toMatchObject({ ok: false, path: 'adapter_model.safetensors' });
  });

  it('a plain safetensors artifact is NOT held to the LoRA rule', () => {
    expect(validateArtifactFiles('safetensors', [{ path: 'model.safetensors', bytes: artifact({ __metadata__: {} }) }]).ok).toBe(true);
  });
});
