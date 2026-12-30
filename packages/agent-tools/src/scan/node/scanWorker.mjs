import { parentPort, workerData } from 'node:worker_threads';
import { projectRules } from '../projectRules.mjs';
import { syntaxCollector } from '../syntaxRules.mjs';
import { allAddedTree, duplicatesOptions, sharedParser } from './scanCodebaseAnalyzers.mjs';
import { collectFingerprints, memoryFingerprintCache } from '../../run-delta/analysis/duplicatesAnalyzer.ts';
import { duplicateSyntaxPort } from '../../../../code/src/parse/node/index.ts';
import { snapshotExtractor } from '../snapshotFacts.ts';
import { productFindings } from '../engine.ts';
import { measureCodeHealth } from '../codeHealth.ts';
import { isCodePath } from '../../knowledge/codePack.ts';

const { profile, texts, contexts, plan, repo, measureHealth } = workerData;
const syntaxPort = duplicateSyntaxPort();
const measures = contexts.map(([id, context]) => {
  const rule = projectRules.find(row => row.id === id);
  return (file, parsed) => rule.measure(file, parsed, context);
});
const facts = new Map();
const syntax = syntaxCollector(texts, true, true, texts, undefined, {
  candidate: file => plan.has(file),
  consume(file, parsed) {
    const ids = plan.get(file);
    if (ids) facts.set(file, ids.map(i => [i, measures[i](file, parsed)]));
  },
});
const errors = [], skipped = [];
const parse = sharedParser(repo, syntax, skipped);
const prints = await collectFingerprints(allAddedTree(texts), 'after', duplicatesOptions({
  cache: memoryFingerprintCache(Infinity), parse, syntax: syntaxPort,
  onError: e => errors.push(e instanceof Error ? e.message : String(e)),
}));
const remaining = new Set(syntax.pending);
for (const file of remaining) parse(file, texts.get(file));
const extract = snapshotExtractor();
const rows = new Map();
for (const [file, text] of texts) if (isCodePath(file)) rows.set(file, extract(file, text));
const product = profile === undefined ? [] : productFindings(texts, profile);
const health = measureHealth ? await measureCodeHealth(texts, syntaxPort) : [];
parentPort.postMessage({ health, product, prints, facts, rows, errors, skipped, remaining, imports: syntax.imports, findings: syntax.findings });
