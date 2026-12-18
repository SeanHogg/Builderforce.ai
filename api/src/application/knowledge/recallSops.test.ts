import { describe, it, expect } from 'vitest';
import { recallSops } from './recallSops';

interface Row { id: string; tenantId: number; title: string; docType: string; summary: string | null; content: string }

/** A Drizzle double for the one SOP read: returns `rows` regardless of the WHERE clause,
 *  so the tests below exercise the retriever-level scope, not the SQL one. */
function sopDb(rows: Row[]) {
  return {
    select: () => ({ from: () => ({ where: () => ({ orderBy: () => ({ limit: async () => rows }) }) }) }),
  } as never;
}

const own: Row[] = [
  { id: 's1', tenantId: 1, title: 'Incident triage', docType: 'sop', summary: null, content: 'Page the on-call engineer, then open an incident channel.' },
  { id: 's2', tenantId: 1, title: 'Expense claims', docType: 'process', summary: 'Receipts', content: 'Submit receipts monthly.' },
];

describe('recallSops', () => {
  it('returns the most relevant SOPs with excerpts', async () => {
    const hits = await recallSops(sopDb(own), 1, 'incident on-call');
    expect(hits.map((h) => h.id)).toEqual(['s1']);
    expect(hits[0]).toMatchObject({ title: 'Incident triage', docType: 'sop' });
    expect(hits[0]?.excerpt).toContain('on-call');
  });

  it('returns [] for an empty query or no overlap', async () => {
    expect(await recallSops(sopDb(own), 1, '  ')).toEqual([]);
    expect(await recallSops(sopDb(own), 1, 'zzzz')).toEqual([]);
  });

  it('regression: a cross-tenant SOP never comes back, even if the read returns it', async () => {
    const foreign: Row = { id: 'x9', tenantId: 2, title: 'Incident incident incident', docType: 'sop', summary: null, content: 'incident on-call incident' };
    const hits = await recallSops(sopDb([...own, foreign]), 1, 'incident on-call');
    expect(hits.map((h) => h.id)).not.toContain('x9');
    expect(hits.map((h) => h.id)).toEqual(['s1']);
  });
});
