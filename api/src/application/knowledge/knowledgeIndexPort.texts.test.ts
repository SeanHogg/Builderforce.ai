/**
 * MEM-02 — the ref → card text map recall reads hit text from: built once per graph digest from
 * the cards, served from the cache after, and shared with the index build of the same call.
 */
import { describe, expect, it, vi } from 'vitest';
import type { IndexDoc, KnowledgeGraph } from '@seanhogg/builderforce-memory/knowledge';

const m = vi.hoisted(() => ({ graph: null as unknown, toCards: vi.fn() }));

vi.mock('./getKnowledgeGraph', () => ({ getKnowledgeGraph: async () => m.graph }));
vi.mock('@seanhogg/builderforce-memory/knowledge', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@seanhogg/builderforce-memory/knowledge')>()),
  toCards: (...a: unknown[]) => m.toCards(...a),
}));

import { knowledgeCardTexts, knowledgeCardTextsKey, searchKnowledgeGraph, type KnowledgeIndexPort } from './knowledgeIndexPort';

const SCOPE = { namespace: '3/42', rootId: 'repo', digest: 'd1' };
const card = (id: string, text: string): IndexDoc => ({ id, text } as IndexDoc);

describe('knowledgeCardTexts', () => {
  it('maps every card id to its text and builds it once per digest', async () => {
    const cards = vi.fn(() => [card('a', 'alpha'), card('b', 'beta')]);
    expect(await knowledgeCardTexts(SCOPE, cards)).toEqual({ a: 'alpha', b: 'beta' });
    expect(await knowledgeCardTexts(SCOPE, cards)).toEqual({ a: 'alpha', b: 'beta' });
    expect(cards).toHaveBeenCalledTimes(1);
  });

  it('keys each graph digest apart', async () => {
    expect(knowledgeCardTextsKey(SCOPE)).not.toBe(knowledgeCardTextsKey({ ...SCOPE, digest: 'd2' }));
    await knowledgeCardTexts(SCOPE, () => [card('a', 'old')]);
    expect(await knowledgeCardTexts({ ...SCOPE, digest: 'd2' }, () => [card('a', 'new')])).toEqual({ a: 'new' });
  });
});

describe('searchKnowledgeGraph', () => {
  it('regression: derives the cards once for an index build and a text map that both miss', async () => {
    m.graph = { scope: { rootId: 'repo', packs: [], digest: 'g1' }, nodes: [], edges: [] } as unknown as KnowledgeGraph;
    m.toCards.mockReturnValue([card('src:repo::a.md', 'a.md deploy window')]);
    const index: KnowledgeIndexPort = {
      async load(_scope, docs) {
        await docs();
        return { search: async () => [{ id: 'src:repo::a.md', score: 1 }], tiers: () => [], digest: () => 'idx' } as never;
      },
    };
    const found = await searchKnowledgeGraph({ graph: { tenantId: 3, projectId: 42 } as never, index }, { rootId: 'repo', query: 'deploy', k: 5 });
    expect(await found?.texts()).toEqual({ 'src:repo::a.md': 'a.md deploy window' });
    expect(m.toCards).toHaveBeenCalledTimes(1);
  });
});
