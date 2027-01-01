import { describe, expect, it } from 'vitest';
import { readWorkforceRunSpec, WORKFORCE_SPEC_LIMITS } from './workforceRunSpec';

const MANIFEST = JSON.stringify({ name: 'app', agents: { executive: { role: 'lead' } } });

/** An R2 bucket holding `files` (path → text), keyed like the workspace store (`…projects/<projectId>/<path>`). */
function bucketOf(projectId: number, files: Record<string, string>): R2Bucket {
  const marker = `projects/${projectId}/`;
  return {
    list: async (options?: { prefix?: string }) => ({
      objects: Object.entries(files).map(([path, text]) => ({ key: `${options?.prefix ?? marker}${path}`, size: text.length, etag: 'e' })),
    }),
    get: async (key: string) => {
      const path = key.slice(key.indexOf(marker) + marker.length);
      return path in files ? { text: async () => files[path] } : null;
    },
  } as unknown as R2Bucket;
}

describe('readWorkforceRunSpec', () => {
  it('regression: a session whose app declares agents gets a workforce spec (project files for the container), not a board-only run', async () => {
    const files = { 'builderforce.json': MANIFEST, 'src/index.ts': 'export {}', 'logo.png': 'binary', 'node_modules/x/index.js': 'x' };
    const spec = await readWorkforceRunSpec({ projectIdOf: async () => 9, bucket: bucketOf(9, files) }, 's-1');
    expect(spec?.projectId).toBe(9);
    expect(Object.keys(spec?.files ?? {}).sort()).toEqual(['builderforce.json', 'src/index.ts']);
  });

  it('regression: names the agents the manifest declares, so the container relays canvas calls for them only', async () => {
    const spec = await readWorkforceRunSpec({ projectIdOf: async () => 9, bucket: bucketOf(9, { 'builderforce.json': MANIFEST }) }, 's');
    expect(spec?.agentRefs).toEqual(['executive', 'manifest:executive']);
  });

  it('is null (the board-driven run) when the app declares no agents, has no project, or storage is unbound', async () => {
    expect(await readWorkforceRunSpec({ projectIdOf: async () => 9, bucket: bucketOf(9, { 'builderforce.json': '{}' }) }, 's')).toBeNull();
    expect(await readWorkforceRunSpec({ projectIdOf: async () => null, bucket: bucketOf(9, {}) }, 's')).toBeNull();
    expect(await readWorkforceRunSpec({ projectIdOf: async () => 9, bucket: undefined }, 's')).toBeNull();
  });

  it('regression: the manifest is read through the one manifest port, and an unparseable one is a board-only run', async () => {
    expect(await readWorkforceRunSpec({ projectIdOf: async () => 9, bucket: bucketOf(9, { 'builderforce.json': '{nope' }) }, 's')).toBeNull();
    expect(await readWorkforceRunSpec({ projectIdOf: async () => 9, bucket: bucketOf(9, { 'builderforce.json': JSON.stringify({ agents: {} }) }) }, 's')).toBeNull();
  });

  it('skips a file over the per-file cap but never the manifest', async () => {
    const big = 'x'.repeat(WORKFORCE_SPEC_LIMITS.fileBytes + 1);
    const spec = await readWorkforceRunSpec({ projectIdOf: async () => 9, bucket: bucketOf(9, { 'big.txt': big, 'builderforce.json': MANIFEST }) }, 's');
    expect(Object.keys(spec?.files ?? {})).toEqual(['builderforce.json']);
  });
});
