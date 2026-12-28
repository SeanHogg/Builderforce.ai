import { named } from './named.js';
import { N, obj, S } from '../builtinToolSchema.js';

export const complianceTools = named({
  'compliance.requirements': {
    description: 'List the jurisdiction matrix used by the Compliance Audit Agent: US federal and state privacy/AI/marketing/minor/accessibility rules plus EU/EEA, UK, Canada/Quebec, Brazil, and Australia. Use this to explain scope or determine applicability before an audit. This is an audit aid, not legal advice.',
    parameters: obj({}),
    mutates: false,
  },
  'compliance.run_audit': {
    description: 'Invoke the Compliance Audit Agent against a project\'s connected GitHub repositories. It records a scored report and files one independently remediable ticket per detected gap for the deep source review. Requires projectId and manager permission. Call this when a user asks to audit a website, application, privacy, AI, or jurisdictional compliance.',
    parameters: obj({ projectId: N }, ['projectId']),
    mutates: true,
  },
  'audits.list': {
    description: 'List the shared BuilderForce audit catalog available from Web, VSIX, and Rovr.',
    parameters: obj({}),
    mutates: false,
  },
  'audits.run': {
    description: 'Start a cloud diagnostic audit of a connected project repository. Select auditId from audits.list. Returns the tracked run, report briefing and cloud dispatch status. Remediation tickets are saved from the findings.',
    parameters: obj({ projectId: N, auditId: S }, ['projectId', 'auditId']),
    mutates: true,
  },
  'audits.get_run': {
    description: 'Read the status, source context, findings and saved report id of an audit run.',
    parameters: obj({ projectId: N, auditId: S, runId: S }, ['projectId', 'auditId', 'runId']),
    mutates: false,
  },
  'audits.report_findings': {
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
    mutates: true,
  },
});
