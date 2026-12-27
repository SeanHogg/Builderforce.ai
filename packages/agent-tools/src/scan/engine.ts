import { SCAN_PROFILES, scanText, type ScanProfileId } from '@builderforce/code-shield';
import type { DeltaFinding, DeltaPorts, DeltaRule } from '../run-delta/contract.js';
import { DELTA_ANALYSIS_ROWS, defaultDimensionRegistry } from '../run-delta/registry/dimensions.js';
import { staticFileDelta } from '../run-delta/staticSession.js';
export { compareBaseline, findingKey } from './registry.mjs';
import { registerRules } from './registry.mjs';
import { SKIPPED_RUN_DELTA_RULES } from './scope.js';
import { isSecretRule, lineSnippet, maskSnippet } from './snippets.js';

export interface Finding {
  analyzer: string;
  ruleId: string;
  severity: string;
  file: string;
  line: number;
  message: string;
  snippet: string;
}

type Texts = ReadonlyMap<string, string>;

export function repoRules(rules: readonly DeltaRule[], skipped?: object[]) {
  for (const [rule, reason] of Object.entries(SKIPPED_RUN_DELTA_RULES)) {
    skipped?.push({ analyzer: 'run-delta', rule, reason });
  }
  return rules.filter(r => {
    if (Object.hasOwn(SKIPPED_RUN_DELTA_RULES, r.id)) return false;
    if (!r.reads.includes('structure')) return true;
    skipped?.push({ analyzer: 'run-delta', rule: r.id, reason: 'Requires structure facts from an index' });
    return false;
  });
}

export function deltaFindings(rows: readonly DeltaFinding[], texts: Texts): Finding[] {
  return rows.map(f => {
    const at = f.evidence.find(e => e.side === 'after') ?? f.evidence[0];
    const file = at?.path ?? f.identity.members?.[0]?.split('#')[0] ?? '';
    const members = f.ruleId === 'duplicate-implementation' ? f.evidence.map(e => e.path + ':' + (e.line ?? '?')).join(' | ') : '';
    const params = Object.entries(f.params).map(([k, v]) => k + '=' + v).join(' ');
    return {
      analyzer: 'run-delta', ruleId: f.ruleId, severity: f.severity, file, line: at?.line ?? 0,
      message: [f.dimension + ':', params, members].join(' ').trim(),
      snippet: maskSnippet(at?.snippet ?? lineSnippet(texts, file, at?.line), isSecretRule(f.ruleId)),
    };
  });
}

export function productFindings(texts: Texts, profile: ScanProfileId = 'pr-diff'): Finding[] {
  const findings: Finding[] = [];
  for (const [file, content] of texts) {
    for (const f of scanText({ path: file, content }, profile)) {
      findings.push({
        analyzer: 'code-shield', ruleId: f.ruleId ?? 'unknown', severity: f.severity ?? 'warning', file,
        line: f.line ?? 0, message: '[' + f.category + '] ' + f.title,
        snippet: maskSnippet(lineSnippet(texts, file, f.line), f.category === 'secret'),
      });
    }
  }
  return findings;
}

export function scanRegistry() {
  return registerRules([
    ...DELTA_ANALYSIS_ROWS.map(({ id, scope, requiresIndex }) => ({ id, scope, requiresIndex })),
    // Several product patterns can emit the same logical rule.
    ...Array.from(new Set(SCAN_PROFILES['pr-diff'].ruleSets.flat().map(r => r.id)), id => ({ id, scope: 'product' as const })),
  ]);
}

/** A repository is an all-added snapshot. Only a host with a syntax port adds duplicate analysis. */
export function scanRepository(texts: Texts, ruleIds: string[], signal?: AbortSignal, analyze?: DeltaPorts['analyze']) {
  return staticFileDelta(Array.from(texts, ([path, after]) => ({ path, before: null, after })), {
    runId: 'scan-codebase', ruleIds, signal, analyze, analyzerTools: ['duplicates'], contentMetrics: true,
  });
}

export function availableRules(scope: 'repo' | 'product') {
  return new Set(scanRegistry().filter(r => r.scope === 'product' || (r.scope === scope && !r.requiresIndex)).map(r => r.id));
}

export async function scanTexts(texts: Texts, scope: 'repo' | 'product', rules?: string[], signal?: AbortSignal) {
  const selected = availableRules(scope);
  if (rules?.some(id => !selected.has(id))) throw new RangeError('Unknown rule for this scope');
  const enabled = (id: string) => !rules || rules.includes(id);
  const findings: Finding[] = [];
  signal?.throwIfAborted();
  if (scope === 'repo') {
    const ruleIds = repoRules(defaultDimensionRegistry().rules).map(r => r.id).filter(enabled);
    if (ruleIds.length) {
      const delta = await scanRepository(texts, ruleIds, signal);
      for (const d of delta.dimensions) for (const row of deltaFindings(d.findings, texts)) findings.push(row);
    }
  }
  if (SCAN_PROFILES['pr-diff'].ruleSets.some(set => set.some(r => enabled(r.id)))) {
    for (const finding of productFindings(texts)) if (enabled(finding.ruleId)) findings.push(finding);
  }
  return findings;
}
