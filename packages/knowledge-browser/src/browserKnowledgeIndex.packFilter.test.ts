/**
 * `browserKnowledgeIndex({ packIds })` — the Evermind pack picker's selection filters the ONE shared
 * knowledge index: a non-empty selection merges only the selected packs; an empty or absent one merges
 * every pack of the project.
 */
import { describe, expect, it, vi } from 'vitest';
import type { KnowledgeClient } from '@builderforce/knowledge-client';
import { KNOWLEDGE_ASK } from '@builderforce/agent-tools/knowledge-index';
import { browserKnowledgeIndex, createBrowserKnowledgePrefetchPort } from './prefetchPort';

const ROOT = 'web:vfs:7';
const DOCS = 'pack:docs';
const LEGAL = 'pack:legal';

function fakeClient(withRoot = true): KnowledgeClient {
  return {
    scopes: vi.fn(async () => [
      ...(withRoot ? [{ rootId: ROOT, title: 'Workspace', packs: ['code'], kind: 'review' as const, lastReviewedAt: '2026-10-01T00:00:00Z' }] : []),
      { rootId: DOCS, title: 'Docs', packs: [], kind: 'pack' as const, lastReviewedAt: '2026-11-02T00:00:00Z' },
      { rootId: LEGAL, title: 'Legal', packs: [], kind: 'pack' as const, lastReviewedAt: '2026-11-01T00:00:00Z' },
    ]),
    search: vi.fn(async (root: string) => [{ id: `src:${root}::a.md`, score: 0.6, tier: 'lexical' as const }]),
    graph: vi.fn(async () => null),
  } as unknown as KnowledgeClient;
}

const searchedRoots = (client: KnowledgeClient) =>
  new Set((client.search as ReturnType<typeof vi.fn>).mock.calls.map((call) => call[0] as string));

describe('browserKnowledgeIndex — pack filter', () => {
  it('searches only the selected packs beside the reviewed root', async () => {
    const client = fakeClient();
    const index = await browserKnowledgeIndex(client, { packIds: [LEGAL] });
    await index!.recall('termination', { k: 4 });
    expect(searchedRoots(client)).toEqual(new Set([ROOT, LEGAL]));
  });

  it('never lets an unselected pack stand in as the primary when the project has no reviewed root', async () => {
    const client = fakeClient(false);
    const index = await browserKnowledgeIndex(client, { packIds: [LEGAL] });
    await index!.recall('termination', { k: 4 });
    expect(searchedRoots(client)).toEqual(new Set([LEGAL]));
  });

  it('is undefined when the project has neither a reviewed root nor any pack', async () => {
    const empty = { scopes: vi.fn(async () => []), search: vi.fn(), graph: vi.fn() } as unknown as KnowledgeClient;
    expect(await browserKnowledgeIndex(empty, { packIds: ['pack:gone'] })).toBeUndefined();
  });

  it('regression: a selection whose packs were all deleted falls back to every pack and is reported', async () => {
    const client = fakeClient(false);
    const report = vi.fn();
    const index = await browserKnowledgeIndex(client, { packIds: ['pack:gone'], report });
    await index!.recall('termination', { k: 4 });
    expect(searchedRoots(client)).toEqual(new Set([DOCS, LEGAL]));
    expect(report).toHaveBeenCalledTimes(1);
    expect(String((report.mock.calls[0] as unknown[])[0])).toContain('pack:gone');
  });

  it('regression: a stale selection is reported once per selection, not on every index build', async () => {
    const report = vi.fn();
    await browserKnowledgeIndex(fakeClient(false), { packIds: ['pack:gone'], report });
    await browserKnowledgeIndex(fakeClient(false), { packIds: ['pack:gone'], report });
    expect(report).toHaveBeenCalledTimes(1);
    await browserKnowledgeIndex(fakeClient(false), { packIds: ['pack:other-gone'], report });
    expect(report).toHaveBeenCalledTimes(2);
  });

  it('regression: a selection with at least one live pack narrows and is not reported', async () => {
    const client = fakeClient();
    const report = vi.fn();
    await (await browserKnowledgeIndex(client, { packIds: [LEGAL, 'pack:gone'], report }))!.recall('termination', { k: 4 });
    expect(searchedRoots(client)).toEqual(new Set([ROOT, LEGAL]));
    expect(report).not.toHaveBeenCalled();
  });

  it('regression: createBrowserKnowledgePrefetchPort asks knowledge.ask over the same selected packs', async () => {
    const client = fakeClient();
    const port = createBrowserKnowledgePrefetchPort({ client, packIds: [LEGAL] });
    await port.executors[KNOWLEDGE_ASK]!.run('what does the lease say about termination?', new AbortController().signal);
    expect(searchedRoots(client).has(LEGAL)).toBe(true);
    expect(searchedRoots(client).has(DOCS)).toBe(false);
  });

  it('regression: the picker selection narrows the recalled packs, an empty selection recalls every pack', async () => {
    const narrowed = fakeClient();
    await (await browserKnowledgeIndex(narrowed, { packIds: [DOCS] }))!.recall('termination', { k: 4 });
    expect(searchedRoots(narrowed).has(DOCS)).toBe(true);
    expect(searchedRoots(narrowed).has(LEGAL)).toBe(false);

    for (const opts of [{ packIds: [] }, {}, undefined]) {
      const all = fakeClient();
      await (await browserKnowledgeIndex(all, opts))!.recall('termination', { k: 4 });
      expect(searchedRoots(all)).toEqual(new Set([ROOT, DOCS, LEGAL]));
    }
  });
});
