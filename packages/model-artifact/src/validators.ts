/**
 * Pure magic-byte validators, keyed by the registry's `validatorId`.
 *
 * Each reads only a file's HEADER (the first chunk a host has in hand), so an upload is
 * refused before its bytes are stored, never after a load fails on a device. No I/O: the
 * host passes the bytes.
 */
import { artifactFormat, type ArtifactFormat, type ValidatorId } from './formats.js';
import { readLoraSafetensors, type LoraSafetensorsContext } from './lora.js';

export type ValidationResult = { ok: true } | { ok: false; reason: string };

const OK: ValidationResult = { ok: true };
const fail = (reason: string): ValidationResult => ({ ok: false, reason });

/** safetensors: u64 LE header length, then a JSON object. A header this large is not a header. */
const SAFETENSORS_MAX_HEADER_BYTES = 100 * 1024 * 1024;
const OPEN_BRACE = 0x7b;

function validateSafetensors(bytes: Uint8Array): ValidationResult {
  if (bytes.length < 9) return fail('safetensors: shorter than its 8-byte header length and opening brace');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const headerLength = view.getBigUint64(0, true);
  // BigInt(0), not a `0n` literal: the frontend compiles this source at target ES2017.
  if (headerLength === BigInt(0)) return fail('safetensors: header length is zero');
  if (headerLength > BigInt(SAFETENSORS_MAX_HEADER_BYTES)) return fail('safetensors: header length is implausibly large');
  if (bytes[8] !== OPEN_BRACE) return fail('safetensors: header is not a JSON object');
  return OK;
}

/** "GGUF" as bytes. */
const GGUF_MAGIC = [0x47, 0x47, 0x55, 0x46];

function hasMagic(bytes: Uint8Array, magic: readonly number[]): boolean {
  return bytes.length >= magic.length && magic.every((byte, i) => bytes[i] === byte);
}

function validateGguf(bytes: Uint8Array): ValidationResult {
  return hasMagic(bytes, GGUF_MAGIC) ? OK : fail('gguf: missing the GGUF magic');
}

/**
 * ONNX is a protobuf `ModelProto` whose first field is `ir_version` (field 1, varint), so a
 * serialised model opens with the tag byte 0x08 and a small positive version.
 */
function validateOnnx(bytes: Uint8Array): ValidationResult {
  if (bytes.length < 2) return fail('onnx: too short to hold an ir_version field');
  if (bytes[0] !== 0x08) return fail('onnx: does not open with the ir_version field tag');
  const version = bytes[1]!;
  if (version === 0 || version > 0x7f) return fail('onnx: ir_version is not a small positive varint');
  return OK;
}

/**
 * `.evermind` packages open with the u32 0x45564d31 ("EVM1"), written through a
 * Uint32Array (memory-engine `evermind/package.ts`), i.e. little-endian on every platform
 * that runs it — so the bytes on disk read "1MVE".
 */
const EVERMIND_MAGIC = 0x45564d31;

function validateEvermind(bytes: Uint8Array): ValidationResult {
  if (bytes.length < 4) return fail('evermind: shorter than its magic');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return view.getUint32(0, true) === EVERMIND_MAGIC ? OK : fail('evermind: missing the EVM1 magic');
}

function validateJson(bytes: Uint8Array): ValidationResult {
  for (const byte of bytes) {
    if (byte === 0x20 || byte === 0x0a || byte === 0x0d || byte === 0x09) continue;
    return byte === OPEN_BRACE ? OK : fail('json: not a JSON object');
  }
  return fail('json: empty');
}

function validateLora(bytes: Uint8Array, context: ValidationContext): ValidationResult {
  const read = readLoraSafetensors(bytes, context);
  return read.ok ? OK : fail(`lora-adapter: ${read.reason}`);
}

/**
 * What a validator may know beyond a file's head: its full size, and (inside a LoRA bundle) the
 * `peft_type` its `adapter_config.json` declares.
 */
export type ValidationContext = LoraSafetensorsContext;

const VALIDATORS: Record<Exclude<ValidatorId, 'per-file'>, (bytes: Uint8Array, context: ValidationContext) => ValidationResult> = {
  safetensors: validateSafetensors,
  gguf: validateGguf,
  onnx: validateOnnx,
  evermind: validateEvermind,
  json: validateJson,
  'lora-safetensors': validateLora,
};

/** Run one validator over a header. `per-file` is not a byte check; use {@link validateArtifactFile}. */
export function validateMagic(validatorId: Exclude<ValidatorId, 'per-file'>, bytes: Uint8Array, context: ValidationContext = {}): ValidationResult {
  return VALIDATORS[validatorId](bytes, context);
}

/** The validator a bundle member's extension names; `null` = an opaque file (tokenizer.model, README). */
export function validatorForPath(path: string): Exclude<ValidatorId, 'per-file'> | null {
  const lower = path.toLowerCase();
  if (lower.endsWith('.safetensors')) return 'safetensors';
  if (lower.endsWith('.gguf')) return 'gguf';
  if (lower.endsWith('.onnx')) return 'onnx';
  if (lower.endsWith('.evermind')) return 'evermind';
  if (lower.endsWith('.json')) return 'json';
  return null;
}

/**
 * Validate one file of an artifact of `format`. A single-file format checks its own magic;
 * a bundle checks a member its registry row names (`memberValidators`, e.g. a LoRA adapter's
 * `adapter_model.safetensors`) with that validator, every other member by its extension, and
 * accepts a member it has no rule for.
 */
export function validateArtifactFile(format: ArtifactFormat, path: string, bytes: Uint8Array, context: ValidationContext = {}): ValidationResult {
  const entry = artifactFormat(format);
  if (entry.validatorId !== 'per-file') return validateMagic(entry.validatorId, bytes, context);
  const name = (path.split('/').pop() ?? path).toLowerCase();
  const validatorId = entry.memberValidators?.[name] ?? validatorForPath(path);
  return validatorId ? validateMagic(validatorId, bytes, context) : OK;
}

export { readGgufArchitecture } from './gguf.js';
