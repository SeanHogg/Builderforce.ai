import { describe, expect, it } from 'vitest';
import { adapterBaseRef, artifactLoadIdentity, primaryArtifactFile } from './artifactLoadIdentity.js';
import type { ArtifactBase, ArtifactManifest } from './manifest.js';

const HEX = (c: string): string => c.repeat(64);
const LORA: ArtifactManifest = {
  id: 'lora1',
  tenantId: 1,
  format: 'lora-adapter',
  architecture: 'qwen3',
  base: { artifactId: 'base1', revision: 'r1', fingerprint: 'sha256:f' },
  files: [
    { path: 'adapter_model.safetensors', bytes: 4, sha256: HEX('a') },
    { path: 'adapter_config.json', bytes: 7, sha256: HEX('b') },
  ],
  license: 'mit',
  provenance: {},
};
const GGUF: ArtifactManifest = { ...LORA, id: 'm1', format: 'gguf', base: undefined, files: [{ path: 'model.gguf', bytes: 4, sha256: HEX('a') }] };
const HUB: ArtifactBase = { hfRepo: 'Qwen/Qwen3-0.6B', revision: 'r1', fingerprint: 'sha256:f' };
const same = (a: ArtifactManifest, b: ArtifactManifest): boolean => artifactLoadIdentity(a) === artifactLoadIdentity(b);

describe('artifactLoadIdentity', () => {
  it.each<[string, Partial<ArtifactManifest>]>([
    ['another base artifact', { base: { artifactId: 'base2', revision: 'r1', fingerprint: 'sha256:f' } }],
    ['another adapterOf', { adapterOf: 'base2' }],
    ['a hub base', { base: HUB }],
    ['another base revision', { base: { artifactId: 'base1', revision: 'r2', fingerprint: 'sha256:f' } }],
    ['another base fingerprint', { base: { artifactId: 'base1', revision: 'r1', fingerprint: 'sha256:g' } }],
    ['no base', { base: undefined }],
    ['another architecture', { architecture: 'llama' }],
    ['an architecture in another case, which the engine refuses', { architecture: 'Qwen3' }],
    ['another owner', { tenantId: 2 }],
    ['another digest', { files: [{ ...LORA.files[0]!, sha256: HEX('c') }, LORA.files[1]!] }],
    ['another digest algorithm', { files: [{ ...LORA.files[0]!, digestAlg: 'sha256-parts-32MiB' }, LORA.files[1]!] }],
    ['a file less', { files: [LORA.files[0]!] }],
  ])('regression: an adapter with %s is another model', (_what, change) => {
    expect(same(LORA, { ...LORA, ...change })).toBe(false);
  });

  it('regression: a hub base is told apart by its repo, in any case', () => {
    const hub = { ...LORA, base: HUB };
    expect(same(hub, { ...LORA, base: { ...HUB, hfRepo: 'Qwen/Qwen3-1.7B' } })).toBe(false);
    expect(same(hub, { ...LORA, base: { ...HUB, hfRepo: 'qwen/qwen3-0.6b' } })).toBe(true);
  });

  it('regression: a base artifact that adapterOf overrides does not count', () => {
    const over = { ...LORA, adapterOf: 'base1' };
    expect(same(over, { ...over, base: { artifactId: 'other', revision: 'r1', fingerprint: 'sha256:f' } })).toBe(true);
    expect(same(over, LORA)).toBe(true);
  });

  it('regression: licence, provenance, eval summary, trace, file order and a spelled-out default algorithm are the same model', () => {
    const updated: ArtifactManifest = {
      ...LORA,
      license: 'apache-2.0',
      provenance: { jobId: 'j1' },
      traceId: '0123456789abcdef0123456789abcdef',
      metrics: { suite: 'held-out', rows: 1, metrics: { exact: 1 }, scored: true, engine: 'bfi', artifactDigest: 'd' },
      files: [...LORA.files].reverse().map((file) => ({ ...file, digestAlg: 'sha256' as const })),
    };
    expect(same(LORA, updated)).toBe(true);
  });

  it('regression: where a model came from is provenance, not what it loads', () => {
    expect(same(GGUF, { ...GGUF, base: HUB })).toBe(true);
  });

  it('regression: an order that puts another weights file first is another model', () => {
    const [q4, q8, config] = [
      { path: 'q4.gguf', bytes: 4, sha256: HEX('a') },
      { path: 'q8.GGUF', bytes: 8, sha256: HEX('b') },
      { path: 'config.json', bytes: 2, sha256: HEX('c') },
    ];
    const listed = { ...GGUF, files: [q4!, q8!, config!] };
    expect(same(listed, { ...GGUF, files: [config!, q4!, q8!] })).toBe(true);
    expect(same(listed, { ...GGUF, files: [q8!, q4!, config!] })).toBe(false);
  });
});

describe('the choices a loader makes', () => {
  it('adapterBaseRef: adapterOf, else the base artifact, else the hub repo, else none', () => {
    const all = { adapterOf: 'a', baseArtifactId: 'b', baseHfRepo: 'o/r' };
    expect(adapterBaseRef(all)).toEqual({ artifactId: 'a' });
    expect(adapterBaseRef({ ...all, adapterOf: null })).toEqual({ artifactId: 'b' });
    expect(adapterBaseRef({ baseHfRepo: 'o/r' })).toEqual({ hfRepo: 'o/r' });
    expect(adapterBaseRef({})).toBeNull();
  });

  it('primaryArtifactFile: the first file with the format extension; none for a bundle or an unknown format', () => {
    const files = [{ path: 'a.json' }, { path: 'x/M.GGUF' }, { path: 'b.gguf' }];
    expect(primaryArtifactFile('gguf', files)).toBe(files[1]);
    expect(primaryArtifactFile('hf-bundle', files)).toBeUndefined();
    expect(primaryArtifactFile('nope', files)).toBeUndefined();
  });
});
