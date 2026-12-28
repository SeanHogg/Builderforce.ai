import { SCAN_PROFILES, scanText, type ScanProfileId } from '@builderforce/code-shield';
import type { DeltaFinding, DeltaPorts, DeltaRule, SideFacts } from '../run-delta/contract.js';
import { DELTA_ANALYSIS_ROWS, defaultDimensionRegistry } from '../run-delta/registry/dimensions.js';
import { staticFileDelta } from '../run-delta/staticSession.js';
export { compareBaseline, findingKey } from './registry.mjs';
import { syntaxRules, syntaxCollector } from './syntaxRules.mjs';
import { projectRules, projectRows } from './projectRules.mjs';
import { frontendFindings, frontendRules } from './frontendRules.mjs';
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

export const SNAPSHOT_RULES = ['cycle', 'partition-violation', 'god-module'];
const fromGraph = (id: string) => SNAPSHOT_RULES.includes(id);

type Texts = ReadonlyMap<string, string>;

export function repoRules(rules: readonly DeltaRule[], skipped?: object[]) {
  for (const [rule, reason] of Object.entries(SKIPPED_RUN_DELTA_RULES)) {
    skipped?.push({ analyzer: 'run-delta', rule, reason });
  }
  return rules.filter(r => {
    if (Object.hasOwn(SKIPPED_RUN_DELTA_RULES, r.id)) return false;
    if (!r.reads.includes('structure') || fromGraph(r.id)) return true;
    skipped?.push({ analyzer: 'run-delta', rule: r.id, reason: 'Requires an external analyzer report' });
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
      analyzer: fromGraph(f.ruleId) ? 'knowledge' : 'run-delta', ruleId: f.ruleId, severity: f.severity, file, line: at?.line ?? 0,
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
    ...[...frontendRules, ...syntaxRules, ...projectRules].map(({ id, scope }) => ({ id, scope, requiresIndex: false })),
    ...DELTA_ANALYSIS_ROWS.map(({ id, scope, requiresIndex }) => ({ id, scope, requiresIndex: requiresIndex && !fromGraph(id) })),
    // Several product patterns can emit the same logical rule.
    ...Array.from(new Set(SCAN_PROFILES['pr-diff'].ruleSets.flat().map(r => r.id)), id => ({ id, scope: 'product' as const })),
  ]);
}

/** A repository is an all-added snapshot. Only a host with a syntax port adds duplicate analysis. */
export async function scanRepository(texts: Texts, ruleIds: string[], signal?: AbortSignal, analyze?: DeltaPorts['analyze'], imports?: ReadonlyMap<string, string[]> | Promise<SideFacts>) {
  const afterFacts = imports instanceof Promise ? imports : ruleIds.some(fromGraph)
    ? (await import('./snapshotFacts.js')).snapshotFacts(texts, signal, imports) : undefined;
  return staticFileDelta(Array.from(texts, ([path, after]) => ({ path, before: null, after })), {
    runId: 'scan-codebase', afterFacts, ruleIds, signal, analyze, analyzerTools: ['duplicates'], contentMetrics: true,
  });
}

export function availableRules(scope: 'repo' | 'product') {
  return new Set(scanRegistry().filter(r => r.scope === 'product' || (r.scope === scope && !r.requiresIndex)).map(r => r.id));
}

export function projectFindings(texts: Texts, enabled: (id: string) => boolean = () => true, dependencies?: Texts, partial = false): Finding[] {
  const rules = frontendRules.filter(rule => enabled(rule.id));
  const rows: Finding[] = [];
  const cache = new Map();
  const snapshot = dependencies ? new Map([...texts, ...dependencies]) : texts;
  for (const rule of projectRules) {
    if (rule.prepare || !enabled(rule.id) || (partial && rule.whole && !dependencies)) continue;
    const inputs = rule.whole || rule.support ? snapshot : texts;
    if (!rule.ready || rule.ready(inputs)) for (const row of projectRows(rule, inputs, cache)) rows.push(row);
  }
  if (rules.length) for (const [file, text] of texts) {
    for (const finding of frontendFindings(file, text, rules)) rows.push(finding);
  }
  return rows;
}

export async function scanTexts(texts: Texts, scope: 'repo' | 'product', rules?: string[], signal?: AbortSignal, syntaxErrors?: Set<string>, dependencies?: Texts, partial = false) {
  const selected = availableRules(scope);
  if (rules?.some(id => !selected.has(id))) throw new RangeError('Unknown rule for this scope');
  const enabled = (id: string) => !rules || rules.includes(id);
  const findings: Finding[] = [];
  signal?.throwIfAborted();
  if (scope === 'repo') {
    for (const row of projectFindings(texts, enabled, dependencies, partial)) findings.push(row);
    const snapshot = dependencies ? new Map([...texts, ...dependencies]) : texts;
    const syntax = syntaxCollector(texts, syntaxRules.some(rule => enabled(rule.id)), SNAPSHOT_RULES.some(enabled),
      snapshot, id => enabled(id) && (!partial || !!dependencies));
    if (syntax.pending.size) {
      // Browser and Worker hosts cannot load native oxc. Both parsers supply ESTree.
      const { parse } = await import('@babel/parser');
      for (const file of syntax.pending) {
        signal?.throwIfAborted();
        const text = snapshot.get(file)!;
        let result;
        try {
          result = parse(text, {
            sourceType: 'unambiguous', errorRecovery: true,
            plugins: ['estree', 'decorators-legacy', 'typescript', ...(/\.[jt]sx$/.test(file) ? ['jsx' as const] : [])],
          });
        } catch (cause) {
          if (!syntaxErrors) throw new Error('Could not parse ' + file, { cause });
          syntaxErrors.add(file);
          continue;
        }
        if (result.errors?.length) syntaxErrors?.add(file);
        syntax.consume(file, text, result);
      }
    }
    for (const row of syntax.finish()) findings.push(row);
    for (const row of syntax.findings) if (enabled(row.ruleId)) findings.push(row);
    const ruleIds = repoRules(defaultDimensionRegistry().rules).map(r => r.id).filter(enabled);
    if (ruleIds.length) {
      const delta = await scanRepository(texts, ruleIds, signal, undefined, syntax.imports);
      for (const d of delta.dimensions) for (const row of deltaFindings(d.findings, texts)) findings.push(row);
    }
  }
  if (SCAN_PROFILES['pr-diff'].ruleSets.some(set => set.some(r => enabled(r.id)))) {
    for (const finding of productFindings(texts)) if (enabled(finding.ruleId)) findings.push(finding);
  }
  return findings;
}
