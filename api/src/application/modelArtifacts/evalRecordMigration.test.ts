import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const repo = resolve(__dirname, '..', '..', '..', '..');
/** Reading throws if the migration is missing, so these assertions never silently skip. */
const sql = readFileSync(resolve(repo, 'api/migrations', '1438_own_model_eval_record.sql'), 'utf8')
  .replace(/--[^\n]*/g, ''); // assert on SQL, not on the prose describing it

/** 1438: the full EvaluationRecord column on model_evals (own-model.md §4). */
describe('1438 — model_evals.record (expand only)', () => {
  it('regression: adds model_evals.record, a nullable jsonb, with IF NOT EXISTS', () => {
    const alters = sql.match(/ALTER\s+TABLE\s+model_evals\b[^;]*;/gi)?.join('\n') ?? '';
    expect(alters).toMatch(/ADD\s+COLUMN\s+IF\s+NOT\s+EXISTS\s+record\s+jsonb\s*;/i);
    expect(alters).not.toMatch(/NOT NULL/i);
  });

  it('backfills nothing: a legacy row reads record NULL, as a summary-only post writes it', () => {
    expect(sql).not.toMatch(/UPDATE\s+model_evals/i);
  });

  it('is expand-only: drops nothing', () => {
    expect(sql).not.toMatch(/DROP\s+(COLUMN|TABLE|INDEX)/i);
  });
});
