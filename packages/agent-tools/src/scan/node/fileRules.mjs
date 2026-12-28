import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve, relative } from 'node:path';
import { collectSourceFiles } from './collectSourceFiles.mjs';
import { SKIP_DIRS } from './skipDirs.mjs';
import { frontendFindings, frontendRules } from '../frontendRules.mjs';
import { compareBaseline, findingKey } from '../registry.mjs';
import { evaluateRatchet, readBaseline } from './ratchet.mjs';

import { syntaxCandidate, syntaxFindings } from '../syntaxRules.mjs';
import { projectRows, prepareProjects } from '../projectRules.mjs';
import { loadParser } from './oxcParse.mjs';

const catches = 'check:silent-catches';
const bodies = 'check:unvalidated-bodies';

function siteKeys(findings) {
  const counts = new Map();
  return findings.map(finding => {
    const key = findingKey(finding);
    const n = (counts.get(key) ?? 0) + 1;
    counts.set(key, n);
    return n === 1 ? key : key + '#' + n;
  });
}

/** One read and at most one native parse per source file in overlapping guard targets. */
export function runFileRules(root, rows, update = false, parserRoot = root) {
  const start = Date.now();
  const results = new Map(rows.map(row => [row.id, []]));
  const rules = frontendRules.filter(r => results.has(r.id));
  const projects = rows.filter(row => row.run || row.prepare);
  const snapshot = new Map();
  const parse = results.has(catches) || results.has(bodies) || rows.some(row => row.inspect || row.prepare) ? loadParser(parserRoot) : undefined;
  const pending = new Map();
  const targets = [...new Set(rows.flatMap(row => row.targets))];
  for (const target of targets.includes('.') ? ['.'] : targets.filter(t => !targets.some(parent => t.startsWith(parent + '/')))) {
    const src = resolve(root, target);
    const match = name => /\.tsx?$/.test(name) || /\.(?:sql|tsv|json|txt|[cm]?[jt]sx?|css|mdx?)$/.test(name);
    for (const full of collectSourceFiles(src, { match, allowFile: true, skipDirs: SKIP_DIRS, missingOk: rows.every(r => r.inspect), symlinks: 'skip', sorted: true })) {
      const file = relative(root, full).replaceAll('\\', '/');
      const owners = projects.filter(row => row.accepts(file));
      if (!owners.length && !rows.some(r => r.inspect && /\.[cm]?[jt]sx?$/.test(file)) && !rows.some(row => !row.run && row.targets.some(t => file.startsWith(t + '/')) && /\.tsx?$/.test(file))) continue;
      const text = readFileSync(full, 'utf8');
      if (owners.some(row => !row.retain || row.retain(file, text))) snapshot.set(file, text);
      if (rules.length) for (const finding of frontendFindings(file, text, rules)) {
        results.get(finding.ruleId).push(finding);
      }
      if (parse && syntaxCandidate(file, text)) pending.set(file, text);
    }
  }
  const checks = prepareProjects(snapshot, id => results.has(id));
  for (const [file, text] of snapshot) if (checks.candidate(file)) pending.set(file, text);
  for (const [file, text] of pending) {
    const parsed = parse(resolve(root, file), text);
    for (const error of parsed.errors) console.warn(file + ':' + error.line + ' ' + error.message);
    checks.consume(file, parsed);
    if (!syntaxCandidate(file, text)) continue;
    for (const finding of syntaxFindings(file, text, parsed)) {
      const id = finding.ruleId.startsWith('check:') ? finding.ruleId : catches;
      if (rows.some(row => row.id === id && row.targets.some(t => file.startsWith(t + '/')))) results.get(id).push(finding);
    }
  }
  for (const finding of checks.finish()) results.get(finding.ruleId).push(finding);
  const cache = new Map();
  for (const row of projects) {
    if (row.ready && !row.ready(snapshot)) throw new Error('Missing inputs for ' + row.id);
    if (row.run) results.set(row.id, projectRows(row, snapshot, cache, true));
  }
  return rows.map(({ id, baseline, targets, ratchet, counts, countFile, requiredPaths }) => {
    const findings = results.get(id);
    if (counts) return countResult(root, id, findings, counts, countFile, requiredPaths, start);
    const permanent = findings.filter(f => f.permanent);
    if (permanent.length) return {
      name: id, code: 1, ms: Date.now() - start, findings, keys: siteKeys(findings), violations: permanent,
      output: permanent.map(f => f.file + ' ' + f.message).join('\n'),
    };
    if (ratchet) return ratchetResult(root, id, findings, ratchet, update, start);
    const measurement = cache.get(id);
    const blocking = findings.filter(f => f.severity !== 'warning');
    const keys = siteKeys(blocking);
    const existing = baseline ? readBaseline(baseline) : new Set();
    const untouched = [...existing].filter(key => !targets.some(t => key.includes('"' + t + '/')));
    const { added, stale } = compareBaseline([...keys, ...untouched], existing);
    if (baseline && update && !added.length && stale.length) {
      writeFileSync(baseline, [...keys, ...untouched].sort().join('\n') + '\n');
    }
    const newSites = new Set(added);
    const violations = blocking.filter((_, i) => newSites.has(keys[i]));
    const output = [
      ...added.map(key => '+ ' + key),
      ...(!update ? stale.map(key => 'Remove stale baseline entry ' + key) : []),
    ];
    if (added.length) output.unshift(...new Set(violations.map(f => f.message)));
    return {
      name: id, measurement: measurement?.files, code: output.length ? 1 : 0, ms: Date.now() - start, findings, keys, violations,
      output: [...output, ...findings.filter(f => f.severity === 'warning').map(f => f.file + ' ' + f.message)].join('\n') || (typeof measurement === 'string' && measurement) || id + ' passed (' + keys.length + ' sites)',
    };
  });
}

export function reportGuard(result) {
  (result.code ? console.error : console.log)(result.output);
  process.exitCode = result.code;
}

function ratchetResult(root, id, findings, ratchet, update, start) {
  const result = evaluateRatchet({
    ...ratchet, update, baselinePath: resolve(root, ratchet.baseline),
    findings: findings.map(f => ({ key: f.key, detail: f.message })),
  }, new Map(Object.entries(ratchet.decisions)));
  const violations = findings.filter(f => result.added.includes(f.key));
  return { ...result, name: id, ms: Date.now() - start, findings, violations };
}

/** Adapt count baselines to the same key comparison, preserving strict decreases. */
function countResult(root, id, findings, counts, countFile, requiredPaths = [], start) {
  const recorded = counts(countFile ? JSON.parse(readFileSync(resolve(root, countFile), 'utf8')) : undefined);
  const expected = new Set(Object.entries(recorded).filter(([, n]) => n > 0).map(([key, n]) => key + ':' + n));
  const measured = new Map();
  for (const { key } of findings) measured.set(key, (measured.get(key) ?? 0) + 1);
  const keys = [...measured].map(([key, n]) => key + ':' + n);
  const { added, stale } = compareBaseline(keys, expected);
  const violations = findings.filter(f => measured.get(f.key) > (recorded[f.key] ?? 0));
  const issues = [
    ...requiredPaths.filter(p => !existsSync(resolve(root, p))).map(p => 'Stale exclusion ' + p),
    ...added.map(key => 'Measured ' + key),
    ...stale.map(key => 'Recorded ' + key),
    ...violations.map(f => f.file + ':' + f.line + ' ' + f.message),
  ];
  return { name: id, code: issues.length ? 1 : 0, ms: Date.now() - start, findings, keys, violations,
    output: issues.join('\n') || id + ' passed (' + findings.length + ' sites)' };
}
