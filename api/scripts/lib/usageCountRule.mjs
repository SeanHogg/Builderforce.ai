import { sourceRule } from '../../../packages/agent-tools/src/scan/sourceRule.mjs';
import { source } from './drizzleTables.mjs';

const LEDGER = 'application/llm/usageLedger.ts';

const COUNT_STAR = /count\s*\(\s*\*\s*\)/i;
const ALLOW = /usage-count-ok/;

function rawStatements(text) {
  const out = [];
  const re = /sql`([^`]*)`/gs;
  let m;
  while ((m = re.exec(text)) !== null) {
    out.push({ body: m[1], start: m.index });
  }
  return out;
}

/**
 * Every Drizzle `.select({ … }).from(llmUsageLog)` projection. Found from the `.from`
 * backwards, because the projection is what carries the count and the table is what
 * says the count is over this relation.
 */
function drizzleProjections(text) {
  const out = [];
  const re = /\.from\(\s*llmUsageLog\s*\)/g;
  let m;
  while ((m = re.exec(text)) !== null) {
    const openSelect = text.lastIndexOf('.select(', m.index);
    if (openSelect === -1) continue;
    out.push({ body: text.slice(openSelect, m.index), start: openSelect });
  }
  return out;
}

const lineOf = (text, index) => text.slice(0, index).split('\n').length;

export const usageCountRule = sourceRule('check:usage-counts', ['api/src'], source, (file, text, report) => {
  if (file.endsWith(LEDGER) || (!text.includes('llm_usage_log') && !text.includes('llmUsageLog'))) return;
  const candidates = [
    ...rawStatements(text).filter((s) => /\bllm_usage_log\b/.test(s.body)),
    ...drizzleProjections(text),
  ];

  for (const candidate of candidates) {
    // Strip `COUNT(DISTINCT x)` first — a distinct-value count is a different question
    // and the fold preserves it (the dimensions it counts are all kept).
    const scrubbed = candidate.body.replace(/count\s*\(\s*distinct[^)]*\)/gi, '');
    const hit = scrubbed.search(COUNT_STAR);
    if (hit === -1) continue;
    // Locate the offending text in the ORIGINAL body so the reported line is the real one.
    const realHit = candidate.body.search(COUNT_STAR);
    const absolute = candidate.start + (realHit === -1 ? 0 : realHit);
    // The marker may sit anywhere in the SAME query — a deliberate row count deserves a
    // sentence or two of justification, and pinning the note to the line above would make
    // the guard reject the explanation for being too long.
    if (ALLOW.test(candidate.body)) continue;
    report(lineOf(text, absolute), 'Use usageRequestCount() or usageRequestCountSql() to count calls in folded ledger rows.');
  }
});
