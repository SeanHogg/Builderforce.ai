/**
 * regression: column-level retention declared as DATA on a bounded entry (`blank`). `run_model_outcomes` keeps its rows 400 days,
 * but the run's own `trace` / `efficiency` columns (the widest on the row) are nulled after 30: the generic redact sets exactly the
 * declared columns to null, only on aged rows that still carry one (a re-run is a no-op), across tenants. The llm_traces and
 * tool_audit_events redacts run through the same `blankColumns`: their statements are pinned here too.
 */
import { describe, expect, it } from 'vitest';
import { buildDatabase } from '../../infrastructure/database/connection';
import { SWEPT_TABLES } from './sweptTables';
import { BOUNDED_TELEMETRY_TABLES } from './sweptTablesBounded';
import { AUDIT_SWEPT_TABLES } from './sweptTablesAudit';
import { LLM_SWEPT_TABLES } from './sweptTablesLlm';
import type { SweptTable } from './sweptTableTypes';

const realDb = buildDatabase({ NEON_DATABASE_URL: 'postgresql://user:pw@localhost/db' } as Parameters<typeof buildDatabase>[0]);
const CUTOFF = new Date('2026-01-01T00:00:00.000Z');
const toSQL = (s: unknown) => (s as { toSQL(): { sql: string; params: unknown[] } }).toSQL();
const outcomes = () => SWEPT_TABLES.find((t) => t.relation === 'run_model_outcomes')!;

describe('regression: run_model_outcomes trace / efficiency expire after 30 days', () => {
  it('declares the column window inside the row window', () => {
    const table = outcomes();
    expect(table.retentionDays).toBe(400);
    expect(table.redact?.afterDays).toBe(30);
    expect(table.redact?.rationale).toMatch(/trace/);
  });

  it('nulls exactly trace and efficiency on aged rows that still carry one, never deleting the row', () => {
    const q = toSQL(outcomes().redact!.run(realDb, CUTOFF));
    const text = q.sql.replace(/\s+/g, ' ');
    expect(text).toMatch(/^update "run_model_outcomes" set "trace" = (\$\d+|null), "efficiency" = (\$\d+|null) where /);
    expect(text).toContain('"run_model_outcomes"."created_at" <');
    expect(text).toContain('"run_model_outcomes"."trace" is not null');
    expect(text).toContain('"run_model_outcomes"."efficiency" is not null');
    expect(text).not.toContain('delete');
  });

  it('an entry with no blank declares no redact (nothing new on the other bounded entries)', () => {
    const withRedact = BOUNDED_TELEMETRY_TABLES.filter((t) => t.redact).map((t) => t.relation);
    expect(withRedact).toEqual(['run_model_outcomes']);
  });
});

/** The redact's statement, whitespace-collapsed, for a table from one of the registry's lists. */
function redactSql(tables: readonly SweptTable[], relation: string): string {
  const table = tables.find((t) => t.relation === relation)!;
  return toSQL(table.redact!.run(realDb, CUTOFF)).sql.replace(/\s+/g, ' ');
}

describe('regression: the llm_traces and tool_audit_events redacts run through the one blankColumns', () => {
  it('llm_traces nulls exactly request_body, response_body and attempts on aged rows that still carry one', () => {
    const text = redactSql(LLM_SWEPT_TABLES, 'llm_traces');
    expect(text).toMatch(/^update "llm_traces" set /);
    for (const column of ['request_body', 'response_body', 'attempts']) {
      expect(text).toMatch(new RegExp(`"${column}" = (\\$\\d+|null)`));
      expect(text).toContain(`"llm_traces"."${column}" is not null`);
    }
    expect(text).toContain('"llm_traces"."created_at" <');
    expect(text).not.toContain('delete');
  });

  it('tool_audit_events nulls exactly args and result on aged rows that still carry one', () => {
    const text = redactSql(AUDIT_SWEPT_TABLES, 'tool_audit_events');
    expect(text).toMatch(/^update "tool_audit_events" set "args" = (\$\d+|null), "result" = (\$\d+|null) where /);
    expect(text).toContain('"tool_audit_events"."args" is not null');
    expect(text).toContain('"tool_audit_events"."result" is not null');
    expect(text).toContain('"tool_audit_events"."created_at" <');
    expect(text).not.toContain('delete');
  });
});
