import { describe, expect, it } from 'vitest';
import { buildProjectFactsBlock, recallProjectFacts } from './projectFactsRecall';
import type { Env } from '../../env';

// No AUTH_CACHE_KV and no embedding key: the read-through cache falls through to the loader
// and recall is the lexical arm alone.
const env = {} as Env;

/** db mock for recall: `.select().from().where().orderBy().limit()` → rows (the lexical arm). */
function recallDb(rows: Array<{ key: string; content: string; importance?: number }>) {
  return {
    select: () => ({
      from: () => ({
        where: () => ({
          orderBy: () => ({
            limit: async () => rows.map((row) => ({ expiresAt: null, importance: 0.5, fileAnchors: null, ...row })),
          }),
        }),
      }),
    }),
  } as never;
}

describe('recallProjectFacts relevance (MEM-G001)', () => {
  it('regression: project-fact recall applies the same relevance floor as governed recall', async () => {
    // The ILIKE arm used to match these on the question's stopwords; importance alone ranked them.
    const db = recallDb([
      { key: 'status-page', content: 'The status page is updated whenever an incident affects payments.', importance: 0.9 },
      { key: 'invoice-pdf', content: 'Invoice PDFs are stored in R2 under invoices/<tenant>/<id>.pdf.', importance: 0.5 },
    ]);
    const facts = await recallProjectFacts(env, db, 7, 42, { query: 'where are invoice PDFs stored' });
    expect(facts.map((f) => f.key)).toEqual(['invoice-pdf']);
  });

  it('regression: a project-fact question nothing answers returns nothing', async () => {
    const db = recallDb([
      { key: 'status-page', content: 'The status page is updated whenever an incident affects payments.', importance: 0.9 },
    ]);
    expect(await recallProjectFacts(env, db, 7, 42, { query: 'what is the kubernetes autoscaling limit' })).toEqual([]);
  });

  it('keeps the importance-first listing for a query with no content terms', async () => {
    const db = recallDb([
      { key: 'casual', content: 'was once here.', importance: 0.2 },
      { key: 'invariant', content: 'never do this.', importance: 0.95 },
    ]);
    const facts = await recallProjectFacts(env, db, 7, 42, { query: 'what is the' });
    expect(facts.map((f) => f.key)).toEqual(['invariant', 'casual']);
  });

  it('regression: the run-context block keeps an unrelated durable fact while the query recall path floors it', async () => {
    const rows = [
      { key: 'currency-cents', content: 'All money amounts are stored as integer cents; never use floats.', importance: 0.9 },
    ];
    const question = 'the run store drops a steer';
    // A query answer: the durable fact does not answer the question, so it is floored out.
    expect(await recallProjectFacts(env, recallDb(rows), 7, 42, { query: question })).toEqual([]);
    // The run-start memory block lists durable facts by importance whatever the question.
    const block = await buildProjectFactsBlock(env, recallDb(rows), 7, 42, question, { readFileHash: async () => null });
    expect(block).toContain('All money amounts are stored as integer cents');
  });
});
