import { summarizeCpuProfile, normalizeProfileUrl, type CpuProfileNode } from '../run-delta/efficiency/cpuProfile.js';
import type { FunctionSelfTime as Site } from '../run-delta/efficiency/contract.js';
import { registerRules } from './registry.mjs';
import type { Finding } from './engine.js';

type Node = CpuProfileNode & { children?: number[] };

// Advice is a hypothesis about a measured site. Never infer elapsed speedup from sample shares.
const rules = registerRules([
  { id: 'long-line-regex', scope: 'product', test: (s: Site) => s.function.endsWith(' [line-length regex]'),
    message: 'Compare against a single pass over newline offsets. Check the exact boundary and final unterminated line.' },
  { id: 'regex-caller', scope: 'product', test: (s: Site) => s.function.endsWith(' [regex]'),
    message: 'Inspect repeated searches and overlapping quantifiers in this caller. Benchmark long non-matching inputs.' },
  { id: 'rename-tokenization', scope: 'product', test: (s: Site) => s.module.endsWith('/engine/renames.ts') && s.function === 'tokenSet',
    message: 'Check whether both added and deleted files exist before building token sets for rename matching.' },
  { id: 'shingle-work', scope: 'product', test: (s: Site) => s.module.endsWith('/duplicates/minhash.ts'),
    message: 'Check whether signature and distinct-count passes construct the same shingles. Share that work and verify exact group membership.' },
  { id: 'ast-materialization', scope: 'product', test: (s: Site) => s.module.includes('oxc-parser/') && /parse|wrap/i.test(s.function),
    message: 'Measure AST creation per file and share each program across visitors before releasing it.' },
  { id: 'gc-pressure', scope: 'product', test: (s: Site) => s.function === '(garbage collector)',
    message: 'Capture an allocation profile to locate short-lived objects and retained buffers.' },
  { id: 'cpu-concentration', scope: 'product', test: (s: Site) => s.share >= 0.05,
    message: 'Check invocation counts and work per invocation. Compare the same workload after changing one factor.' },
]);

function invalid(): never { throw new TypeError('Invalid V8 CPU profile'); }

// V8 puts regex execution in an anonymous native frame. Charge each sample
// exactly once to its direct caller, retaining the operation but never its literal.
function summarize(raw: unknown) {
  const { nodes, samples } = raw as { nodes: Node[]; samples: number[] };
  if (!Array.isArray(nodes) || !Array.isArray(samples) || !samples.length) invalid();
  const byId = new Map<number, Node>();
  const parents = new Map<number, number>();
  for (const node of nodes) {
    const f = node?.callFrame;
    if (!Number.isSafeInteger(node?.id) || byId.has(node.id) || typeof f?.url !== 'string'
      || typeof f.functionName !== 'string' || f.url.length > 8192 || f.functionName.length > 65536 || !Number.isSafeInteger(f.lineNumber)
      || (node.children !== undefined && !Array.isArray(node.children))) invalid();
    byId.set(node.id, node);
    for (const child of node.children ?? []) {
      if (!Number.isSafeInteger(child) || parents.has(child) || child === node.id) invalid();
      parents.set(child, node.id);
    }
  }
  for (const id of parents.keys()) if (!byId.has(id)) invalid();
  for (const id of samples) if (!byId.has(id)) invalid();
  const frames = nodes.map(({ id, callFrame }) => {
    const regex = !callFrame.url && callFrame.functionName.startsWith('RegExp:');
    const parent = parents.get(id);
    const frame = regex && parent !== undefined ? byId.get(parent)!.callFrame : callFrame;
    const url = /^(?:data|blob|javascript):/i.test(frame.url) ? '(inline)' : normalizeProfileUrl(frame.url.split(/[?#]/, 1)[0]!);
    const module = /^(packages|node_modules)\//.test(url) || url.startsWith('node:')
      ? url : url.split('/').slice(-2).join('/');
    const fn = frame.functionName.startsWith('RegExp:') ? '(unattributed)' : frame.functionName || '(anon)';
    const suffix = !regex ? '' : /^RegExp: \[\^\\n\]\{\d+\}$/.test(callFrame.functionName)
      ? ' [line-length regex]' : ' [regex]';
    return { id, callFrame: {
      url: module.replace(/[\x00-\x1f]/g, '').slice(0, 300),
      functionName: fn.replace(/[\x00-\x1f]/g, '').slice(0, 120) + suffix,
      lineNumber: frame.lineNumber,
    } };
  });
  const result = summarizeCpuProfile({ nodes: frames, samples });
  if (!result.totalSamples) invalid();
  return result;
}

const pct = (share: number) => Math.round(share * 10000) / 100;

// Match named functions across line moves. Multiple locations for one name
// contribute to its combined share, so do not claim a single line for a change.
function shares(rows: readonly Site[]) {
  const map = new Map<string, { module: string; function: string; share: number }>();
  for (const site of rows) {
    const key = JSON.stringify([site.module, site.function]);
    const previous = map.get(key)?.share ?? 0;
    map.set(key, { module: site.module, function: site.function, share: previous + site.share });
  }
  return map;
}

export function profileReport(profile: unknown, before?: unknown, limit = 10) {
  const current = summarize(profile);
  const hotspots = current.selfByFunction.slice(0, limit);
  const findings: Finding[] = [];
  for (const site of hotspots) {
    const rule = rules.find(row => row.test(site));
    if (rule) findings.push({
      analyzer: 'cpu-profile', ruleId: rule.id, severity: 'info', file: site.module, line: site.line,
      message: site.function + ' accounted for ' + pct(site.share) + '% of active samples. ' + rule.message, snippet: '',
    });
  }
  const report = { ok: true, totalSamples: current.totalSamples, hotspots, findings };
  if (before === undefined) return report;
  const baseline = summarize(before);
  const a = shares(baseline.selfByFunction), b = shares(current.selfByFunction);
  const changes = [...new Set([...a.keys(), ...b.keys()])].map(key => {
    const site = (b.get(key) ?? a.get(key))!;
    const prior = a.get(key)?.share ?? 0, next = b.get(key)?.share ?? 0;
    return { module: site.module, function: site.function, beforePct: pct(prior), afterPct: pct(next), deltaPoints: pct(next - prior) };
  }).filter(row => row.deltaPoints !== 0).sort((x, y) => Math.abs(y.deltaPoints) - Math.abs(x.deltaPoints) || y.deltaPoints - x.deltaPoints);
  return { ...report, beforeSamples: baseline.totalSamples, changes: changes.slice(0, limit) };
}
