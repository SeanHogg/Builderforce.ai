/**
 * scan-codebase's analyzers over the scanned texts, reused through their public exports (never reimplemented):
 *   run-delta    the rule registry + the duplicates analyzer, the whole tree fed as ADDED files (before = empty);
 *   code-shield  `scanText` with SECRET_RULES + SAST_RULES.
 * Each pushes into the shared `findings` / `skipped` / `analyzerStatus` arrays. Package TypeScript source is imported here, so
 * the caller has already re-run under tsx.
 */
import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { SKIPPED_RUN_DELTA_RULES } from './scanCodebaseRules.mjs';
import { isSecretRule, lineSnippet, maskSnippet } from './scanCodebaseSnippets.mjs';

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

/** @param {{ repo: string, out: string, texts: Map<string, string>, findings: object[], skipped: object[], analyzerStatus: object[] }} ctx */
export async function runRunDelta({ repo, out, texts, findings, skipped, analyzerStatus }) {
  const rd = await import(source('../../packages/run-delta/src/index.ts'));
  const { computeRunDelta, defaultDimensionRegistry, duplicatesAnalyze, memoryFingerprintCache, ANALYZER_TOOLS } = rd;
  const { parseSync } = await import(pathToFileURL(createRequire(join(repo, 'packages', 'code', 'package.json')).resolve('oxc-parser')).href);
  const { duplicateSyntaxPort } /* non-JS languages: the ONE Node tree-sitter binding */ = await import(source('../../packages/code/src/parse/node/index.ts'));

  const registry = defaultDimensionRegistry();
  const sha = (text) => createHash('sha256').update(text).digest('hex');
  const changed = [];
  const sideTexts = new Map();
  for (const [path, text] of texts) {
    const hash = sha(text);
    sideTexts.set(path, { path, text: text.replace(/\r\n/g, '\n'), hash });
    changed.push({ path, afterHash: hash, attribution: 'run-authored', status: 'added' });
  }
  for (const [id, reason] of Object.entries(SKIPPED_RUN_DELTA_RULES)) skipped.push({ analyzer: 'run-delta', rule: id, reason });

  const rules = registry.rules.filter((r) => !(r.id in SKIPPED_RUN_DELTA_RULES));
  const errors = [];
  const analyze = duplicatesAnalyze(allAddedTree(texts), duplicatesOptions({
    cache: memoryFingerprintCache(Infinity), parse: (path, text) => parseSync(path, text), syntax: duplicateSyntaxPort(),
    onError: (e) => errors.push(e instanceof Error ? e.message : String(e)),
  }));
  const empty = { manifestGeneration: '', merkleRoot: '', findings: [], imports: new Map(), badges: new Map(), meta: {} };
  const delta = await computeRunDelta(
    { runId: 'scan-codebase', mode: 'interactive', files: changed },
    { ...registry, rules, metrics: registry.metrics.filter(metric => metric.reads.every(input => input === "content")), analyzers: registry.analyzers.filter((row) => row.tool === ANALYZER_TOOLS.duplicates) },
    {
      texts: async (side) => (side === 'after' ? sideTexts : new Map()),
      facts: async () => empty,
      churn: async () => new Map(),
      pastScores: async () => [],
      analyze,
    },
  );
  const ruleStatus = new Map();
  // Record actual measurement status, including rules that produced no findings.
  writeFileSync(join(out, 'coverage.json'), JSON.stringify({
    dimensions: delta.dimensions.map(({ id, verdict, reasons, findings: dimFindings, metrics }) => ({
      id, verdict, reasons, findings: dimFindings.length, metrics,
      rules: rules.filter(r => r.dimension === id).map(r => r.id),
    })),
    requiresStructure: registry.metrics.filter(metric => metric.reads.includes('structure')).map(metric => metric.id),
    additionalAnalyzers: registry.analyzers.filter(row => row.tool !== ANALYZER_TOOLS.duplicates).map(row => row.tool),
  }, null, 2));
  for (const dim of delta.dimensions) {
    for (const m of dim.measuredBy ?? []) ruleStatus.set(m.tool ?? m.id ?? JSON.stringify(m), m);
    for (const f of dim.findings) {
      const at = f.evidence.find((e) => e.side === 'after') ?? f.evidence[0];
      const file = at?.path ?? f.identity.members?.[0]?.split('#')[0] ?? '';
      const members = f.ruleId === 'duplicate-implementation' ? f.evidence.map((e) => `${e.path}:${e.line ?? '?'}`).join(' | ') : '';
      const snippet = at?.snippet ?? lineSnippet(texts, file, at?.line);
      findings.push({
        analyzer: 'run-delta', ruleId: f.ruleId, severity: f.severity, file, line: at?.line ?? 0,
        message: `${f.dimension}: ${Object.entries(f.params).map(([k, v]) => `${k}=${v}`).join(' ')}${members ? ` ${members}` : ''}`.trim(),
        snippet: maskSnippet(snippet, isSecretRule(f.ruleId)),
      });
    }
    if (dim.verdict === 'not_measured' && dim.reasons?.length) skipped.push({ analyzer: 'run-delta', rule: `dimension ${dim.id}`, reason: dim.reasons.join(', ') });
  }
  const measured = [...ruleStatus.values()].filter((m) => m.status && m.status !== 'ok' && m.status !== 'measured');
  for (const m of measured) skipped.push({ analyzer: 'run-delta', rule: m.tool ?? m.id ?? '?', reason: `${m.status}${m.reason ? `: ${m.reason}` : ''}` });
  analyzerStatus.push({ analyzer: 'run-delta', status: 'ok', detail: `${rules.length} rules + duplicates over ${texts.size} files${errors.length ? `; ${errors.length} parse errors (files not measured for duplicates)` : ''}` });
}

/** @param {{ profile: string, texts: Map<string, string>, findings: object[], analyzerStatus: object[] }} ctx */
export async function runCodeShield({ profile, texts, findings, analyzerStatus }) {
  const cs = await import(source('../../packages/code-shield/src/index.ts'));
  let n = 0;
  for (const [path, text] of texts) {
    for (const f of cs.scanText({ path, content: text }, profile)) {
      n += 1;
      findings.push({
        analyzer: 'code-shield', ruleId: f.ruleId ?? 'unknown', severity: f.severity ?? 'warning', file: path,
        line: f.line ?? 0, message: `[${f.category}] ${f.title}`, snippet: maskSnippet(lineSnippet(texts, path, f.line), f.category === 'secret'),
      });
    }
  }
  analyzerStatus.push({ analyzer: 'code-shield', status: 'ok', detail: `profile ${profile}, ${n} findings over ${texts.size} files` });
}
