import { getTool } from './toolDefinitions.js';
import { localizeTool } from './toolMessages.js';
import { DiagnosticCatalog } from './catalog.js';
import { DEFAULT_TOOL_LOCALE, TOOL_LOCALES } from './locales.js';

import { isMaturityFrameworkId, MATURITY_FRAMEWORK_IDS, supportsMaturityFrameworks } from './maturityFrameworks.js';
import { SYSTEM_AUDITS, getSystemAudit } from './systemAudits.js';
import type { AuditScanContext, ScannedRepo } from './auditEvidence.js';

const catalog = new DiagnosticCatalog();
const invalid = (error: string) => ({ ok: false, error });
const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const count = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;
const repoFlags = [
  'read', 'hasCi', 'hasTests', 'hasReadme',
  'hasLicense', 'hasSecurityPolicy', 'hasDependencyManifest', 'hasLockfile',
  'hasCodeowners', 'hasContributing', 'hasPrivacyPolicy', 'hasTermsOfService',
  'hasCookiePolicy', 'hasCookieConsent', 'hasUnsubscribe', 'hasDataExport',
  'hasDataDeletion', 'hasRetentionPolicy', 'hasRightsRequestWorkflow', 'hasUniversalOptOut',
  'hasDpa', 'hasSubprocessorRegister', 'hasDataInventory', 'hasImpactAssessment',
  'hasPrivacyIncidentResponse', 'hasAiTransparency', 'hasAutomatedDecisionSafeguards', 'hasMinorSafety',
  'hasTransferSafeguards', 'hasAccessibilityEvidence',
] as const satisfies readonly (keyof ScannedRepo)[];

const auditInput = {
  projectId: 'nonnegative integer', projectName: 'string', reposConfigured: 'count including unread repos',
  repos: [{ provider: 'string', owner: 'string', repo: 'string', defaultBranch: 'string',
    fileCount: 'count', suspectedSecrets: 'count', ...Object.fromEntries(repoFlags.map(k => [k, 'boolean'])),
    verifiedPrivacy: 'optional map of signals to booleans' }],
  governance: 'optional counts {total, implemented}',
  planning: 'optional counts {objectives, keyResults, initiatives} and booleans {hasVisionDoc, hasRoadmap}',
};

function validAudit(v: Record<string, unknown>): v is Record<string, unknown> & AuditScanContext {
  const { repos, governance: g, planning: p } = v;
  return count(v.projectId) && typeof v.projectName === 'string' && count(v.reposConfigured) &&
    Array.isArray(repos) && repos.length <= v.reposConfigured &&
    repos.every(r => record(r) && ['provider', 'owner', 'repo', 'defaultBranch'].every(k => typeof r[k] === 'string') &&
      count(r.fileCount) && count(r.suspectedSecrets) && repoFlags.every(k => typeof r[k] === 'boolean') &&
      (r.verifiedPrivacy === undefined || (record(r.verifiedPrivacy) && Object.values(r.verifiedPrivacy).every(x => typeof x === 'boolean')))) &&
    (g === undefined || (record(g) && count(g.total) && count(g.implemented) && g.implemented <= g.total)) &&
    (p === undefined || (record(p) && count(p.objectives) && count(p.keyResults) && count(p.initiatives) &&
      typeof p.hasVisionDoc === 'boolean' && typeof p.hasRoadmap === 'boolean'));
}

/** No account lookups. Inspect definitions before sending evidence or answers. */
export function runDiagnostic({ id, input, locale = DEFAULT_TOOL_LOCALE, framework }: Record<string, unknown>) {
  const language = TOOL_LOCALES.find(l => l === locale);
  if (!language) return invalid('Unknown locale');
  if (id === undefined && input === undefined && framework === undefined) {
    const tools = catalog.list(language).map(({ id, name, kind }) => ({ id, name, kind }));
    return { ok: true, locales: TOOL_LOCALES, tools: [...tools, ...SYSTEM_AUDITS.map(({ id, name }) => ({ id, name, kind: 'audit' }))] };
  }
  if (typeof id !== 'string') return invalid('Provide a diagnostic id');
  if (input !== undefined && !record(input)) return invalid('Expected an input object');
  const audit = getSystemAudit(id);
  if (audit) {
    if (framework !== undefined) return invalid('Frameworks require a maturity diagnostic');
    if (!input) return { ok: true, definition: { id, name: audit.name, kind: 'audit', input: auditInput } };
    if (!validAudit(input)) return invalid('Expected audit evidence matching the input definition');
    return { ok: true, result: audit.scan(input) };
  }
  const source = getTool(id);
  if (!source) return invalid('Unknown diagnostic id');
  const tool = localizeTool(source, language);
  const frameworks = supportsMaturityFrameworks(tool) ? MATURITY_FRAMEWORK_IDS : undefined;
  if (framework !== undefined && (!isMaturityFrameworkId(framework) || !frameworks)) return invalid('Unsupported framework');
  if (!input) return { ok: true, definition: catalog.getDefinition(id, language), frameworks };
  if (tool.kind === 'analyzer') {
    const values: Record<string, string> = {};
    for (const [key, value] of Object.entries(input)) {
      const field = tool.fields.find(f => f.id === key);
      if (!field || typeof value !== 'string' || value.length > 1_000_000 ||
          (field.options && !field.options.some(o => o.value === value))) return invalid('Invalid field: ' + key);
      values[key] = value;
    }
    const missing = tool.fields.find(f => f.required && !values[f.id]?.trim());
    if (missing) return invalid('Missing field: ' + missing.id);
    return { ok: true, result: catalog.analyze(id, values, language) };
  }
  const values: Record<string, number> = {};
  if (tool.kind === 'calculator') for (const field of tool.inputs) values[field.id] = field.default;
  for (const [key, value] of Object.entries(input)) {
    if (typeof value !== 'number' || !Number.isFinite(value)) return invalid('Expected a number: ' + key);
    if (tool.kind === 'calculator') {
      const field = tool.inputs.find(f => f.id === key);
      if (!field || value < (field.min ?? -Infinity) || value > (field.max ?? Infinity) ||
          (field.options && !field.options.some(o => o.value === value))) return invalid('Invalid input: ' + key);
    } else {
      const valid = tool.kind === 'quiz'
        ? tool.questions.some(q => q.id === key && q.options.some(o => o.level === value))
        : tool.sections.some(s => s.questions.some(q => q.id === key)) && tool.scale.some(a => a.value === value);
      if (!valid) return invalid('Invalid answer: ' + key);
    }
    values[key] = value;
  }
  return { ok: true, result: catalog.compute(id, values, framework, language) };
}
