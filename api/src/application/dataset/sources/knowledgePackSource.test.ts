import { describe, expect, it } from 'vitest';
import { factGroup, factQuestion, factSubject, knowledgePackSource, knowledgeRows } from './knowledgePackSource';
import { fakeSourcePorts, storedFact } from '../datasetFakes.testUtil';
import type { DatasetSourceInput } from './datasetSource';

const input = (options: Record<string, unknown> = {}): DatasetSourceInput => ({ tenantId: 7, projectId: 3, name: null, method: 'lora', options });

describe('knowledge-pack source', () => {
  it('names a fact by its entity, else its anchored file, else its source', () => {
    expect(factSubject(storedFact('ent:docs:Refund Policy', 'x'))).toBe('Refund Policy');
    expect(factSubject(storedFact('claim:1', 'x', 'a/b.md'))).toBe('a/b.md');
    expect(factSubject(storedFact('claim:2', 'x'))).toBe('src:root');
  });

  it('groups facts by their source document, so one document never straddles the split', () => {
    expect(factGroup('docs', storedFact('claim:1', 'x', 'a.md'))).toBe(factGroup('docs', storedFact('claim:2', 'y', 'a.md')));
    expect(factGroup('docs', storedFact('claim:1', 'x', 'a.md'))).not.toBe(factGroup('docs', storedFact('claim:3', 'z', 'b.md')));
  });

  it('is deterministic: the same facts always make the same rows', () => {
    const facts = [storedFact('claim:1', 'One.', 'a.md'), storedFact('claim:1', 'dup', 'a.md'), storedFact('claim:2', '', 'b.md')];
    const first = knowledgeRows({ rootId: 'docs', title: 'Docs' }, facts, new Set());
    const second = knowledgeRows({ rootId: 'docs', title: 'Docs' }, facts, new Set());
    expect(first).toEqual(second);
    expect(first.rows).toEqual([{ instruction: factQuestion('Docs', 'a.md'), output: 'One.', group: 'docs::a.md' }]);
    expect(first.corpus).toEqual([{ text: 'One.', group: 'docs::a.md' }]);
  });

  it('reads only the requested roots', async () => {
    const { ports } = fakeSourcePorts({
      scopes: [{ rootId: 'a', title: 'A' }, { rootId: 'b', title: 'B' }],
      facts: { a: [storedFact('claim:a', 'from a', 'a.md')], b: [storedFact('claim:b', 'from b', 'b.md')] },
    });
    const out = await knowledgePackSource.collect(input({ rootIds: ['b'] }), ports);
    expect(out.ok && out.rows.map((r) => r.output)).toEqual(['from b']);
  });

  it('refuses when the project has no facts', async () => {
    const out = await knowledgePackSource.collect(input(), fakeSourcePorts({ scopes: [{ rootId: 'a', title: 'A' }], facts: {} }).ports);
    expect(out).toMatchObject({ ok: false, code: 'empty' });
  });
});
