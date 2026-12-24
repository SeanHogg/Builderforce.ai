/**
 * OWN-G010 — `browserKnowledgeIndex`, extracted from the PrefetchPort's `knowledge.ask` so the run's
 * knowledge recall port reads the SAME index: the newest reviewed root's search, nothing for a project
 * with no knowledge.
 */
import { describe, expect, it, vi } from 'vitest';
import type { KnowledgeClient } from '@builderforce/knowledge-client';
import { browserKnowledgeIndex } from './prefetchPort';

const ROOT = 'web:upload:contracts';

function fakeClient(overrides: Partial<KnowledgeClient> = {}): KnowledgeClient {
  return {
    scopes: vi.fn(async () => [
      { rootId: 'web:vfs:7', title: 'Workspace', packs: ['code'], lastReviewedAt: '2026-10-01T00:00:00Z' },
      { rootId: ROOT, title: 'contracts', packs: ['docs'], lastReviewedAt: '2026-10-20T00:00:00Z' },
    ]),
    search: vi.fn(async () => [{ id: `src:${ROOT}::lease.md`, score: 0.5, tier: 'lexical' as const }]),
    graph: vi.fn(async () => ({
      scope: { rootId: ROOT, packs: ['docs'], digest: 'd1' },
      nodes: [{ ref: `src:${ROOT}::lease.md`, kind: 'file', label: 'lease.md', pack: 'docs', importance: 0.5, origin: 'extracted' }],
      edges: [],
      findings: [],
      stats: { sources: 1, nodes: 1, edges: 0, stale: 0, truncated: false },
    })),
    ...overrides,
  } as unknown as KnowledgeClient;
}

describe('browserKnowledgeIndex', () => {
  it('searches the newest reviewed root', async () => {
    const client = fakeClient();
    const index = await browserKnowledgeIndex(client);
    const recall = await index!.recall('termination', { k: 4 });
    expect(client.search).toHaveBeenCalledWith(ROOT, 'termination', 4);
    expect(recall.hits[0]).toMatchObject({ id: `src:${ROOT}::lease.md`, path: 'lease.md', meta: { label: 'lease.md' } });
  });

  it('is undefined for a project with no reviewed root and no pack', async () => {
    expect(await browserKnowledgeIndex(fakeClient({ scopes: vi.fn(async () => []) }))).toBeUndefined();
  });
});
