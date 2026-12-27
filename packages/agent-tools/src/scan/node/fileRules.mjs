import { readFileSync, writeFileSync } from 'node:fs';
import { resolve, relative } from 'node:path';
import { collectSourceFiles } from './collectSourceFiles.mjs';
import { SKIP_DIRS } from './skipDirs.mjs';
import { frontendFindings, frontendRules } from '../frontendRules.mjs';
import { compareBaseline, findingKey } from '../registry.mjs';
import { readBaseline } from './ratchet.mjs';

import { syntaxCandidate, syntaxFindings } from '../syntaxRules.mjs';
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
export function runFileRules(root, rows, update = false) {
  const start = Date.now();
  const results = new Map(rows.map(row => [row.id, []]));
  const rules = frontendRules.filter(r => results.has(r.id));
  const parse = results.has(catches) || results.has(bodies) ? loadParser(root) : undefined;
  for (const target of new Set(rows.flatMap(row => row.targets))) {
    const src = resolve(root, target);
    for (const full of collectSourceFiles(src, { skipDirs: SKIP_DIRS, symlinks: 'skip', sorted: true })) {
      const file = relative(root, full).replaceAll('\\', '/');
      const text = readFileSync(full, 'utf8');
      if (rules.length) for (const finding of frontendFindings(file, text, rules)) {
        results.get(finding.ruleId).push(finding);
      }
      if (!parse || !syntaxCandidate(file, text)) continue;
      const parsed = parse(full, text);
      for (const error of parsed.errors) console.warn(file + ':' + error.line + ' ' + error.message);
      for (const finding of syntaxFindings(file, text, parsed)) {
        const id = finding.ruleId === bodies ? bodies : catches;
        if (rows.some(row => row.id === id && row.targets.includes(target))) results.get(id).push(finding);
      }
    }
  }
  return rows.map(({ id, baseline, targets }) => {
    const findings = results.get(id);
    const keys = siteKeys(findings);
    const existing = baseline ? readBaseline(baseline) : new Set();
    const untouched = [...existing].filter(key => !targets.some(t => key.includes('"' + t + '/')));
    const { added, stale } = compareBaseline([...keys, ...untouched], existing);
    if (baseline && update && !added.length && stale.length) {
      writeFileSync(baseline, [...keys, ...untouched].sort().join('\n') + '\n');
    }
    const newSites = new Set(added);
    const violations = findings.filter((_, i) => newSites.has(keys[i]));
    const output = [
      ...added.map(key => '+ ' + key),
      ...(!update ? stale.map(key => 'Remove stale baseline entry ' + key) : []),
    ];
    if (added.length) output.unshift(...new Set(findings.map(f => f.message)));
    return {
      name: id, code: output.length ? 1 : 0, ms: Date.now() - start, findings, keys, violations,
      output: output.join('\n') || id + ' passed (' + keys.length + ' sites)',
    };
  });
}

export function reportGuard(result) {
  (result.code ? console.error : console.log)(result.output);
  process.exitCode = result.code;
}
