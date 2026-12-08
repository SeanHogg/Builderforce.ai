/**
 * Superadmin LLM diagnostic traces: the searchable summary list and the full
 * single-trace read. Everything here is builder-side / superadmin-only.
 */
import { eq, sql } from 'drizzle-orm';
import { acrossTenants } from '../../infrastructure/database/tenantScope';
import type { Db } from '../../infrastructure/database/connection';
import { llmTraces } from '../../infrastructure/database/schema';

export interface LlmTraceSearch {
  q: string | null;
  tenantId: number | null;
  model: string | null;
  success: boolean | null;
  outcome: string | null;
  days: number;
  limit: number;
  offset: number;
}

/** A trace blob column is JSON text; an unparseable value is surfaced as the raw string. */
export function parseTraceBlob(v: string | null): unknown {
  if (v == null) return null;
  try { return JSON.parse(v); } catch { return v; }
}

/** Summary columns of recent traces matching the filters, newest first. */
export async function searchLlmTraces(db: Db, f: LlmTraceSearch): Promise<unknown[]> {
  const { q, tenantId, model, success, outcome, days, limit, offset } = f;
  const result = await db.execute(sql`
    SELECT
      trace_id            AS "traceId",
      created_at::text    AS "createdAt",
      tenant_id           AS "tenantId",
      user_id             AS "userId",
      surface,
      llm_product         AS "llmProduct",
      resolved_model      AS "resolvedModel",
      resolved_vendor     AS "resolvedVendor",
      status,
      success,
      outcome,
      classification,
      attempt_count       AS "attemptCount",
      retries,
      schema_retries      AS "schemaRetries",
      duration_ms         AS "durationMs",
      total_tokens        AS "totalTokens",
      use_case            AS "useCase",
      consumer_request_id AS "consumerRequestId",
      streamed,
      error_message       AS "errorMessage"
    FROM llm_traces
    WHERE created_at >= now() - (${days} || ' days')::interval
      AND (${q === null}       OR trace_id ILIKE ${'%' + (q ?? '') + '%'} OR consumer_request_id ILIKE ${'%' + (q ?? '') + '%'})
      AND (${tenantId === null} OR tenant_id = ${tenantId ?? 0})
      AND (${model === null}   OR resolved_model ILIKE ${'%' + (model ?? '') + '%'})
      AND (${success === null} OR success = ${success ?? false})
      AND (${outcome === null} OR outcome = ${outcome ?? ''})
    ORDER BY created_at DESC
    LIMIT ${limit} OFFSET ${offset}
  `);
  return result.rows;
}

/** One full trace with its JSON blobs parsed, plus its tenant (for the view audit); null when absent. */
export async function getLlmTrace(db: Db, traceId: string) {
  const [row] = await db.select().from(llmTraces).where(acrossTenants(llmTraces, 'platform_admin', eq(llmTraces.traceId, traceId))).limit(1);
  if (!row) return null;
  return {
    tenantId: row.tenantId ?? null,
    trace: {
      ...row,
      createdAt:      row.createdAt ? row.createdAt.toISOString() : null,
      requestShape:   parseTraceBlob(row.requestShape),
      candidateChain: parseTraceBlob(row.candidateChain),
      attempts:       parseTraceBlob(row.attempts),
      requestBody:    parseTraceBlob(row.requestBody),
      responseBody:   parseTraceBlob(row.responseBody),
      callerMetadata: parseTraceBlob(row.callerMetadata),
    },
  };
}
