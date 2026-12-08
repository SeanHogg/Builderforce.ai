/**
 * The five HRMS-backed rows. They are the one group in the career catalog that reaches
 * neither a route nor a text argument: their data lives in the customer's HRIS, payroll
 * and ATS, and it arrives through the connector port. See `application/people/`.
 */
import { headcountPlan, orgReview, performanceReview, teamHealth } from '../../people/hrAnalytics';
import { syncRoster } from '../../people/hrmsSync';
import type { BuiltinTool } from '../builtinToolContext';
import { B, N, num, obj, S, str } from '../builtinToolSchema';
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
    tool: 'hr.org_review',
    mutates: false,
    description: 'Review the org STRUCTURE from the connected HR system: spans (how many report to each manager), layers (how deep the reporting graph runs), the manager-to-IC ratio, and the structural defects — reporting cycles, manager ids pointing at nobody, single-report managers, departments with nobody managing inside them. Every finding names the specific people behind it. It deliberately does NOT recommend a reorganisation: a span of 3 is right for some work and wrong for other work, and a roster cannot tell which. Requires an HRMS, payroll or directory connector; with none connected it says so and names what to connect rather than estimating anything.',
    parameters: obj({ connectorKey: S, wideSpan: N }),
    run: async (ctx, a) => orgReview(ctx.db, requireEnv(ctx), ctx.tenantId, {
      connectorKey: str(a.connectorKey) || null,
      ...(a.wideSpan == null ? {} : { wideSpan: num(a.wideSpan) }),
    }),
  },
  {
    tool: 'hr.headcount_plan',
    mutates: false,
    description: 'Cost the hiring plan: every OPEN requisition (from the connected ATS and this workspace\'s own open positions) priced against the published compensation bands, falling back to the median actual pay of the department it sits in. Returns per-role cost with the BASIS of each figure, the annual run-rate, the first-year cost pro-rated for time-to-fill, growth per department, and `coverage` — the share of the plan that could actually be priced. A role nothing can price appears in `uncosted` with the reason and is excluded from the totals; no salary is ever invented to fill a gap, because these numbers get pasted into a budget.',
    parameters: obj({ connectorKey: S, currency: S, employerLoad: N, daysToFill: N }),
    run: async (ctx, a) => headcountPlan(ctx.db, requireEnv(ctx), ctx.tenantId, {
      connectorKey: str(a.connectorKey) || null,
      ...(str(a.currency).trim() ? { currency: str(a.currency).trim() } : {}),
      ...(a.employerLoad == null ? {} : { employerLoad: num(a.employerLoad) }),
      ...(a.daysToFill == null ? {} : { daysToFill: num(a.daysToFill) }),
    }),
  },
  {
    tool: 'hr.performance_review',
    mutates: false,
    description: 'Where a review cycle actually stands, per person: who is eligible, who is not and why (short tenure, working notice), who is finalised, which MANAGERS have outstanding reviews, the rating distribution, and whether anything was calibrated. Use it to answer "what is still outstanding and who owns it?" — the question nobody in an HR team can answer without a week of chasing. It reports STATE only and never writes or drafts review narrative for an individual: a roster row is not evidence of performance, and text produced from one enters somebody\'s employment record. period defaults to the current calendar year.',
    parameters: obj({ period: S, connectorKey: S, minTenureDays: N }),
    run: async (ctx, a) => performanceReview(ctx.db, requireEnv(ctx), ctx.tenantId, {
      period: reviewPeriod(a.period),
      connectorKey: str(a.connectorKey) || null,
      ...(a.minTenureDays == null ? {} : { minTenureDays: num(a.minTenureDays) }),
    }),
  },
  {
    tool: 'hr.team_health',
    mutates: false,
    description: 'The four signals a roster can honestly carry, per team: median TENURE and the share of recent joiners, the manager\'s SPAN, ATTRITION over the last twelve months (leavers over average headcount, not over today\'s), and pay COMPRESSION — whether people hired in the last year are paid at or above the people with two years or more, which needs payroll connected. The risk score is the sum of named signals, each returned with its measured value and weight, so it can be taken apart rather than argued with. It measures nothing about morale, engagement or workload: a roster cannot see those, and a number claiming to would be invented.',
    parameters: obj({ connectorKey: S, windowMonths: N }),
    run: async (ctx, a) => teamHealth(ctx.db, requireEnv(ctx), ctx.tenantId, {
      connectorKey: str(a.connectorKey) || null,
      ...(a.windowMonths == null ? {} : { windowMonths: num(a.windowMonths) }),
    }),
  },
  {
    tool: 'hr.hrms_sync',
    mutates: true,
    description: 'Pull the employee roster from the connected HRMS, payroll or directory and reconcile it into this workspace\'s employee records — the same rows the headcount metric and the capacity model already read, so nothing is duplicated. Returns what it created, updated and left unchanged, with the specific field changes. Run it with dryRun true the FIRST time and show the person the preview before writing. People present locally and absent from the provider are only ever PROPOSED as departures, never marked: absence can equally mean an incremental or truncated read, and a false termination date is a person\'s employment record. Pass markDepartures only after the person has confirmed each one.',
    parameters: obj({ connectorKey: S, dryRun: B, markDepartures: B }),
    run: async (ctx, a) => syncRoster(ctx.db, requireEnv(ctx), ctx.tenantId, {
      connectorKey: str(a.connectorKey) || null,
      dryRun: a.dryRun === true,
      markDepartures: a.markDepartures === true,
    }),
  },
];
