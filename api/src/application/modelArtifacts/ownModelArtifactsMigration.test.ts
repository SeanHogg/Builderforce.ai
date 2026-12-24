import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const repo = resolve(__dirname, '..', '..', '..', '..');
/** Reading throws if the migration is missing, so these assertions never silently skip. */
const sql = readFileSync(resolve(repo, 'api/migrations', '1422_own_model_artifacts.sql'), 'utf8')
  .replace(/--[^\n]*/g, ''); // assert on SQL, not on the prose describing it

/** 1422 is push 1 of the Own Model expand/contract (docs/specs/own-model.md §3, §4a). */
describe('1422 — own model artifacts (expand + backfill)', () => {
  it('creates model_artifacts and model_evals idempotently', () => {
    expect(sql).toMatch(/CREATE TABLE IF NOT EXISTS model_artifacts\b/);
    expect(sql).toMatch(/CREATE TABLE IF NOT EXISTS model_evals\b/);
    expect(sql).toMatch(/CREATE UNIQUE INDEX IF NOT EXISTS uq_model_artifacts_prefix ON model_artifacts \(tenant_id, r2_prefix\)/);
    expect(sql).toMatch(/CREATE INDEX IF NOT EXISTS idx_model_artifacts_trace ON model_artifacts \(trace_id\)/);
  });

  it.each([
    ['tenant_models', 'artifact_id'],
    ['tenant_models', 'live'],
    ['tenant_models', 'project_id'],
    ['ide_training_jobs', 'method'],
    ['ide_training_jobs', 'executor'],
    ['ide_training_jobs', 'base_artifact_id'],
    ['ide_training_jobs', 'output_artifact_id'],
    ['ide_training_jobs', 'trace_id'],
    ['ide_datasets', 'trace_id'],
    ['telemetry_spans', 'attributes'],
    ['ide_agents', 'tenant_model_id'],
  ])('adds %s.%s with IF NOT EXISTS', (table, column) => {
    const alters = sql.match(new RegExp(String.raw`ALTER\s+TABLE\s+${table}\b[^;]*;`, 'gi'))?.join('\n') ?? '';
    expect(alters).toMatch(new RegExp(String.raw`ADD\s+COLUMN\s+IF\s+NOT\s+EXISTS\s+${column}\b`, 'i'));
  });

  it('is expand-only: drops nothing (the contract is push 2)', () => {
    expect(sql).not.toMatch(/DROP\s+(COLUMN|TABLE)/i);
  });

  it('every backfill insert is idempotent', () => {
    const inserts = sql.match(/INSERT\s+INTO[^;]*;/gi) ?? [];
    expect(inserts.length).toBeGreaterThanOrEqual(6);
    for (const insert of inserts) expect(insert).toMatch(/ON CONFLICT[^;]*DO NOTHING/i);
  });

  it('regression: backfilled manifests hold only files (3NF — every other field is a column)', () => {
    const builders = sql.match(/jsonb_build_object\(\s*'files'[\s\S]*?'backfilledBy', '1422'\)/g) ?? [];
    expect(builders).toHaveLength(4);
    for (const b of builders) expect(b).not.toMatch(/'(tenantId|format|base|provenance|id)'/);
    expect(sql).not.toMatch(/manifest \|\| jsonb_build_object\('id'/);
  });

  it('regression: a Project Evermind whose slug is taken falls back to project-<id>-evermind', () => {
    expect(sql).toMatch(/THEN 'project-' \|\| pe\.project_id \|\| '-evermind'\s+ELSE 'project-' \|\| pe\.project_id/);
  });

  it('regression: backfill 1 adopts a trained_model_ref only under the row\'s own tenant layout (H1)', () => {
    const statements = sql.match(/(INSERT INTO model_artifacts|UPDATE tenant_models tm)[^;]*trained_model_ref[^;]*;/g) ?? [];
    expect(statements).toHaveLength(2);
    for (const s of statements) {
      expect(s).toContain(String.raw`~ ('^(models|evermind-models|evermind/project)/' || tm.tenant_id || '/[^/]')`);
      expect(s).toContain(String.raw`!~ '(^|/)\.{0,2}(/|$)'`);
    }
  });

  it('regression: backfill 4 adopts an agent key only under a project of the agent\'s own tenant (H1)', () => {
    const statements = sql.match(/(INSERT INTO [a-z_]+|UPDATE ide_agents a)[^;]*FROM ide_agents a[^;]*;|UPDATE ide_agents a[^;]*;/g) ?? [];
    expect(statements).toHaveLength(3);
    for (const s of statements) {
      expect(s).toMatch(/p\.id::text = split_part\(a\.r2_artifact_key, '\/', 2\)/);
      expect(s).toMatch(/p\.tenant_id = a\.tenant_id/);
    }
  });

  it('only one live registration per project', () => {
    expect(sql).toMatch(/CREATE UNIQUE INDEX IF NOT EXISTS uq_tenant_models_live_project\s+ON tenant_models \(tenant_id, project_id\) WHERE live/);
  });
});
