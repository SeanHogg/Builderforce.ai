import { describe, expect, it } from 'vitest';
import { manifestFilesDeclareAgents, readWorkforceRunSpec, WORKFORCE_SPEC_LIMITS } from './sessionContainerWorkforceSpec';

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

describe('manifestFilesDeclareAgents', () => {
  it('is the runtime\'s test: an agents record with at least one agent', () => {
    expect(manifestFilesDeclareAgents({ 'builderforce.json': MANIFEST })).toBe(true);
    expect(manifestFilesDeclareAgents({ 'builderforce.json': JSON.stringify({ agents: {} }) })).toBe(false);
    expect(manifestFilesDeclareAgents({ 'builderforce.json': JSON.stringify({ name: 'x' }) })).toBe(false);
  });

  it('is false for no manifest or one that does not parse (the board-driven run covers it)', () => {
    expect(manifestFilesDeclareAgents({})).toBe(false);
    expect(manifestFilesDeclareAgents({ 'builderforce.json': '{nope' })).toBe(false);
  });
});

describe('readWorkforceRunSpec', () => {
  it('regression: a session whose app declares agents gets a workforce spec (project files for the container), not a board-only run', async () => {
    const files = { 'builderforce.json': MANIFEST, 'src/index.ts': 'export {}', 'logo.png': 'binary', 'node_modules/x/index.js': 'x' };
    const spec = await readWorkforceRunSpec({ projectIdOf: async () => 9, bucket: bucketOf(9, files) }, 's-1');
    expect(spec?.projectId).toBe(9);
    expect(Object.keys(spec?.files ?? {}).sort()).toEqual(['builderforce.json', 'src/index.ts']);
  });

  it('is null (the board-driven run) when the app declares no agents, has no project, or storage is unbound', async () => {
    expect(await readWorkforceRunSpec({ projectIdOf: async () => 9, bucket: bucketOf(9, { 'builderforce.json': '{}' }) }, 's')).toBeNull();
    expect(await readWorkforceRunSpec({ projectIdOf: async () => null, bucket: bucketOf(9, {}) }, 's')).toBeNull();
    expect(await readWorkforceRunSpec({ projectIdOf: async () => 9, bucket: undefined }, 's')).toBeNull();
  });

  it('skips a file over the per-file cap but never the manifest', async () => {
    const big = 'x'.repeat(WORKFORCE_SPEC_LIMITS.fileBytes + 1);
    const spec = await readWorkforceRunSpec({ projectIdOf: async () => 9, bucket: bucketOf(9, { 'big.txt': big, 'builderforce.json': MANIFEST }) }, 's');
    expect(Object.keys(spec?.files ?? {})).toEqual(['builderforce.json']);
  });
});
