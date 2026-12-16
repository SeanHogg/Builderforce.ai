/**
 * What a board writer's preview write sends, rendered as SQL: so a writer test can prove it keeps
 * the frontier the ROW holds at write time (`previewKeepingFrontier`) instead of one it read.
 */
import type { SQL } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';

const dialect = new PgDialect();

/** The preview write as `{ sql, params }`. */
export function renderedPreview(preview: unknown): { sql: string; params: unknown[] } {
  return dialect.sqlToQuery(preview as SQL);
}

/** The card face the preview write sends (its jsonb parameter), parsed. */
export function writtenPreview(preview: unknown): Record<string, unknown> {
  const json = renderedPreview(preview).params.find((param) => typeof param === 'string' && param.startsWith('{'));
  return JSON.parse(String(json)) as Record<string, unknown>;
}

/** Whether the preview write carries over the row's own `preview->'frontier'`, in the statement itself. */
export function keepsRowFrontier(preview: unknown): boolean {
  const { sql } = renderedPreview(preview);
  return sql.includes('"creation_sessions"."preview"') && sql.includes("->'frontier'");
}
