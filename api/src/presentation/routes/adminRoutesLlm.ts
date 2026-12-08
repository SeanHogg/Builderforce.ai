/**
 * Superadmin LLM observability: usage, diagnostic traces, vendor health probes
 * and human ratings.
 */
import { Hono } from 'hono';
import type { HonoEnv } from '../../env';
import { parseTenantId } from './adminRouteParams';
import { auditAdmin } from './adminRouteAudit';
import { boundedIntParam, daysParam, limitParam } from './queryParams';
import { requestDb } from '../../application/shared/dbHandle';
import { vendorProbesSection } from '../../application/health/platformHealth';
import { getAllVendorIds, type VendorId } from '../../application/llm/vendors';
import { summarizeActionRatings } from '../../application/llm/actionRatings';
import { tryAcquireProbeSlot } from '../../application/llm/vendorHealthProbe';
import { platformUsageReport } from '../../application/llm/usageReports';
import { getLlmTrace, searchLlmTraces } from '../../application/admin/adminLlmTraces';
import { runManualVendorProbe } from '../../application/admin/adminLlmHealth';

export function createAdminLlmRoutes(): Hono<HonoEnv> {
  const router = new Hono<HonoEnv>();

  // GET /llm-usage?days=30 — per-model aggregates + daily time series. A thin
  // adapter over THE usage query use case: the platform scope of the same
  // aggregates the tenant `/llm/v1/usage` report reads, on the ledger's own
  // database (this handler once read the primary while the writer used the
  // operational one, and summed an empty table). Includes the orphaned bucket
  // that makes platform total = Σ(tenant totals) + orphaned reconcile.
  router.get('/llm-usage', async (c) => {
    const days = daysParam(c.req.query('days'), 30, 90);
    return c.json(await platformUsageReport(c.env, requestDb(c), days));
  });

  // GET /llm/traces — search/list recent LLM diagnostic traces.
  //   ?q=  trace id / consumer request id (substring)   ?tenantId=  ?model=
  //   ?success=true|false   ?outcome=   ?days= (def 7, max 90)   ?limit= ?page=
  // Summary columns only; full bodies come from the single-trace endpoint.
  // Everything here is builder-side / superadmin-only.
  router.get('/llm/traces', async (c) => {
    const db = requestDb(c);
    const q        = c.req.query('q')?.trim() || null;
    const tenantId = parseTenantId(c.req.query('tenantId'));
    const model    = c.req.query('model')?.trim() || null;
    const successQ = c.req.query('success');
    const outcome  = c.req.query('outcome')?.trim() || null;
    const days     = daysParam(c.req.query('days'), 7, 90);
    const limit    = limitParam(c.req.query('limit'), 50, 200);
    const page     = boundedIntParam(c.req.query('page'), { def: 1, min: 1 });
    const offset   = (page - 1) * limit;
    const successFilter = successQ === 'true' ? true : successQ === 'false' ? false : null;

    const traces = await searchLlmTraces(db, { q, tenantId, model, success: successFilter, outcome, days, limit, offset });
    return c.json({ traces, page, limit, days });
  });

  // GET /llm/traces/:traceId — full single trace, JSON blobs parsed. The screen a
  // superadmin lands on after a customer quotes their trace id: who called, how
  // long, every model attempt, every exception, the candidate chain, and the full
  // request/response bodies.
  router.get('/llm/traces/:traceId', async (c) => {
    const traceId = c.req.param('traceId');
    const found = await getLlmTrace(requestDb(c), traceId);
    if (!found) return c.json({ error: 'Trace not found' }, 404);

    // Reading a single trace exposes the FULL captured request/response bodies
    // (which may contain end-user PII). Record who viewed which trace [1300].
    await auditAdmin(c, 'LLM_TRACE_VIEWED', { tenantId: found.tenantId, metadata: { traceId } });

    return c.json({ trace: found.trace });
  });

  // POST /llm-health/:vendor — probe every model in the vendor's catalog with a
  // 1-token chat completion. Persists the result row so the manual `llm-health`
  // operation (Operations page) can diff against prior runs. Returns the live
  // probe to the caller.
  router.post('/llm-health/:vendor', async (c) => {
    const vendorParam = c.req.param('vendor');
    const allowed = new Set(getAllVendorIds() as string[]);
    if (!allowed.has(vendorParam)) {
      return c.json({ error: `Unknown vendor: ${vendorParam}` }, 400);
    }
    // Rate-limit the manual button: each probe fans out N upstream calls, so a
    // repeated click can burn free-tier quota. At most one manual probe per
    // vendor per minute (the `llm-health` operation is unaffected). [1424]
    const slot = tryAcquireProbeSlot(vendorParam, Date.now());
    if (!slot.ok) {
      const retryAfterSeconds = Math.ceil(slot.retryAfterMs / 1000);
      return c.json(
        { error: `Health probe for '${vendorParam}' ran recently — retry in ${retryAfterSeconds}s`, retryAfterSeconds },
        429,
      );
    }
    return c.json(await runManualVendorProbe(c.env, vendorParam as VendorId));
  });

  // GET /llm-health — latest probe per vendor, for the admin UI
  router.get('/llm-health', async (c) => c.json({ vendors: await vendorProbesSection(c.env) }));

  // GET /llm-ratings?days=30 — platform-wide human ratings of model output, rolled
  // up by (model × action × MCP tool). The counterpart to /llm-usage: that answers
  // "what did we spend and where", this answers "was any of it any GOOD, and which
  // model is good at what".
  router.get('/llm-ratings', async (c) => {
    const days = daysParam(c.req.query('days'), 30, 365);
    // tenantId omitted ⇒ every tenant, which is exactly what a platform view is.
    return c.json(await summarizeActionRatings(c.env, requestDb(c), { days }));
  });

  return router;
}
