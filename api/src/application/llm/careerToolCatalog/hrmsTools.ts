import { hrmsTools as definitions } from '@builderforce/agent-tools/builtin/definitions';
/**
 * The five HRMS-backed rows. They are the one group in the career catalog that reaches
 * neither a route nor a text argument: their data lives in the customer's HRIS, payroll
 * and ATS, and it arrives through the connector port. See `application/people/`.
 */
import { headcountPlan, orgReview, performanceReview, teamHealth } from '../../people/hrAnalytics';
import { syncRoster } from '../../people/hrmsSync';
import type { BuiltinTool } from '../builtinToolContext';
import { num, str } from '../builtinToolSchema';
import { requireEnv, reviewPeriod } from './helpers';

// ── The HRMS-BACKED half (see `application/people/`) ──────────────────────
//
// PRD 18 §1.2 named these five and they did not ship with the other twenty. Not
// an oversight and not a backlog item somebody forgot: each of them needs the
// employee roster, the departments, the open requisitions and the compensation
// bands that live in an HRMS, and until 2026-08 no connector on this platform
// could supply any of it. Shipping them as stubs would have been worse than
// their absence — an agent handed a tool that returns invented headcount does
// not report the invention, it reports the headcount, which is the failure mode
// `packages/creation-canvas-contract/src/canvasTools.ts` documents at length.
//
// `connectors/defaults/hrms.ts` (six HRIS manifests), `payroll.ts` (Gusto,
// Rippling, Deel, ADP) and `hiring.ts` (Lever, Ashby, the careers feed) cleared
// that. So these five are bound to the CONNECTOR PORT rather than declared: the
// arithmetic is pure and unit-tested in `application/people/*.test.ts`, the port
// is the one module that reaches a provider, and every one of them refuses in
// full sentences — naming what to connect — when there is no roster to read.
export const HRMS_TOOLS: BuiltinTool[] = [
  {
    ...definitions['hr.org_review'],
    run: async (ctx, a) => orgReview(ctx.db, requireEnv(ctx), ctx.tenantId, {
      connectorKey: str(a.connectorKey) || null,
      ...(a.wideSpan == null ? {} : { wideSpan: num(a.wideSpan) }),
    }),
  },
  {
    ...definitions['hr.headcount_plan'],
    run: async (ctx, a) => headcountPlan(ctx.db, requireEnv(ctx), ctx.tenantId, {
      connectorKey: str(a.connectorKey) || null,
      ...(str(a.currency).trim() ? { currency: str(a.currency).trim() } : {}),
      ...(a.employerLoad == null ? {} : { employerLoad: num(a.employerLoad) }),
      ...(a.daysToFill == null ? {} : { daysToFill: num(a.daysToFill) }),
    }),
  },
  {
    ...definitions['hr.performance_review'],
    run: async (ctx, a) => performanceReview(ctx.db, requireEnv(ctx), ctx.tenantId, {
      period: reviewPeriod(a.period),
      connectorKey: str(a.connectorKey) || null,
      ...(a.minTenureDays == null ? {} : { minTenureDays: num(a.minTenureDays) }),
    }),
  },
  {
    ...definitions['hr.team_health'],
    run: async (ctx, a) => teamHealth(ctx.db, requireEnv(ctx), ctx.tenantId, {
      connectorKey: str(a.connectorKey) || null,
      ...(a.windowMonths == null ? {} : { windowMonths: num(a.windowMonths) }),
    }),
  },
  {
    ...definitions['hr.hrms_sync'],
    run: async (ctx, a) => syncRoster(ctx.db, requireEnv(ctx), ctx.tenantId, {
      connectorKey: str(a.connectorKey) || null,
      dryRun: a.dryRun === true,
      markDepartures: a.markDepartures === true,
    }),
  },
];
