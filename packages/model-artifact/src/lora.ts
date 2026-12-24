/**
 * The `lora-safetensors` validator: a PEFT LoRA adapter's `adapter_model.safetensors`
 * (ported from the API's `domain/training/loraArtifact.ts`, which the upload route used before
 * the Own Model pipeline). Beyond the safetensors container it checks the LoRA contract:
 *
 *   - the adapter IS a LoRA: `peft_type === 'LORA'` in the safetensors `__metadata__`, or — as PEFT
 *     writes it — in the `adapter_config.json` beside it (passed in as `peftType`);
 *   - both halves are present: a `*.lora_A.weight` and a `*.lora_B.weight` tensor;
 *   - every tensor's `data_offsets` are a sane `[start, end]` within the file's size.
 *
 * Header-only, like every validator here: `bytes` must hold the whole JSON header (the upload
 * doors pass `ARTIFACT_HEADER_BYTES`), and `size` is the file's full size when only its head is
 * in hand.
 */

export interface LoraSafetensorsContext {
  /** The whole file's size; defaults to `bytes.length` (the whole file is in hand). */
  size?: number;
  /** `peft_type` from the sibling `adapter_config.json`, when the bundle has one. */
  peftType?: string | null;
}

export type LoraSafetensorsResult =
  | { ok: true; metadata: Record<string, string>; tensorNames: string[] }
  | { ok: false; reason: string };

const fail = (reason: string): LoraSafetensorsResult => ({ ok: false, reason });

/** Read and check a LoRA adapter's safetensors header. */
export function readLoraSafetensors(bytes: Uint8Array, context: LoraSafetensorsContext = {}): LoraSafetensorsResult {
  const size = context.size ?? bytes.byteLength;
  if (bytes.byteLength < 10) return fail('safetensors artifact is too small');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const rawLength = view.getBigUint64(0, true);
  if (rawLength > BigInt(Number.MAX_SAFE_INTEGER)) return fail('safetensors header is too large');
  const headerLength = Number(rawLength);
  if (headerLength <= 2 || 8 + headerLength > size) return fail('invalid safetensors header length');
  if (8 + headerLength > bytes.byteLength) return fail('safetensors header is larger than the header budget the upload reads');
  let header: Record<string, unknown>;
  try {
    header = JSON.parse(new TextDecoder().decode(bytes.subarray(8, 8 + headerLength))) as Record<string, unknown>;
  } catch {
    return fail('invalid safetensors JSON header');
  }
  if (!header || typeof header !== 'object' || Array.isArray(header)) return fail('invalid safetensors JSON header');
  const rawMetadata = header.__metadata__;
  const metadata = (rawMetadata && typeof rawMetadata === 'object' ? rawMetadata : {}) as Record<string, string>;
  const tensorNames = Object.keys(header).filter((name) => name !== '__metadata__');
  const peftType = metadata.peft_type ?? context.peftType ?? null;
  if (peftType !== 'LORA') return fail('safetensors artifact is not a LoRA adapter');
  if (!tensorNames.some((name) => name.endsWith('.lora_A.weight'))) return fail('LoRA A tensor is missing');
  if (!tensorNames.some((name) => name.endsWith('.lora_B.weight'))) return fail('LoRA B tensor is missing');
  for (const name of tensorNames) {
    const tensor = header[name] as { data_offsets?: unknown } | null;
    if (!Array.isArray(tensor?.data_offsets) || tensor.data_offsets.length !== 2) return fail(`invalid offsets for tensor ${name}`);
    const start = Number(tensor.data_offsets[0]);
    const end = Number(tensor.data_offsets[1]);
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || end < start || 8 + headerLength + end > size) {
      return fail(`tensor ${name} exceeds artifact bounds`);
    }
  }
  return { ok: true, metadata, tensorNames };
}

/** `peft_type` of an `adapter_config.json`, or null when it is absent or not JSON. */
export function adapterConfigPeftType(bytes: Uint8Array): string | null {
  try {
    const config = JSON.parse(new TextDecoder().decode(bytes)) as { peft_type?: unknown };
    return typeof config?.peft_type === 'string' ? config.peft_type : null;
  } catch {
    // Not JSON: the json validator refuses that file on its own; here it simply names no type.
    return null;
  }
}
