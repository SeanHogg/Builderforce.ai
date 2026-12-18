/**
 * MEM-04 / MEM-13 admission at the server: a pack whose paths leave the root, or whose rows name a root other than the
 * pack's declared one, is a typed 422 BEFORE any object or row is written — and the root's active state still stands.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { encodePack, type Pack } from '@seanhogg/builderforce-memory/knowledge/pack';
import { atomically, fakeExtracted, fakeLedger, fakeStore, fakeSync, newWorld, type World } from './syncFakes.test-util';
import { extraction, factOf, hashOf, packOf, ROOT, rowsFor, type Rows } from './packFixtures.test-util';

const held = vi.hoisted(() => ({ world: null as null | { facts: Map<string, unknown> } }));
vi.mock('../../llm/projectFactsWrite', () => ({
  upsertProjectFacts: vi.fn(async (_e: unknown, _d: unknown, _t: unknown, _p: unknown, items: Array<{ key: string; content: string; source?: string; opts?: { fileAnchors?: unknown[]; factOrigin?: string } }>) => {
    for (const it of items) {
      held.world!.facts.set(it.key, { key: it.key, content: it.content, source: it.source ?? 'agent', importance: 0.5, origin: it.opts?.factOrigin ?? 'model', fileAnchors: it.opts?.fileAnchors ?? [], createdBy: null });
    }
    return new Set(items.map((i) => i.key));
  }),
  deleteProjectFact: vi.fn(async () => true),
}));
vi.mock('../knowledgeVersion', () => ({ bumpKnowledgeVersion: vi.fn(async () => undefined), knowledgeVersion: vi.fn() }));
vi.mock('../../../infrastructure/auth/superadminFlag', () => ({ resolveIsSuperadmin: vi.fn(async () => false) }));

import { applyKnowledgePack, type ApplyDeps } from './applyKnowledgePack';

let w: World;
const deps = (): ApplyDeps => ({
  env: {} as never, db: {} as never, tenantId: 1, projectId: 2, userId: 'u1', actorRole: 'developer',
  store: fakeStore(w), extracted: fakeExtracted(w), sync: fakeSync(w), ledger: fakeLedger(w), atomically: atomically(w),
});
const apply = async (pack: Pack) => applyKnowledgePack(deps(), { body: await encodePack(pack) });

beforeEach(() => { w = newWorld(); held.world = w as never; });

/** Applies a first good pack, so each refusal is checked against an ACTIVE root that must stay as it was. */
async function activeRoot(): Promise<{ rows: Rows; generation: number; leaves: number }> {
  const rows = rowsFor(2, 1);
  await apply(packOf(rows));
  w.puts.length = 0;
  return { rows, generation: w.roots.get(ROOT)!.generation, leaves: w.leaves.get(ROOT)!.size };
}

async function expectRefusedUntouched(pack: Pack, code: string, before: { generation: number; leaves: number }): Promise<void> {
  await expect(apply(pack)).rejects.toMatchObject({ status: 422, code });
  expect(w.puts).toEqual([]); // no bundle, no snapshot, no staged part
  expect(w.roots.get(ROOT)!.generation).toBe(before.generation);
  expect(w.leaves.get(ROOT)!.size).toBe(before.leaves);
}

describe('traversal paths', () => {
  it.each(['../outside.ts', '/etc/passwd', 'C:/Windows/win.ini', 'src/../../x.ts'])('regression: a file path %s is 422 bad_pack and the active root stands', async (path) => {
    const before = await activeRoot();
    const file = { path, hash: hashOf(50), bytes: 1 };
    const bad: Pack = { rootId: ROOT, baseGeneration: before.generation, files: [file], extracted: [{ kind: 'full', hash: file.hash, entries: [extraction(ROOT, 'src/ok.ts', file.hash)] }], targetDigest: packOf(before.rows).targetDigest };
    await expectRefusedUntouched(bad, 'bad_pack', before);
  });

  it('regression: a fact anchored outside the root is 422 bad_pack', async () => {
    const before = await activeRoot();
    const rows = rowsFor(2, 1);
    await expectRefusedUntouched({ ...packOf({ ...rows, facts: [factOf('claim:x', '../secrets.md')] }), baseGeneration: before.generation }, 'bad_pack', before);
  });

  it('regression: an extracted source outside the root is 422 bad_pack', async () => {
    const before = await activeRoot();
    const hash = hashOf(60);
    const bad: Pack = { rootId: ROOT, baseGeneration: before.generation, extracted: [{ kind: 'full', hash, entries: [extraction(ROOT, '../../etc/hosts', hash)] }], targetDigest: packOf(before.rows).targetDigest };
    await expectRefusedUntouched(bad, 'bad_pack', before);
  });
});

describe('undeclared destination scope', () => {
  it('regression: a scope naming another root is 422 undeclared_scope before any write (the writer\'s root_mismatch ran after the bundle was stored)', async () => {
    const before = await activeRoot();
    const rows = rowsFor(2, 1);
    const pack: Pack = { ...packOf(rows), baseGeneration: before.generation, scope: { rootId: 'ws:someone-else', title: 'x', packs: ['code'], lastDigest: 'abcdef12' } };
    await expectRefusedUntouched(pack, 'undeclared_scope', before);
  });

  it('regression: an extracted entry of another root is 422 undeclared_scope, and the shared body index is untouched', async () => {
    const before = await activeRoot();
    const hash = hashOf(70);
    const indexBefore = new Map(w.index);
    const bad: Pack = { rootId: ROOT, baseGeneration: before.generation, extracted: [{ kind: 'full', hash, entries: [extraction('ws:victim', 'src/a.ts', hash)] }], targetDigest: packOf(before.rows).targetDigest };
    await expectRefusedUntouched(bad, 'undeclared_scope', before);
    expect(w.index).toEqual(indexBefore);
  });
});
