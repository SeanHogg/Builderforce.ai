import { URL } from 'node:url';
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { chunkedHarness } from './chunkedUpload/chunkedUploadFakes.testUtil';
import { initUpload } from './chunkedUpload/initUpload';
import { jsonBytes, loraAdapterFiles } from './modelArtifactFakes.testUtil';
import { storeArtifact } from './storeArtifact';
import { checkUploadPaths } from './validateArtifactFiles';

/** The shared golden file sets: what the machine store and bfi judge an installed manifest by. */
const { fileSets } = JSON.parse(readFileSync(new URL('../../../../packages/model-artifact/test-fixtures/manifest-golden.json', import.meta.url), 'utf8')) as {
  fileSets: { valid: Array<{ note: string; files: string[] }>; conflicting: Array<{ note: string; files: string[]; conflict: [string, string] }> };
};

const USER = { tenantId: 7, jobId: null } as const;
const { config, weights } = loraAdapterFiles();

/** An otherwise valid LoRA adapter in `folder`, with `extra` sidecars. */
const adapterWith = (extra: readonly string[], folder = '') => [
  { path: `${folder}adapter_config.json`, bytes: config },
  { path: `${folder}adapter_model.safetensors`, bytes: weights },
  ...extra.map((path) => ({ path, bytes: jsonBytes({ note: path }) })),
];

type AdapterFiles = ReturnType<typeof adapterWith>;

const small = async (files: AdapterFiles) => {
  const h = chunkedHarness();
  const put = vi.spyOn(h.blobs, 'put');
  const result = await storeArtifact(h.deps.store, { tenantId: 7, format: 'lora-adapter', files });
  return { h, put, result };
};

const chunked = async (files: AdapterFiles) => {
  const h = chunkedHarness();
  const create = vi.spyOn(h.multipart, 'create');
  const result = await initUpload(h.deps, { ...USER, createdBy: 'user-1', format: 'lora-adapter', files: files.map((f) => ({ path: f.path, bytes: f.bytes.byteLength })) });
  return { h, create, result };
};

describe('upload path collisions — the rule every installer applies', () => {
  it.each([
    ['a case-only duplicate', ['README.md', 'readme.md']],
    ['an exact duplicate', ['README.md', 'README.md']],
    ['a trailing dot', ['README.md', 'README.md.']],
    ['a trailing space', ['README.md', 'README.md ']],
    ['a nested alias', ['docs/README.md', 'Docs./readme.md']],
    ['a file that is another file\'s folder', ['a.json', 'a.json/config.json']],
    ['a folder that is another file', ['a.json/config.json', 'A.json']],
  ])('regression: the small and the chunked door refuse %s alike, before any storage call', async (_what, extra) => {
    const files = adapterWith(extra);
    const one = await small(files);
    const many = await chunked(files);

    expect(one.result).toMatchObject({ ok: false, code: 'invalid_files', path: extra[1], reason: expect.stringContaining('duplicate file path') });
    expect(many.result).toEqual({ ok: false, code: 'invalid_files', path: extra[1], reason: one.result.ok ? '' : one.result.reason });
    expect(one.put).not.toHaveBeenCalled();
    expect(one.h.repo.rows.size).toBe(0);
    expect(many.create).not.toHaveBeenCalled();
    expect(many.h.sessions.rows.size).toBe(0);
  });

  it('regression: a nested adapter with distinct files stays accepted by both doors', async () => {
    const files = adapterWith(['lora/README.md', 'README.md'], 'lora/');
    expect((await small(files)).result.ok).toBe(true);
    expect((await chunked(files)).result.ok).toBe(true);
  });

  it.each(fileSets.conflicting.map((c) => [c.note, c] as const))('regression: the golden conflicting set is refused: %s', (_note, c) => {
    expect(checkUploadPaths(c.files.map((path) => ({ path, size: 1 })), 10)).toMatchObject({ ok: false, path: c.conflict[1] });
  });

  it.each(fileSets.valid.map((c) => [c.note, c] as const))('regression: the golden valid set is accepted: %s', (_note, c) => {
    expect(checkUploadPaths(c.files.map((path) => ({ path, size: 1 })), 10)).toMatchObject({ ok: true });
  });
});
