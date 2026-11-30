import { describe, expect, it } from 'vitest';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { agentMemory, projectFacts, runDeltaFindings } from '../../infrastructure/database/schema';
import { MEMORY_EMBEDDING_DIMS } from './memoryEmbedding';

const repo = resolve(__dirname, '..', '..', '..', '..');
const migrations = resolve(repo, 'api/migrations');
/** Reading throws if the migration is missing, so these assertions never silently skip. */
const expand = readFileSync(resolve(migrations, '1371_embedding_fingerprint_expand.sql'), 'utf8')
  .replace(/--[^\n]*/g, ''); // assert on SQL, not on the prose describing it

/**
 * 1371 is PUSH 1 (expand) of the CIX-G012 embedding-fingerprint move: it only ADDS the one fingerprint
 * column per vector row. The contract (drop the 1536 column and the per-row model stamps) is push 2 and is
 * HELD outside `api/migrations` — migrations run before the Worker deploys, so the old Worker must keep
 * every column it reads for the deploy window.
 */
describe('1371 — embedding fingerprint EXPAND', () => {
  it.each([
    ['agent_memory', 'embedding_1024_fingerprint'],
    ['project_facts', 'embedding_1024_fingerprint'],
    ['run_delta_findings', 'embedding_fingerprint'],
  ])('adds %s.%s as a nullable TEXT column, idempotently', (table, column) => {
    expect(expand).toMatch(new RegExp(String.raw`ALTER\s+TABLE\s+${table}\s+ADD\s+COLUMN\s+IF\s+NOT\s+EXISTS\s+${column}\s+TEXT\s*;`, 'i'));
  });

  it('is additive only: no DROP, no RENAME, no UPDATE, no NOT NULL, no default', () => {
    expect(expand).not.toMatch(/\bDROP\b|\bRENAME\b|\bUPDATE\b|NOT\s+NULL|\bDEFAULT\b/i);
  });

  it('regression: stamps nothing — a legacy row with no fingerprint stays stale and is re-embedded by the sweep', () => {
    expect(expand).not.toMatch(/\bINSERT\b|\bSET\s+embedding/i);
  });

  it('does not spell a model id or a concrete fingerprint (the chain declares them once)', () => {
    expect(expand).not.toMatch(/bge|bonsai|text-embedding|cloudflare|@cf\//i);
    expect(expand).not.toMatch(/emb1\|[a-z]+\|[^|\s)]+\|r\d/i);
  });

  it('stores the fingerprint once per row: the new columns are the only ones added, and no second model-name column appears', () => {
    const added = [...expand.matchAll(/ADD\s+COLUMN\s+IF\s+NOT\s+EXISTS\s+(\w+)/gi)].map((m) => m[1]);
    expect(added.sort()).toEqual(['embedding_1024_fingerprint', 'embedding_1024_fingerprint', 'embedding_fingerprint']);
    expect(added.some((c) => /model/.test(c!))).toBe(false);
  });

  it('is declared in the Drizzle schema under the same column names (the schema-drift check)', () => {
    expect(agentMemory.embedding1024Fingerprint.name).toBe('embedding_1024_fingerprint');
    expect(projectFacts.embedding1024Fingerprint.name).toBe('embedding_1024_fingerprint');
    expect(runDeltaFindings.embeddingFingerprint.name).toBe('embedding_fingerprint');
  });

  it('keeps the columns the old Worker reads declared (@deprecated) until the contract push drops them', () => {
    expect(agentMemory.embedding.name).toBe('embedding');
    expect(agentMemory.embeddingModel.name).toBe('embedding_model');
    expect(agentMemory.embedding1024Model.name).toBe('embedding_1024_model');
    expect(projectFacts.embedding1024Model.name).toBe('embedding_1024_model');
    expect(runDeltaFindings.embeddingModel.name).toBe('embedding_model');
  });

  it('regression: the vector column\'s width is the chain link\'s — the one place a width is declared in SQL is held to it', () => {
    const m1256 = readFileSync(resolve(migrations, '1256_memory_embedding_1024.sql'), 'utf8');
    const widths = [...m1256.matchAll(/embedding_1024 vector\((\d+)\)/g)].map((m) => Number(m[1]));
    expect(widths).toEqual([MEMORY_EMBEDDING_DIMS, MEMORY_EMBEDDING_DIMS]);
  });

  it('the contract migration is NOT in the applied track (it is held until the sweep has drained)', () => {
    const files = readdirSync(migrations).filter((f) => f.endsWith('.sql'));
    expect(files.some((f) => /embedding_fingerprint_contract/.test(f))).toBe(false);
    expect(existsSync(resolve(migrations, '1372_embedding_fingerprint_contract.sql'))).toBe(false);
  });
});
