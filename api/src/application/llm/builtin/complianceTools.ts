/**
 * compliance built-in tools — the `compliance` slice of the platform CATALOG, extracted verbatim from
 * `builtinMcpService.ts` (order preserved; the composer spreads it in place).
 */

import { N, obj, S, str } from '../builtinToolSchema';
import { replayRoute, type BuiltinTool } from '../builtinToolContext';
import { idArg } from '../builtinToolIds';

export const COMPLIANCE_TOOLS: BuiltinTool[] = [
  // ---- Compliance Audit Agent ---------------------------------------------
  {
    tool: 'compliance.requirements',
    mutates: false,
    description: 'List the jurisdiction matrix used by the Compliance Audit Agent: US federal and state privacy/AI/marketing/minor/accessibility rules plus EU/EEA, UK, Canada/Quebec, Brazil, and Australia. Use this to explain scope or determine applicability before an audit. This is an audit aid, not legal advice.',
    parameters: obj({}),
    run: async () => {
      const { listComplianceJurisdictions } = await import('../../tools/complianceJurisdictions');
      return {
        jurisdictions: listComplianceJurisdictions(),
        disclaimer: 'Applicability depends on nexus, thresholds, data, audience, and controller/processor role; counsel must confirm.',
      };
    },
  },
  {
    tool: 'compliance.run_audit',
    mutates: true,
    description: 'Invoke the Compliance Audit Agent against a project\'s connected GitHub repositories. It records a scored report and files one independently remediable ticket per detected gap for the deep source review. Requires projectId and manager permission. Call this when a user asks to audit a website, application, privacy, AI, or jurisdictional compliance.',
    parameters: obj({ projectId: N }, ['projectId']),
    run: async (ctx, a) => replayRoute(
      ctx,
      'POST',
      '/api/tools/audits/privacy-compliance-audit/run',
      { projectId: idArg(a.projectId, 'projectId') },
    ),
  },
  {
    tool: 'audits.list', mutates: false,
    description: 'List the shared BuilderForce audit catalog available from Web, VSIX, and Rovr.',
    parameters: obj({}),
    run: async (ctx) => replayRoute(ctx, 'GET', '/api/tools/audits'),
  },
  {
    tool: 'audits.run', mutates: true,
    description: 'Start a cloud diagnostic audit of a connected project repository. Select auditId from audits.list. Returns the tracked run, report briefing and cloud dispatch status. Remediation tickets are saved from the findings.',
    parameters: obj({ projectId: N, auditId: S }, ['projectId', 'auditId']),
    run: async (ctx, a) => replayRoute(ctx, 'POST', `/api/tools/audits/${encodeURIComponent(str(a.auditId))}/run`, { projectId: idArg(a.projectId, 'projectId'), executor: 'cloud' }),
  },
  {
    tool: 'audits.get_run', mutates: false,
    description: 'Read the status, source context, findings and saved report id of an audit run.',
    parameters: obj({ projectId: N, auditId: S, runId: S }, ['projectId', 'auditId', 'runId']),
    run: async (ctx, a) => replayRoute(ctx, 'GET', `/api/tools/audits/${encodeURIComponent(str(a.auditId))}/runs/${encodeURIComponent(str(a.runId))}?projectId=${idArg(a.projectId, 'projectId')}`),
  },
  {
    tool: 'audits.report_findings',
    mutates: true,
    description:
      'Report what a SYSTEM AUDIT deep pass actually found in the code, and re-score its report. '
      + 'Call this at the END of a SOC 2 / Quality / PM Vision / Privacy audit workflow, once per run, with every finding. '
      + 'Without it the diagnostic keeps showing the instant first-pass score derived from file paths alone, and everything the deep read discovered is lost. '
      + 'auditId is the diagnostic id from the ticket that briefed you (e.g. "soc2-readiness-audit"). '
      + 'severity: critical|high|medium|low|info — it decides how far the score moves, and `info` moves it not at all, so record an observation rather than withholding it. '
      + 'Findings can only LOWER a score: a clean pass is still worth reporting (it records that somebody looked) but never raises the number.',
    parameters: obj({
      projectId: N,
      auditId: S,
      runId: S,
      analysis: { type: 'object', description: 'The unmodified snapshot returned by analyze_codebase: version, id, capturedAt, source, tools, nodes, edges and issues.', additionalProperties: true },
      findings: {
        type: 'array',
        items: obj({
          title: S,
          detail: S,
          severity: { type: 'string', enum: ['critical', 'high', 'medium', 'low', 'info'] },
          location: S,
          recommendation: S,
        }, ['title']),
      },
    }, ['projectId', 'auditId', 'findings']),
    run: async (ctx, a) => {
      return replayRoute(ctx, 'POST', `/api/tools/audits/${encodeURIComponent(str(a.auditId))}/findings`, {
        projectId: idArg(a.projectId, 'projectId'), ...(a.runId ? { runId: str(a.runId) } : {}), findings: a.findings, ...(a.analysis ? { analysis: a.analysis } : {}),
      });
    },
  },
];
