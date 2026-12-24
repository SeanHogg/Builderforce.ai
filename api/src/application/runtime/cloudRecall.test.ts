/**
 * OWN-G010 — the cloud binding of the run's knowledge recall port: the project's knowledge index,
 * admitted by the knowledge arm's one rule, and none for a run without a project.
 */
import { describe, expect, it, vi } from 'vitest';
import type { KnowledgeRecallHit, KnowledgeRecallSource } from '../knowledge/knowledgeRecallSource';
import { cloudRecallSource, knowledgeRecallPort } from './cloudRecall';

const hit = (over: Partial<KnowledgeRecallHit>): KnowledgeRecallHit => ({
  tenantId: 3, projectId: 42, rootId: 'cloud:5:', ref: 'src:cloud:5:::docs/a.md', kind: 'file', text: 'card text',
  source: 'docs/a.md', revision: 'abc', importance: 0.5, nodeStale: false, rootStale: false, ...over,
});

/** A fake knowledge port of (3, 42) answering `hits`. */
function fakeSource(hits: KnowledgeRecallHit[], roots = 1): KnowledgeRecallSource & { search: ReturnType<typeof vi.fn> } {
  const search = vi.fn(async () => hits);
  return { tenantId: 3, projectId: 42, search, open: async () => ({ revision: 'r', roots, search }) };
}

describe('knowledgeRecallPort', () => {
  it('reads the project index and keeps only the run’s own live, non-fact, non-secret hits', async () => {
    const source = fakeSource([
      hit({}),
      hit({ projectId: 99, text: 'other project' }),
      hit({ kind: 'fact', text: 'a fact node' }),
      hit({ nodeStale: true, text: 'stale node' }),
      hit({ source: '.env', text: 'secret' }),
      hit({ source: 'docs/b.md', text: 'behind', rootStale: true }),
    ]);
    const hits = await knowledgeRecallPort(source).recall({ query: 'refunds', limit: 8 });
    expect(hits).toEqual([{ text: 'card text', source: 'docs/a.md' }, { text: 'behind', source: 'docs/b.md', stale: true }]);
    expect(source.search).toHaveBeenCalledWith('refunds', 8);
  });

  it('answers nothing for an empty query or a project with no indexed root', async () => {
    expect(await knowledgeRecallPort(fakeSource([hit({})])).recall({ query: '  ', limit: 8 })).toEqual([]);
    const empty = fakeSource([hit({})], 0);
    expect(await knowledgeRecallPort(empty).recall({ query: 'q', limit: 8 })).toEqual([]);
    expect(empty.search).not.toHaveBeenCalled();
  });
});

describe('cloudRecallSource', () => {
  it('binds no port for a run without a project', () => {
    expect(cloudRecallSource({} as never, {} as never, 3, null)).toBeUndefined();
    expect(cloudRecallSource({} as never, {} as never, 3, 0)).toBeUndefined();
  });
});
