/** Shared summary for both whole-repository scan modes. */

const count = (items, keyOf) => {
  const m = new Map();
  for (const f of items) m.set(keyOf(f), (m.get(keyOf(f)) ?? 0) + 1);
  return [...m.entries()].sort((a, b) => b[1] - a[1]);
};
const table = (rows, head) => [`| ${head.join(' | ')} |`, `| ${head.map(() => '---').join(' | ')} |`, ...rows.map((r) => `| ${r.join(' | ')} |`)].join('\n');

function healthSections({ measured, unmeasured, truncated, topComplexity, topMemory }) {
  return [
    '## Most complex files', '', table(topComplexity.map(r => [`\`${r.file}\``, r.maxComplexity, r.totalComplexity, r.functions, r.line ?? '']),
      ['file', 'worst function', 'file total', 'functions', 'line']), '',
    '## Memory risk (structural estimates)', '',
    `Counts of risky sites found in the syntax, not measured heap. ${measured} files measured, ${unmeasured.length} unmeasured, ${truncated} truncated (counts are lower bounds). See code-health.json.`, '',
    table(topMemory.map(({ file, score, memory: m, truncated: cut }) => [`\`${file}\``, `${score}${cut ? '+' : ''}`, m.growth, m.allocation, m.materialization, m.lifetime, m.queue]),
      ['file', 'sites', 'growth', 'allocation', 'materialization', 'lifetime', 'queue']), '',
  ];
}

export function renderSummary({ health, generatedCopies = [], root, maxBytes, findings, analyzerStatus, skipped, stats, filesScanned, seconds, note }) {
  const byFile = count(findings, (f) => f.file).slice(0, 20);
  return [
    '# Codebase scan summary', '',
    `- root: \`${root}\``, `- files scanned: ${filesScanned} (skipped: ${stats.oversize} over ${maxBytes} bytes, ${stats.binaryOrOther} non-text/lock/min, ${stats.generated} generated/bundled (a line over 3000 chars, or a minified-bundle directory), ${stats.unreadable} unreadable, ${stats.ignoredFiles ?? 0} Git-ignored files and ${stats.ignoredDirs ?? 0} Git-ignored directories)`,
    `- findings: ${findings.length}`, `- run time: ${seconds}s`, ...(note ? [`- ${note}`] : []), '',
    '## Analyzer status', '', table(analyzerStatus.map((a) => [a.analyzer, a.status, a.detail.replace(/\|/g, '/')]), ['analyzer', 'status', 'detail']), '',
    '## Findings per analyzer / rule / severity', '', table(count(findings, (f) => `${f.analyzer}\u0000${f.ruleId}\u0000${f.severity}`).map(([k, n]) => [...k.split('\u0000'), n]), ['analyzer', 'rule', 'severity', 'count']), '',
    ...(generatedCopies.length ? ['## Generated copies', '', table(generatedCopies.map(c => [c.path, c.source, c.status]), ['excluded from duplicates', 'source', 'comparison']), ''] : []),
    '## Top 20 files by findings', '', table(byFile.map(([file, n]) => [`\`${file}\``, n]), ['file', 'findings']), '',
    ...(health ? healthSections(health) : []),
    '## Snapshot rules', '', table(analyzerStatus.flatMap(a => (a.rules ?? []).map(rule => [a.analyzer, rule, a.status])), ['analyzer', 'rule', 'status']), '',
    '## Skipped rules', '', table(skipped.map((s) => [s.analyzer, s.rule, s.reason.replace(/\|/g, '/')]), ['analyzer', 'rule', 'reason']), '',
  ].join('\n');
}
