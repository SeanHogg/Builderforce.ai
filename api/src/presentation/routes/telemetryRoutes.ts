/**
 * Telemetry routes – /api/telemetry
 *
 * OTel-compatible span ingest and query endpoint for BuilderForce Agents agent telemetry.
 * Spans are forwarded here from the BuilderForce Agents workflow-telemetry module via
 * the X-Trace-Id header.
 *
 * POST /api/telemetry/spans        Ingest a batch of spans (agentHost API key, tenant JWT, or a notebook's
 *                                  job token for its own job's own_model.* spans)
 * GET  /api/telemetry/spans        Query spans by traceId, workflowId, or date range (JWT auth)
 * GET  /api/telemetry/traces       List distinct traces for a tenant (JWT auth)
 */

import { Hono } from 'hono';
import { and, desc, eq, gte, lte } from 'drizzle-orm';
import { authMiddleware } from '../middleware/authMiddleware';
import { telemetrySpans } from '../../infrastructure/database/schema';
import { resolveCallerTenant } from '../middleware/callerTenant';
import { TRAIN_JOB_TOKEN_FORBIDDEN, admitTrainJobToken } from '../middleware/trainJobTokenAuth';
import type { HonoEnv } from '../../env';
import type { Db } from '../../infrastructure/database/connection';
import { MILLICENTS_PER_USD } from '../../domain/shared/money';
import { SPAN_ATTRIBUTE_STRING_MAX, SPAN_ATTRIBUTES_MAX_KEYS, telemetrySpanRow } from '../../application/telemetry/telemetrySpanRow';
import { limitParam } from './queryParams';
import { parseBody, z } from './requestBody';

/** One WorkflowSpan as BuilderForce Agents emits it; every field but `kind` may be absent or null. */
const SpanBody = z.object({
  kind: z.string(),
  workflowId: z.string().nullable().optional(),
  taskId: z.string().nullable().optional(),
  agentRole: z.string().nullable().optional(),
  description: z.string().nullable().optional(),
  ts: z.string().nullable().optional(),
  durationMs: z.number().nullable().optional(),
  model: z.string().nullable().optional(),
  inputTokens: z.number().nullable().optional(),
  outputTokens: z.number().nullable().optional(),
  estimatedCostUsd: z.number().nullable().optional(),
  error: z.string().nullable().optional(),
  traceId: z.string().nullable().optional(),
  agentHostId: z.string().nullable().optional(),
  /**
   * A stage's metrics (docs/specs/own-model.md §4a): flat scalars, at most SPAN_ATTRIBUTES_MAX_KEYS
   * keys, every key and string value at most SPAN_ATTRIBUTE_STRING_MAX characters.
   */
  attributes: z.record(
    z.string().max(SPAN_ATTRIBUTE_STRING_MAX),
    z.union([z.number(), z.string().max(SPAN_ATTRIBUTE_STRING_MAX), z.boolean()]),
  )
    .refine((o) => Object.keys(o).length <= SPAN_ATTRIBUTES_MAX_KEYS, { message: `at most ${SPAN_ATTRIBUTES_MAX_KEYS} attributes` })
    .nullable()
    .optional(),
});
/** A batch, or a single span (the relay sends one at a time). */
const SpansBody = z.union([z.array(SpanBody), SpanBody]);

export function createTelemetryRoutes(db: Db): Hono<HonoEnv> {
  const router = new Hono<HonoEnv>();

  // ── POST /api/telemetry/spans ─────────────────────────────────────────────
  // Accepts a JSON array of WorkflowSpan objects (same shape as BuilderForce Agents emits).
  // Auth: an agent-host API key (bearer + X-AgentHost-Id, or ?agentHostId=&key=)
  // OR a tenant JWT â€” resolved by the shared `resolveCallerTenant`.
  router.post('/spans', async (c) => {
    // A notebook's job token may post its own job's `own_model.*` spans (trainJobToken.ts scope).
    const jobRun = await admitTrainJobToken(c);
    if (jobRun.kind === 'forbidden') return c.json(TRAIN_JOB_TOKEN_FORBIDDEN, 403);
    const caller = jobRun.kind === 'admitted'
      ? { tenantId: jobRun.claims.xt, agentHostId: null }
      : await resolveCallerTenant(db, c);
    if (!caller) return c.text('Unauthorized', 401);
    const { tenantId, agentHostId: resolvedAgentHostId } = caller;

    // Also accept traceId from header (set by BuilderForce Agents agentlink-relay)
    const headerTraceId = c.req.header('X-Trace-Id') ?? null;

    const body = await parseBody(c, SpansBody);
    const spans = Array.isArray(body) ? body : [body];

    if (spans.length === 0) return c.json({ inserted: 0 });
    if (spans.length > 500) return c.json({ error: 'Batch too large (max 500 spans)' }, 400);

    const now = new Date();
    const rows = spans.map((span) => telemetrySpanRow(tenantId, resolvedAgentHostId ?? null, span, now, headerTraceId));

    await db.insert(telemetrySpans).values(rows);
    return c.json({ inserted: rows.length }, 201);
  });

  // All read routes require tenant JWT
  router.use('*', authMiddleware);

  // ── GET /api/telemetry/spans ──────────────────────────────────────────────
  // Query params: traceId, workflowId, agentHostId, from (ISO), to (ISO), limit (default 200)
  router.get('/spans', async (c) => {
    const tenantId    = c.get('tenantId') as number;
    const traceId     = c.req.query('traceId');
    const workflowId  = c.req.query('workflowId');
    const agentHostIdParam = c.req.query('agentHostId') ? Number(c.req.query('agentHostId')) : null;
    const from        = c.req.query('from');
    const to          = c.req.query('to');
    const limit       = limitParam(c.req.query('limit'), 200, 500);

    const conditions = [eq(telemetrySpans.tenantId, tenantId)];
    if (traceId)           conditions.push(eq(telemetrySpans.traceId, traceId));
    if (workflowId)        conditions.push(eq(telemetrySpans.workflowId, workflowId));
    if (agentHostIdParam != null) conditions.push(eq(telemetrySpans.agentHostId, agentHostIdParam));
    if (from)              conditions.push(gte(telemetrySpans.ts, new Date(from)));
    if (to)                conditions.push(lte(telemetrySpans.ts, new Date(to)));

    const rows = await db
      .select()
      .from(telemetrySpans)
      .where(and(...conditions))
      .orderBy(desc(telemetrySpans.ts))
      .limit(limit);

    // Convert millicents back to USD for clients
    const result = rows.map((r) => ({
      ...r,
      estimatedCostUsd: r.estimatedCostUsd != null ? r.estimatedCostUsd / MILLICENTS_PER_USD : null,
    }));

    return c.json({ spans: result, total: result.length });
  });

  // ── GET /api/telemetry/traces ─────────────────────────────────────────────
  // Returns distinct trace IDs with summary stats (span count, total cost, duration).
  router.get('/traces', async (c) => {
    const tenantId = c.get('tenantId') as number;
    const limit    = limitParam(c.req.query('limit'), 50, 200);
    const from     = c.req.query('from');

    const conditions = [eq(telemetrySpans.tenantId, tenantId)];
    if (from) conditions.push(gte(telemetrySpans.ts, new Date(from)));

    // Fetch spans and group in JS (drizzle doesn't expose groupBy with custom aggregates nicely)
    const rows = await db
      .select({
        traceId:          telemetrySpans.traceId,
        workflowId:       telemetrySpans.workflowId,
        agentHostId:           telemetrySpans.agentHostId,
        kind:             telemetrySpans.kind,
        durationMs:       telemetrySpans.durationMs,
        estimatedCostUsd: telemetrySpans.estimatedCostUsd,
        ts:               telemetrySpans.ts,
      })
      .from(telemetrySpans)
      .where(and(...conditions))
      .orderBy(desc(telemetrySpans.ts))
      .limit(limit * 20); // over-fetch to aggregate

    const traceMap = new Map<string, {
      traceId: string;
      workflowId: string | null;
      agentHostId: number | null;
      spanCount: number;
      totalDurationMs: number;
      totalCostMillicents: number;
      firstSeen: Date;
      lastSeen: Date;
    }>();

    for (const row of rows) {
      const existing = traceMap.get(row.traceId);
      if (!existing) {
        traceMap.set(row.traceId, {
          traceId:             row.traceId,
          workflowId:          row.workflowId,
          agentHostId:              row.agentHostId,
          spanCount:           1,
          totalDurationMs:     row.durationMs ?? 0,
          totalCostMillicents: row.estimatedCostUsd ?? 0,
          firstSeen:           row.ts,
          lastSeen:            row.ts,
        });
      } else {
        existing.spanCount++;
        existing.totalDurationMs += row.durationMs ?? 0;
        existing.totalCostMillicents += row.estimatedCostUsd ?? 0;
        if (row.ts < existing.firstSeen) existing.firstSeen = row.ts;
        if (row.ts > existing.lastSeen) existing.lastSeen = row.ts;
      }
    }

    const traces = Array.from(traceMap.values())
      .slice(0, limit)
      .map((t) => ({
        ...t,
        totalCostUsd: t.totalCostMillicents / MILLICENTS_PER_USD,
        totalCostMillicents: undefined,
      }));

    return c.json({ traces, total: traces.length });
  });

  return router;
}
