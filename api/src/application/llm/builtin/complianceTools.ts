import { complianceTools as definitions } from '@builderforce/agent-tools/builtin/definitions';
/**
 * compliance built-in tools — the `compliance` slice of the platform CATALOG, extracted verbatim from
 * `builtinMcpService.ts` (order preserved; the composer spreads it in place).
 */

import { str } from '../builtinToolSchema';
import { replayRoute, type BuiltinTool } from '../builtinToolContext';
import { idArg } from '../builtinToolIds';

export const COMPLIANCE_TOOLS: BuiltinTool[] = [
  // ---- Compliance Audit Agent ---------------------------------------------
  {
    ...definitions['compliance.requirements'],
    run: async () => {
      const { listComplianceJurisdictions } = await import('../../tools/complianceJurisdictions');
      return {
        jurisdictions: listComplianceJurisdictions(),
        disclaimer: 'Applicability depends on nexus, thresholds, data, audience, and controller/processor role; counsel must confirm.',
      };
    },
  },
  {
    ...definitions['compliance.run_audit'],
    run: async (ctx, a) => replayRoute(
      ctx,
      'POST',
      '/api/tools/audits/privacy-compliance-audit/run',
      { projectId: idArg(a.projectId, 'projectId') },
    ),
  },
  {
    ...definitions['audits.list'],
    run: async (ctx) => replayRoute(ctx, 'GET', '/api/tools/audits'),
  },
  {
    ...definitions['audits.run'],
    run: async (ctx, a) => replayRoute(ctx, 'POST', `/api/tools/audits/${encodeURIComponent(str(a.auditId))}/run`, { projectId: idArg(a.projectId, 'projectId'), executor: 'cloud' }),
  },
  {
    ...definitions['audits.get_run'],
    run: async (ctx, a) => replayRoute(ctx, 'GET', `/api/tools/audits/${encodeURIComponent(str(a.auditId))}/runs/${encodeURIComponent(str(a.runId))}?projectId=${idArg(a.projectId, 'projectId')}`),
  },
  {
    ...definitions['audits.report_findings'],
    run: async (ctx, a) => {
      return replayRoute(ctx, 'POST', `/api/tools/audits/${encodeURIComponent(str(a.auditId))}/findings`, {
        projectId: idArg(a.projectId, 'projectId'), ...(a.runId ? { runId: str(a.runId) } : {}), findings: a.findings, ...(a.analysis ? { analysis: a.analysis } : {}),
      });
    },
  },
];
