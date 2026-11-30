import { describe, expect, it } from 'vitest';
import { PgDialect } from 'drizzle-orm/pg-core';
import type { SQL } from 'drizzle-orm';
import { agentMemory, runDeltaFindings } from '../../infrastructure/database/schema';
import { MEMORY_EMBEDDING_DIMS, MEMORY_EMBEDDING_FINGERPRINT } from './memoryEmbedding';
import { annRecallProject, annRecallScoped, staleEmbeddings, staleVector } from './memorySemanticRecall';

const dialect = new PgDialect();
const render = (where: SQL): { sql: string; params: unknown[] } => dialect.sqlToQuery(where);

/** A db double recording the `where` of the one select the code builds. */
function capturingDb(rows: unknown[] = []) {
  const captured: { where?: SQL } = {};
  const chain = {
    from: () => chain,
    where: (w: SQL) => { captured.where = w; return chain; },
    orderBy: () => chain,
    limit: async () => rows,
  };
  return { db: { select: () => chain } as never, captured };
}

const literal = `[${Array.from({ length: MEMORY_EMBEDDING_DIMS }, () => '0').join(',')}]`;

describe('staleVector — the one claim predicate', () => {
  it('regression: a legacy row with NO fingerprint, and a row with ANOTHER embedder\'s, are both stale; the current one is not', () => {
    const { sql, params } = render(staleVector(agentMemory.embedding1024Fingerprint)!);
    expect(sql).toMatch(/"embedding_1024_fingerprint" is null/i);
    expect(sql).toMatch(/"embedding_1024_fingerprint" <> \$1/);
    expect(params).toEqual([MEMORY_EMBEDDING_FINGERPRINT]);
  });
});

describe('ANN reads only rows whose fingerprint is current', () => {
  it('regression: the scoped store compares the query vector with current rows only (stale and legacy rows are left to the lexical arm)', async () => {
    const { db, captured } = capturingDb();
    await annRecallScoped(db, 1, [{ kind: 'tenant', id: 1 }], literal, 5);
    const { sql, params } = render(captured.where!);
    expect(sql).toMatch(/"embedding_1024_fingerprint" = \$\d+/);
    expect(params).toContain(MEMORY_EMBEDDING_FINGERPRINT);
    expect(sql).not.toMatch(/embedding_model|embedding_1024_model/);
  });

  it('regression: the project store does the same', async () => {
    const { db, captured } = capturingDb();
    await annRecallProject(db, 1, 2, literal, 5, 'qa-cache');
    const { sql, params } = render(captured.where!);
    expect(sql).toMatch(/"embedding_1024_fingerprint" = \$\d+/);
    expect(params).toContain(MEMORY_EMBEDDING_FINGERPRINT);
  });
});

describe('staleEmbeddings — the keyset claim', () => {
  it('claims stale rows after the cursor, as a declared cross-tenant sweep', async () => {
    const { db, captured } = capturingDb([{ id: 'b', key: 'k', content: 'c' }]);
    const out = await staleEmbeddings(db, 'agent_memory', 'a', 10);
    expect(out).toEqual([{ id: 'b', key: 'k', content: 'c' }]);
    const { sql, params } = render(captured.where!);
    expect(sql).toMatch(/"embedding_1024_fingerprint" is null/i);
    expect(sql).toMatch(/"id" > \$/);
    expect(params).toContain('a');
  });

  it('starts from the beginning of the table with no cursor', async () => {
    const { db, captured } = capturingDb();
    await staleEmbeddings(db, 'project_facts', '', 10);
    expect(render(captured.where!).sql).not.toMatch(/"id" > /);
  });

  it('run-delta findings are stale by THEIR fingerprint column', async () => {
    const { db, captured } = capturingDb();
    await staleEmbeddings(db, 'run_delta_findings', '', 10);
    expect(render(captured.where!).sql).toMatch(/"embedding_fingerprint" is null/i);
    expect(runDeltaFindings.embeddingFingerprint.name).toBe('embedding_fingerprint');
  });
});
