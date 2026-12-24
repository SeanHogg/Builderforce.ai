import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { SERVER_EVAL_ENGINES } from '@builderforce/model-artifact';

const repo = resolve(__dirname, '..', '..', '..', '..');
/** Reading throws if the migration is missing, so these assertions never silently skip. */
const sql = readFileSync(resolve(repo, 'api/migrations', '1426_own_model_upload_claim_eval_source.sql'), 'utf8')
  .replace(/--[^\n]*/g, ''); // assert on SQL, not on the prose describing it

/** 1426: the atomic complete claim + who ran an eval (own-model.md §3, §4). */
describe('1426 — upload complete claim + eval source (expand only)', () => {
  it('regression: adds model_artifact_uploads.completing_at, nullable, with IF NOT EXISTS', () => {
    const alters = sql.match(/ALTER\s+TABLE\s+model_artifact_uploads\b[^;]*;/gi)?.join('\n') ?? '';
    expect(alters).toMatch(/ADD\s+COLUMN\s+IF\s+NOT\s+EXISTS\s+completing_at\s+timestamp\s*;/i);
    expect(alters).not.toMatch(/NOT NULL/i);
  });

  it('regression: adds model_artifact_uploads.last_part_at, nullable, the same timestamp type as created_at', () => {
    const alters = sql.match(/ALTER\s+TABLE\s+model_artifact_uploads\b[^;]*;/gi)?.join('\n') ?? '';
    expect(alters).toMatch(/ADD\s+COLUMN\s+IF\s+NOT\s+EXISTS\s+last_part_at\s+timestamp\s*;/i);
  });

  it('regression: adds model_evals.source, nullable, and backfills it from the engine idempotently', () => {
    const alters = sql.match(/ALTER\s+TABLE\s+model_evals\b[^;]*;/gi)?.join('\n') ?? '';
    expect(alters).toMatch(/ADD\s+COLUMN\s+IF\s+NOT\s+EXISTS\s+source\s+varchar\(8\)\s*;/i);
    expect(alters).not.toMatch(/NOT NULL/i);
    expect(sql).toMatch(/UPDATE model_evals\s+SET source = CASE WHEN engine = 'evermind-cloud' THEN 'server' ELSE 'client' END\s+WHERE source IS NULL;/);
  });

  it('regression: the backfill\'s server engines are exactly SERVER_EVAL_ENGINES (L6: SQL cannot import the constant)', () => {
    const backfill = sql.match(/UPDATE model_evals\s+SET source = CASE WHEN engine\s*(=\s*'[^']*'|IN\s*\(([^)]*)\))/i);
    expect(backfill).not.toBeNull();
    const literals = (backfill![2] ?? backfill![1]!).match(/'([^']*)'/g)?.map((l) => l.slice(1, -1)) ?? [];
    expect([...literals].sort()).toEqual([...SERVER_EVAL_ENGINES].sort());
  });

  it('is expand-only: drops nothing', () => {
    expect(sql).not.toMatch(/DROP\s+(COLUMN|TABLE)/i);
  });
});
