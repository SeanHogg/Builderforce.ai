/**
 * scan-codebase's analyzers over the scanned texts, reused through their public exports (never reimplemented):
 *   run-delta    the rule registry + the duplicates analyzer, the whole tree fed as ADDED files (before = empty);
 *   code-shield  `scanText` with SECRET_RULES + SAST_RULES;
 *   code-health  cyclomatic complexity and structural memory risks per production file (`../codeHealth.ts`).
 * Each pushes into the shared `findings` / `skipped` / `analyzerStatus` arrays. Package TypeScript source is imported here, so
 * the caller has already re-run under tsx.
 */
import { projectRules } from '../projectRules.mjs';
import { frontendRules } from '../frontendRules.mjs';
import { syntaxRules, syntaxCollector } from '../syntaxRules.mjs';
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

const source = (p) => new URL(p, import.meta.url).href;

/**
 * The duplicates analyzer's options for a whole-tree scan: every dir, one unbounded cache, oxc for JS/TS AND the tree-sitter
 * `syntax` port for every other language (without it, Rust/Go/Python/... copies would never be measured).
 */
export const duplicatesOptions = ({ cache, parse, syntax, onError }) => ({ dirs: [''], cache, parse, syntax, onError });

/** The all-added side tree: `after` is the scanned texts, `before` is empty. */
export const allAddedTree = (texts) => ({
  list: async (side) => (side === 'after' ? [...texts.keys()] : []),
  read: async (side, path) => (side === 'after' ? texts.get(path) ?? null : null),
});

/** Deliver one oxc program to both the duplicate detector and syntax rules. */
export function sharedParser(repo, syntax, skipped) {
  const { parseSync } = createRequire(join(repo, 'packages/code/package.json'))('oxc-parser');
  return (file, text) => {
    const result = parseSync(file, text);
    if (syntax?.pending.has(file)) {
      if (result.errors.length) skipped.push({ analyzer: 'guard', rule: file, reason: 'Syntax errors during parse' });
      syntax.consume(file, text, result);
    }
    return result;
  };
}

/** @param {{ repo: string, out: string, texts: Map<string, string>, findings: object[], skipped: object[], analyzerStatus: object[] }} ctx */
export async function runRunDelta({ delta: worker, pending, healthRows, timingsMs = {}, repo, out, texts, findings, skipped, analyzerStatus }) {
  const rd = await import(source('../../run-delta/index.ts'));
  const { defaultDimensionRegistry, duplicatesAnalyze, memoryFingerprintCache, ANALYZER_TOOLS } = rd;
  const { duplicateSyntaxPort } /* non-JS languages: the ONE Node tree-sitter binding */ = await import(source('../../../../code/src/parse/node/index.ts'));

  const { projectFindings, SNAPSHOT_RULES, scanRepository, repoRules, deltaFindings } = await import(source('../engine.ts'));
  const registry = defaultDimensionRegistry();
  const guardRules = [...syntaxRules, ...frontendRules].map(rule => rule.id);
  for (const rule of projectRules) {
    if (rule.ready && !rule.ready(texts)) skipped.push({ analyzer: 'guard', rule: rule.id, reason: 'Required project inputs absent' });
    else guardRules.push(rule.id);
  }
  analyzerStatus.push({ analyzer: 'guard', status: 'ok', detail: 'Shared repository snapshot', rules: guardRules });
  let start = Date.now();
  for (const row of projectFindings(texts)) findings.push(row);
  const rules = repoRules(registry.rules, skipped);
  timingsMs.project = Date.now() - start;
  start = Date.now();
  const parallel = await pending;
  timingsMs.workerWait = Date.now() - start;
  if (parallel?.error) throw parallel.error;
  if (parallel) for (const row of parallel.skipped) skipped.push(row);
  const errors = parallel?.errors ?? [];
  const syntax = parallel ?? syntaxCollector(texts, true, true);
  const parse = sharedParser(repo, parallel ? null : syntax, skipped);
  start = Date.now();
  const options = duplicatesOptions({
    cache: memoryFingerprintCache(Infinity), parse, syntax: duplicateSyntaxPort(),
    onError: (e) => errors.push(e instanceof Error ? e.message : String(e)),
  });
  const analyze = duplicatesAnalyze(allAddedTree(texts), options);
  const duplicates = parallel
    ? (await import(source('../../run-delta/analysis/duplicatesAnalyzer.ts'))).analyzeFingerprints(parallel.prints, 'after', options)
    : await analyze('after', ANALYZER_TOOLS.duplicates);
  if (duplicates.status === 'failed') throw new Error('Duplicate analysis failed: ' + (errors[0] ?? duplicates.reason));
  // Complete syntax coverage for files excluded by the duplicate detector.
  for (const file of syntax.pending ?? []) parse(file, texts.get(file));
  for (const row of syntax.finish()) findings.push(row);
  for (const row of syntax.findings) findings.push(row);
  timingsMs.syntaxAndDuplicates = Date.now() - start;
  start = Date.now();
  const reuseMeasurement = async (side, tool) => side === 'after' && tool === ANALYZER_TOOLS.duplicates
    ? duplicates : analyze(side, tool);
  const facts = parallel && (await import(source('../snapshotFacts.ts'))).snapshotFacts(texts, undefined, syntax.imports, parallel.rows);
  const delta = worker
    ? await worker.finish({ facts, after: duplicates, before: await analyze('before', ANALYZER_TOOLS.duplicates) })
    : await scanRepository(texts, rules.map(r => r.id), undefined, reuseMeasurement, facts ? Promise.resolve(facts) : syntax.imports);
  timingsMs.graphAndRules = Date.now() - start;
  analyzerStatus.push({ analyzer: 'knowledge', status: 'ok', detail: 'In-memory graph over the scan snapshot', rules: SNAPSHOT_RULES });
  const ruleStatus = new Map();
  // The code-health stage reports its own failure. Here it only means complexity was not measured.
  const complexityMeasured = !!healthRows && await healthRows.then(() => true, () => false);
  // Record actual measurement status, including rules that produced no findings.
  writeFileSync(join(out, 'coverage.json'), JSON.stringify({
    duplicateDiagnostics: errors,
    dimensions: delta.dimensions.map(({ id, verdict, reasons, findings: dimFindings, metrics }) => ({
      id, verdict, reasons, findings: dimFindings.length, metrics,
      rules: rules.filter(r => r.dimension === id).map(r => r.id),
    })),
    requiresStructure: registry.metrics.filter(metric => metric.reads.includes('structure')).map(metric => metric.id)
      .filter(id => !(complexityMeasured && id === 'complexity')),
    additionalAnalyzers: registry.analyzers.filter(row => row.tool !== ANALYZER_TOOLS.duplicates).map(row => row.tool),
  }, null, 2));
  for (const dim of delta.dimensions) {
    for (const m of dim.measuredBy ?? []) ruleStatus.set(m.tool ?? m.id ?? JSON.stringify(m), m);
    for (const finding of deltaFindings(dim.findings, texts)) findings.push(finding);
    if (dim.verdict === 'not_measured' && dim.reasons?.length) skipped.push({ analyzer: 'run-delta', rule: `dimension ${dim.id}`, reason: dim.reasons.join(', ') });
  }
  const measured = [...ruleStatus.values()].filter((m) => m.status && m.status !== 'ok' && m.status !== 'measured');
  for (const m of measured) skipped.push({ analyzer: 'run-delta', rule: m.tool ?? m.id ?? '?', reason: `${m.status}${m.reason ? `: ${m.reason}` : ''}` });
  analyzerStatus.push({ analyzer: 'run-delta', status: 'ok', detail: `${rules.length} rules + duplicates over ${texts.size} files${errors.length ? `; ${errors.length} parse errors (files not measured for duplicates)` : ''}` });
}

/** @param {{ profile: string, texts: Map<string, string>, findings: object[], analyzerStatus: object[] }} ctx */
export async function runCodeShield({ pending, profile, texts, findings, analyzerStatus }) {
  const { productFindings } = await import(source('../engine.ts'));
  const parallel = await pending;
  if (parallel?.error) throw parallel.error;
  const results = parallel?.product ?? productFindings(texts, profile);
  for (const finding of results) findings.push(finding);
  const n = results.length;
  analyzerStatus.push({ analyzer: 'code-shield', status: 'ok', detail: `profile ${profile}, ${n} findings over ${texts.size} files` });
}

/** Code-health rows from the scan workers, or measured here when no worker ran. */
export async function measureHealthRows({ pending, texts }) {
  const parallel = await pending;
  if (parallel?.error) throw parallel.error;
  if (parallel) return parallel.health;
  const { measureCodeHealth } = await import(source('../codeHealth.ts'));
  const { duplicateSyntaxPort } = await import(source('../../../../code/src/parse/node/index.ts'));
  return measureCodeHealth(texts, duplicateSyntaxPort());
}

/** @param {{ healthRows: Promise<object[]>, out: string, texts: Map<string, string>, findings: object[], analyzerStatus: object[] }} ctx */
export async function runCodeHealth({ healthRows, out, texts, findings, analyzerStatus }) {
  const rows = await healthRows;
  const { reduceCodeHealth, CODE_HEALTH_RULES } = await import(source('../codeHealth.ts'));
  const { findings: results, report } = reduceCodeHealth(rows, texts);
  for (const finding of results) findings.push(finding);
  writeFileSync(join(out, 'code-health.json'), JSON.stringify(report, null, 2));
  analyzerStatus.push({
    analyzer: 'code-health', status: 'ok', rules: CODE_HEALTH_RULES,
    detail: `complexity over ${rows.length} files; memory measured in ${report.measured}, unmeasured in ${report.unmeasured.length}, truncated in ${report.truncated}`,
  });
  return { health: report };
}
