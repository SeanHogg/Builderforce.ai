import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RepoReadContext } from '../repos/readRepoContents';

/** A fake tarball: the body carries the files of one side. A file may declare a size and be read at that size (the size cap). */
type FakeBody = { files: Record<string, string | { size: number }> };
const hoisted = vi.hoisted(() => ({
  trees: {} as Record<string, Record<string, string | { size: number }>>,
  tarballFetches: [] as string[],
  reads: [] as string[],
  store: new Map<string, unknown>(),
  failTarball: undefined as string | undefined,
}));

vi.mock('../repos/readRepoContents', () => ({
  resolveRepoCommitSha: async (ctx: { ref: string }) => ({ ok: true, sha: `sha-${ctx.ref}` }),
  fetchRepoTarball: async (_ctx: unknown, sha: string) => {
    hoisted.tarballFetches.push(sha);
    if (hoisted.failTarball) return { ok: false, reason: hoisted.failTarball };
    return { ok: true, body: { files: hoisted.trees[sha.replace('sha-', '')] ?? {} } satisfies FakeBody };
  },
  listRepoTree: async (ctx: { ref: string }) => ({ ok: true, paths: Object.keys(hoisted.trees[ctx.ref.replace('sha-', '')] ?? {}), truncated: false }),
  readRepoFile: async (ctx: { ref: string }, path: string) => {
    const content = hoisted.trees[ctx.ref]?.[path];
    return typeof content !== 'string' ? { ok: false, reason: `file not found on ${ctx.ref}` } : { ok: true, content, truncated: false };
  },
}));

vi.mock('../repos/tarballFiles', () => ({
  tarballFiles: async function* (body: FakeBody) {
    for (const [path, spec] of Object.entries(body.files)) {
      const data = typeof spec === 'string' ? new TextEncoder().encode(spec) : new Uint8Array(spec.size).fill(97);
      yield { path, size: data.length, type: 'file', read: async () => { hoisted.reads.push(path); return data; } };
    }
  },
}));

vi.mock('../../infrastructure/cache/readThroughCache', () => ({
  getOrSetCached: async (_env: unknown, key: string, loader: () => Promise<unknown>) => {
    if (hoisted.store.has(key)) return hoisted.store.get(key);
    const value = await loader();
    hoisted.store.set(key, value);
    return value;
  },
}));

vi.mock('../observability/caughtErrorReporter', () => ({ reportCaughtError: vi.fn() }));

const { DUPLICATES_VERSION } = await import('@builderforce/agent-tools/run-delta');
const { fnv1a64Hex } = await import('@builderforce/code/hash');
const { createCloudDuplicates } = await import('./cloudSideTree');

const ctx = (ref: string): RepoReadContext => ({ provider: 'github', host: null, owner: 'o', repo: 'r', token: 't', ref });
const SLUGIFY = [
  'export function slugify(input: string): string {',
  "  const parts = input.toLowerCase().split(/[^a-z0-9]+/);",
  '  const kept: string[] = [];',
  '  for (const part of parts) {',
  '    if (part.length === 0) continue;',
  '    kept.push(part);',
  '  }',
  "  const joined = kept.join('-');",
  '  if (joined.length > 60) return joined.slice(0, 60);',
  '  return joined;',
  '}',
  '',
].join('\n');
/** A companion test of `a.ts` titled `title`. */
const slugTest = (title: string) => `import { slugify } from './a';\nit('${title}', () => { expect(slugify('A b')).toBe('a-b'); });\n`;

const { parseSync } = await import('oxc-parser');
// The native parser (the Worker binds oxc's wasm build; both are oxc-parser 0.161.0).
const parse = (path: string, source: string) => parseSync(path, source);
const duplicates = (onError = vi.fn()) => ({ onError, dup: createCloudDuplicates({ before: ctx('base'), after: ctx('branch'), env: undefined, parse, onError }) });

beforeEach(() => {
  hoisted.trees = {};
  hoisted.tarballFetches.length = 0;
  hoisted.reads.length = 0;
  hoisted.failTarball = undefined;
  hoisted.store.clear();
});

describe('createCloudDuplicates', () => {
  it('regression: the tarball is stream-filtered to the scoped dirs: bytes outside them are never read', async () => {
    hoisted.trees.base = {
      'pkg/package.json': '{}', 'pkg/src/a.ts': SLUGIFY, 'other/b.ts': SLUGIFY, 'pkg/logo.png': 'binary', 'pkg/node_modules/x/i.js': 'x',
    };
    const { dup } = duplicates();
    const result = await dup.analyze(['pkg'])('before', 'duplicates');
    expect(result.status).toBe('ok');
    expect(hoisted.reads).toEqual(['pkg/src/a.ts']);
  });

  it('regression: each side is extracted once per commit sha for the run, however many stop asks follow', async () => {
    hoisted.trees.base = { 'pkg/src/a.ts': SLUGIFY };
    hoisted.trees.branch = { 'pkg/src/a.ts': SLUGIFY, 'pkg/src/b.ts': SLUGIFY };
    const { dup } = duplicates();
    for (let ask = 0; ask < 3; ask += 1) {
      await dup.analyze(['pkg'])('before', 'duplicates');
      await dup.analyze(['pkg'])('after', 'duplicates');
    }
    expect([...hoisted.tarballFetches].sort()).toEqual(['sha-base', 'sha-branch']);
  });

  it('regression: ONE cached result per side, keyed by version, sha and scope; a later run of the same shas costs no extraction', async () => {
    hoisted.trees.base = { 'pkg/src/a.ts': SLUGIFY };
    hoisted.trees.branch = { 'pkg/src/a.ts': SLUGIFY, 'pkg/src/b.ts': SLUGIFY };
    await (async () => {
      const { dup } = duplicates();
      await dup.analyze(['pkg'])('before', 'duplicates');
      await dup.analyze(['pkg'])('after', 'duplicates');
    })();
    expect([...hoisted.store.keys()].sort()).toEqual([`dup:${DUPLICATES_VERSION}:sha-base:${fnv1a64Hex('pkg')}`, `dup:${DUPLICATES_VERSION}:sha-branch:${fnv1a64Hex('pkg')}`]);
    // regression: the scope hash is the 64-bit two-lane hash (16 hex chars), not a 32-bit one that collides across scopes.
    expect([...hoisted.store.keys()].every((key) => /:[0-9a-f]{16}$/.test(key))).toBe(true);
    hoisted.tarballFetches.length = 0;
    const { dup: later } = duplicates();
    const after = await later.analyze(['pkg'])('after', 'duplicates');
    expect(after.findings.length).toBeGreaterThan(0);
    expect(hoisted.tarballFetches).toEqual([]);
  });

  it('regression: the two sides are extracted one after the other (a Worker never holds both trees), not interleaved', async () => {
    hoisted.trees.base = { 'pkg/src/a1.ts': SLUGIFY, 'pkg/src/a2.ts': SLUGIFY, 'pkg/src/a3.ts': SLUGIFY };
    hoisted.trees.branch = { 'pkg/src/b1.ts': SLUGIFY, 'pkg/src/b2.ts': SLUGIFY, 'pkg/src/b3.ts': SLUGIFY };
    const { dup } = duplicates();
    const port = dup.analyze(['pkg']);
    await Promise.all([port('before', 'duplicates'), port('after', 'duplicates')]);
    const sides = hoisted.reads.map((path) => path.split('/').pop()![0]);
    expect(sides.join('')).toMatch(/^(a+b+|b+a+)$/);
  });

  it('a result cached from the other side is read as the asking side', async () => {
    hoisted.trees.base = { 'pkg/src/a.ts': SLUGIFY, 'pkg/src/b.ts': SLUGIFY };
    hoisted.trees.branch = hoisted.trees.base;
    const { dup } = duplicates();
    const after = await dup.analyze(['pkg'])('after', 'duplicates');
    const before = await dup.analyze(['pkg'])('before', 'duplicates');
    expect(after.findings[0]!.evidence.every((e) => e.side === 'after')).toBe(true);
    expect(before.findings[0]!.evidence.every((e) => e.side === 'before')).toBe(true);
  });

  it('regression: a side cut short by the size cap is failed / truncated, never ok over a partial tree, and never cached', async () => {
    hoisted.trees.base = Object.fromEntries(Array.from({ length: 130 }, (_, i) => [`pkg/src/f${i}.ts`, { size: 250_000 }]));
    const { dup, onError } = duplicates();
    const result = await dup.analyze(['pkg'])('before', 'duplicates');
    expect(result).toMatchObject({ status: 'failed', reason: 'truncated' });
    expect(onError).toHaveBeenCalled();
    expect(hoisted.store.size).toBe(0);
  });

  it('a tarball that cannot be read is reported and is a failed result (never a silent empty tree)', async () => {
    hoisted.failTarball = 'GitHub 404';
    const { dup, onError } = duplicates();
    const result = await dup.analyze(['pkg'])('before', 'duplicates');
    expect(result.status).toBe('failed');
    expect(String(onError.mock.calls[0]?.[0])).toMatch(/GitHub 404/);
    expect(hoisted.store.size).toBe(0);
  });

  it('regression: a file the parser rejects is not measured, is reported on every measurement, and the result is never stored', async () => {
    hoisted.trees.branch = { 'pkg/src/a.ts': SLUGIFY, 'pkg/src/bad.ts': `${SLUGIFY}\nconst = ;\n` };
    const { dup, onError } = duplicates();
    const first = await dup.analyze(['pkg'])('after', 'duplicates');
    expect(first).toMatchObject({ status: 'ok', findings: [] });
    expect(onError).toHaveBeenCalledTimes(1);
    expect(String(onError.mock.calls[0]![0])).toContain('pkg/src/bad.ts');
    expect(hoisted.store.size).toBe(0);
    await dup.analyze(['pkg'])('after', 'duplicates');
    expect(onError).toHaveBeenCalledTimes(2);
    expect(hoisted.store.size).toBe(0);
  });

  it('answers only the duplicates tool', async () => {
    const { dup } = duplicates();
    expect(await dup.analyze(['pkg'])('before', 'knip')).toMatchObject({ status: 'skipped', reason: 'not-bound' });
  });

  it('lists the package.json paths of the after side from one tree listing, no tarball', async () => {
    hoisted.trees.branch = { 'package.json': '{}', 'packages/app/package.json': '{}', 'packages/app/src/x.ts': 'export {};' };
    const { dup } = duplicates();
    expect(await dup.manifests()).toEqual(['package.json', 'packages/app/package.json']);
    expect(hoisted.tarballFetches).toEqual([]);
  });
});

function health(executionId: number) {
  const db = { select: () => ({ from: () => ({ where: () => ({ limit: async () => [{ settings: '{}' }] }) }) }) };
  return import('./cloudCodeHealth').then(({ cloudCodeHealth }) => cloudCodeHealth({
    db: db as never, env: undefined,
    run: { executionId, tenantId: 1 } as never,
    repoCtx: { ...ctx('branch'), branch: 'branch' } as never,
    baseRef: 'base',
  }));
}

describe('cloudCodeHealth - the one duplicates measurement', () => {
  // The Worker's parse port compiles oxc's ~61 MiB wasm module once, on first use (`oxcParse.ts`), and `cloudCodeHealth` pulls
  // in the standards and rule registries. Pay both once here so each test's own timeout measures the stop, not a cold start
  // (12s+ on a slow host, which timed out whichever test ran first).
  beforeAll(async () => {
    const [{ oxcParse }] = await Promise.all([import('./oxcParse'), import('./cloudCodeHealth')]);
    await oxcParse('warm.ts', 'export {};\n');
  }, 120_000);

  it('regression: cloud run with a surviving duplicate in the touched package reports it in the fix turn', async () => {
    hoisted.trees.base = { 'pkg/package.json': '{}', 'pkg/src/a.ts': SLUGIFY };
    hoisted.trees.branch = { 'pkg/package.json': '{}', 'pkg/src/a.ts': SLUGIFY, 'pkg/src/b.ts': SLUGIFY };
    const stop = await health(1);
    const prompt = await stop({ codeChanged: true, touchedFiles: ['pkg/src/b.ts'], roundsSpent: 0, task: 'Add a slug helper' });
    expect(prompt).toMatch(/duplicate/i);
    expect(prompt).toContain('b.ts');
    expect([...hoisted.tarballFetches].sort()).toEqual(['sha-base', 'sha-branch']);
  });

  it('regression: a CONSOLIDATION run with a PERSISTING survivor gets the consolidation fix turn (lists the copy, delete the others)', async () => {
    // Both copies exist before AND after: the run touched a.ts but left b.ts alive.
    hoisted.trees.base = { 'pkg/package.json': '{}', 'pkg/src/a.ts': SLUGIFY, 'pkg/src/b.ts': SLUGIFY };
    hoisted.trees.branch = { 'pkg/package.json': '{}', 'pkg/src/a.ts': `${SLUGIFY}export const VERSION = 1;\n`, 'pkg/src/b.ts': SLUGIFY };
    const stop = await health(3);
    const prompt = await stop({ codeChanged: true, touchedFiles: ['pkg/src/a.ts'], roundsSpent: 0, task: 'Consolidate the slug helpers into one' });
    expect(prompt).not.toBeNull();
    expect(prompt).toContain('This task is a consolidation');
    expect(prompt).toContain('pkg/src/a.ts');
    expect(prompt).toContain('pkg/src/b.ts');
    expect(prompt).toContain('DELETE the others');
    expect(prompt).not.toContain('not yours to fix');
  });

  it('regression: the same persisting survivor on a NON-consolidation run is not asked to be fixed', async () => {
    // a.ts comes with a companion `regression:` test, so neither `untested-change` nor `regression-test-missing` (standard
    // `tests-added`) has anything to say: only the duplicates measurement is under test.
    hoisted.trees.base = { 'pkg/package.json': '{}', 'pkg/src/a.ts': SLUGIFY, 'pkg/src/b.ts': SLUGIFY };
    hoisted.trees.branch = { 'pkg/package.json': '{}', 'pkg/src/a.ts': `${SLUGIFY}export const VERSION = 1;\n`, 'pkg/src/a.test.ts': slugTest('regression: slugs'), 'pkg/src/b.ts': SLUGIFY };
    const stop = await health(4);
    expect(await stop({ codeChanged: true, touchedFiles: ['pkg/src/a.ts', 'pkg/src/a.test.ts'], roundsSpent: 0, task: 'Bump the version' })).toBeNull();
  });

  it('regression: a behaviour change whose changed test carries no `regression:` title gets the tests-added fix turn', async () => {
    // The cloud stop enforces ENGINEERING_STANDARDS: the same run as above, but its companion test is not a regression test.
    hoisted.trees.base = { 'pkg/package.json': '{}', 'pkg/src/a.ts': SLUGIFY };
    hoisted.trees.branch = { 'pkg/package.json': '{}', 'pkg/src/a.ts': `${SLUGIFY}export const VERSION = 1;\n`, 'pkg/src/a.test.ts': slugTest('slugs') };
    const stop = await health(5);
    const prompt = await stop({ codeChanged: true, touchedFiles: ['pkg/src/a.ts', 'pkg/src/a.test.ts'], roundsSpent: 0, task: 'Bump the version' });
    expect(prompt).toContain('tests-added FAIL:');
    expect(prompt).toContain('regression-test-missing');
    expect(prompt).toContain('pkg/src/a.ts');
  });

  it('a clean run (no copy added) has nothing to fix', async () => {
    hoisted.trees.base = { 'pkg/package.json': '{}', 'pkg/src/a.ts': SLUGIFY };
    hoisted.trees.branch = { 'pkg/package.json': '{}', 'pkg/src/a.ts': SLUGIFY };
    const stop = await health(2);
    expect(await stop({ codeChanged: true, touchedFiles: ['pkg/src/a.ts'], roundsSpent: 0 })).toBeNull();
  });
});
