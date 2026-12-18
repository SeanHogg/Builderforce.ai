import { describe, expect, it } from 'vitest';
import { BROWSER_KNOWLEDGE_REGISTRY } from './prefetchPort';

describe('the browser PreFetch registry: context rows', () => {
  it('regression: the web registry offers no rows with no web executor (no workspace context rows, no memory row)', () => {
    const ids = BROWSER_KNOWLEDGE_REGISTRY.map((a) => a.id);
    for (const id of ['symbols.where-defined', 'context.pre-search', 'memory.answer']) expect(ids).not.toContain(id);
  });
});
