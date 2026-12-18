import { describe, expect, it } from 'vitest';
import { capturingDb } from '../../test/capturedWhere';
import type { Env } from '../../env';
import { readNotes } from './blackboardService';

// No cache bindings: the version read and the read-through cache fall through to the loader.
const env = {} as Env;

describe('readNotes lexical filter (MEM-G001 stopwords)', () => {
  it('regression: an all-stopword query adds no ILIKE matcher — it reads the board like no query', async () => {
    const { db, wheres } = capturingDb([]);
    const result = await readNotes(env, db, 7, 'scope-stopwords-only', { query: 'what is the' });
    expect(result.ok).toBe(true);
    expect(wheres).toHaveLength(1);
    expect(wheres[0]!.sql.toLowerCase()).not.toContain('ilike');
  });

  it('regression: a query filters on its content words only, never on its stopwords', async () => {
    const { db, wheres } = capturingDb([]);
    await readNotes(env, db, 7, 'scope-content-words', { query: 'what is the deploy window' });
    const params = wheres[0]!.params;
    expect(params).toEqual(expect.arrayContaining(['%deploy%', '%window%']));
    for (const stopword of ['%what%', '%is%', '%the%']) expect(params).not.toContain(stopword);
  });
});
