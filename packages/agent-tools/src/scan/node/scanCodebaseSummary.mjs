/** scan-codebase's summary.md and the `--all` merge of the per-directory parts. Pure: data in, text / merged data out. */

const count = (items, keyOf) => {
  const m = new Map();
  for (const f of items) m.set(keyOf(f), (m.get(keyOf(f)) ?? 0) + 1);
  return [...m.entries()].sort((a, b) => b[1] - a[1]);
};
const table = (rows, head) => [`| ${head.join(' | ')} |`, `| ${head.map(() => '---').join(' | ')} |`, ...rows.map((r) => `| ${r.join(' | ')} |`)].join('\n');

export function renderSummary({ root, maxBytes, findings, analyzerStatus, skipped, stats, filesScanned, seconds, note }) {
  const byFile = count(findings, (f) => f.file).slice(0, 20);
  return [
    '# Codebase scan summary', '',
    `- root: \`${root}\``, `- files scanned: ${filesScanned} (skipped: ${stats.oversize} over ${maxBytes} bytes, ${stats.binaryOrOther} non-text/lock/min, ${stats.generated} generated/bundled (a line over 3000 chars, or a minified-bundle directory), ${stats.unreadable} unreadable)`,
    `- findings: ${findings.length}`, `- run time: ${seconds}s`, ...(note ? [`- ${note}`] : []), '',
    '## Analyzer status', '', table(analyzerStatus.map((a) => [a.analyzer, a.status, a.detail.replace(/\|/g, '/')]), ['analyzer', 'status', 'detail']), '',
    '## Findings per analyzer / rule / severity', '', table(count(findings, (f) => `${f.analyzer}\u0000${f.ruleId}\u0000${f.severity}`).map(([k, n]) => [...k.split('\u0000'), n]), ['analyzer', 'rule', 'severity', 'count']), '',
    '## Top 20 files by findings', '', table(byFile.map(([file, n]) => [`\`${file}\``, n]), ['file', 'findings']), '',
    '## Snapshot rules', '', table(analyzerStatus.flatMap(a => (a.rules ?? []).map(rule => [a.analyzer, rule, a.status])), ['analyzer', 'rule', 'status']), '',
    '## Skipped rules', '', table(skipped.map((s) => [s.analyzer, s.rule, s.reason.replace(/\|/g, '/')]), ['analyzer', 'rule', 'reason']), '',
  ].join('\n');
}

/** The parts (each `--top` child's output) merged into the repo-level result. */
export function mergeParts(parts) {
  const findings = parts.flatMap((p) => p.findings);
  const stats = { oversize: 0, binaryOrOther: 0, unreadable: 0, generated: 0 };
  const byAnalyzer = new Map();
  const seenSkips = new Set();
  const skipped = [];
  let filesScanned = 0;
  for (const p of parts) {
    filesScanned += p.meta.filesScanned;
    for (const k of Object.keys(stats)) stats[k] += p.meta.stats[k] ?? 0;
    for (const a of p.meta.analyzerStatus) {
      const prev = byAnalyzer.get(a.analyzer) ?? { analyzer: a.analyzer, status: 'ok', detail: [] };
      if (a.status !== 'ok') prev.status = a.status;
      if (a.rules) prev.rules = a.rules;
      prev.detail.push(`${p.top}: ${a.detail}`);
      byAnalyzer.set(a.analyzer, prev);
    }
    for (const s of p.meta.skipped) {
      const key = `${s.analyzer}\u0000${s.rule}\u0000${s.reason}`;
      if (!seenSkips.has(key)) { seenSkips.add(key); skipped.push(s); }
    }
  }
  findings.sort((a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : a.line - b.line));
  const analyzerStatus = [...byAnalyzer.values()].map((a) => ({ ...a, detail: a.detail.join('; ') }));
  return { findings, stats, analyzerStatus, skipped, filesScanned };
}
