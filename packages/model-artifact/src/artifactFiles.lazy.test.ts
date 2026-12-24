/**
 * regression (Own Model review, item 4): the format validator no longer needs every header at
 * once. `validateArtifactFilesLazily` asks for ONE file's header at a time and keeps only the
 * per-file summary the cross-file rules read (a config's `peft_type`, a GGUF's architecture), and
 * it answers exactly as `validateArtifactFiles` does over the same bytes.
 */
import { describe, expect, it } from 'vitest';
import { validateArtifactFiles, validateArtifactFilesLazily, type ArtifactFileInput } from './artifactFiles';

const enc = (s: string): Uint8Array => new TextEncoder().encode(s);

function safetensors(header: Record<string, unknown>, payloadBytes = 8): Uint8Array {
  const json = enc(JSON.stringify(header));
  const bytes = new Uint8Array(8 + json.length + payloadBytes);
  new DataView(bytes.buffer).setBigUint64(0, BigInt(json.length), true);
  bytes.set(json, 8);
  return bytes;
}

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

/** A reader that records each request and the most reads ever in flight together. */
function headReader(files: readonly ArtifactFileInput[]) {
  const reads: string[] = [];
  let inFlight = 0;
  let maxInFlight = 0;
  const read = async (file: { path: string }) => {
    inFlight += 1;
    maxInFlight = Math.max(maxInFlight, inFlight);
    reads.push(file.path);
    await Promise.resolve();
    inFlight -= 1;
    return files.find((f) => f.path === file.path)!.bytes;
  };
  return { read, reads, maxInFlight: () => maxInFlight };
}

const PEFT_WEIGHTS = safetensors({ __metadata__: { format: 'pt' }, 'm.lora_A.weight': { data_offsets: [0, 4] }, 'm.lora_B.weight': { data_offsets: [4, 8] } });

describe('validateArtifactFilesLazily', () => {
  it('regression: the bundle cross-file rule fires from the config SUMMARY — PEFT weights pass only beside a LORA config', async () => {
    const ok: ArtifactFileInput[] = [
      { path: 'adapter_config.json', bytes: enc('{"peft_type":"LORA","r":8}') },
      { path: 'adapter_model.safetensors', bytes: PEFT_WEIGHTS },
    ];
    const reader = headReader(ok);
    expect(await validateArtifactFilesLazily('lora-adapter', ok.map(({ path }) => ({ path })), reader.read)).toEqual({ ok: true, primary: null, architecture: null });
    // The config is read first (its summary), then every file once more for its own rule.
    expect(reader.reads).toEqual(['adapter_config.json', 'adapter_config.json', 'adapter_model.safetensors']);
    expect(reader.maxInFlight()).toBe(1);

    const noPeft: ArtifactFileInput[] = [{ path: 'adapter_config.json', bytes: enc('{"r":8}') }, ok[1]!];
    const refused = await validateArtifactFilesLazily('lora-adapter', noPeft.map(({ path }) => ({ path })), headReader(noPeft).read);
    expect(refused).toMatchObject({ ok: false, path: 'adapter_model.safetensors' });
  });

  it('regression: the GGUF architecture rule fires from the primary SUMMARY after the sidecars are checked', async () => {
    const named = [{ path: 'm.gguf', bytes: gguf('qwen35') }];
    expect(await validateArtifactFilesLazily('gguf', [{ path: 'm.gguf' }], headReader(named).read)).toEqual({ ok: true, primary: 'm.gguf', architecture: 'qwen35' });
    const unnamed = [{ path: 'm.gguf', bytes: gguf() }];
    expect(await validateArtifactFilesLazily('gguf', [{ path: 'm.gguf' }], headReader(unnamed).read)).toMatchObject({ ok: false, path: 'm.gguf' });
  });

  it('path-only refusals read no header at all', async () => {
    const reader = headReader([]);
    expect(await validateArtifactFilesLazily('lora-adapter', [{ path: 'adapter_config.json' }], reader.read)).toEqual({
      ok: false, reason: 'lora-adapter: missing adapter_model.safetensors',
    });
    expect(await validateArtifactFilesLazily('gguf', [{ path: 'a.gguf' }, { path: 'b.gguf' }], reader.read)).toMatchObject({ ok: false });
    expect(reader.reads).toEqual([]);
  });

  it('a file whose header was not kept refuses the set, naming it', async () => {
    expect(await validateArtifactFilesLazily('gguf', [{ path: 'm.gguf' }], async () => null)).toMatchObject({ ok: false, path: 'm.gguf' });
  });

  it('answers exactly as the in-hand validator over the same bytes', async () => {
    const cases: Array<[Parameters<typeof validateArtifactFiles>[0], ArtifactFileInput[]]> = [
      ['evermind', [{ path: 'model.evermind', bytes: new Uint8Array([...le(0x45564d31, 4), ...le(1, 4), ...le(2, 4)]) }, { path: 'tokenizer.json', bytes: enc('not json') }]],
      ['gguf', [{ path: 'm.gguf', bytes: gguf('qwen3') }, { path: 'notes.txt', bytes: enc('hi') }]],
      ['lora-adapter', [{ path: 'adapter_config.json', bytes: enc('{"peft_type":"LORA"}') }, { path: 'adapter_model.safetensors', bytes: safetensors({ __metadata__: {}, 'model.weight': { data_offsets: [0, 8] } }) }]],
      ['onnx', [{ path: 'm.onnx', bytes: enc('GGUF') }]],
    ];
    for (const [format, files] of cases) {
      expect(await validateArtifactFilesLazily(format, files.map(({ path }) => ({ path })), headReader(files).read)).toEqual(validateArtifactFiles(format, files));
    }
  });
});
