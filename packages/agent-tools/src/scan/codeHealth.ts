/**
 * Whole-repository code health: cyclomatic complexity and memory risk per production file, over the existing analyzers
 * (`complexityReport`, `compareSource`). Workers measure compact rows. One pure reducer turns every row into findings and a report.
 * Memory and growth are structural estimates from syntax, never measured heap.
 */
import { complexityReport } from '../knowledge/codeComplexity.js';
import { isProductionCodePath } from '@builderforce/code/measure';
import { compareSource, supportsPerformancePath } from '../sourcePerformance.js';
import type { SourceTreeParse } from '../treePerformance.js';
import type { Finding } from './engine.js';
import { lineSnippet, maskSnippet } from './snippets.js';

/** A file is reported when its worst function scores ABOVE the limit. */
export const CODE_HEALTH_THRESHOLDS = { complexityWarn: 25, complexityError: 50 } as const;
const TOP = 25;

const MEMORY_RULES = ['growth', 'allocation', 'materialization', 'lifetime', 'queue'] as const;
type MemoryRule = (typeof MEMORY_RULES)[number];
type MemoryCounts = Record<MemoryRule, number>;

/** The memory rules reported one finding per site. The others are too common to list, so they are only counted. */
const SITE_RULE_IDS = new Map<MemoryRule, string>([['lifetime', 'memory-lifetime'], ['queue', 'memory-queue']]);
export const CODE_HEALTH_RULES = ['high-complexity', ...SITE_RULE_IDS.values()];

interface MemorySite { ruleId: string; line: number; advice: string }

interface PerformanceRow {
  /** Worst modeled growth of any scope, or null when no scope was modeled. */
  growth: string | null;
  memory: MemoryCounts;
  sites: MemorySite[];
  /** Why memory and growth are missing. Complexity is still measured. */
  unmeasured?: string;
  /** The analyzer hit its limits, so counts and sites are lower bounds. */
  truncated: boolean;
}

export interface CodeHealthRow extends PerformanceRow {
  file: string;
  maxComplexity: number;
  totalComplexity: number;
  functions: number;
  /** Where the worst function opens, or null when the file has none. */
  line: number | null;
}

export interface CodeHealthReport {
  note: string;
  thresholds: typeof CODE_HEALTH_THRESHOLDS;
  measured: number;
  unmeasured: { file: string; reason: string }[];
  truncated: number;
  totals: { files: number; functions: number; complexity: number; memory: MemoryCounts };
  topComplexity: Pick<CodeHealthRow, 'file' | 'maxComplexity' | 'totalComplexity' | 'functions' | 'line'>[];
  topMemory: { file: string; score: number; memory: MemoryCounts; truncated: boolean }[];
  topGrowth: { file: string; growth: string | null }[];
}

const noCounts = (): MemoryCounts => ({ growth: 0, allocation: 0, materialization: 0, lifetime: 0, queue: 0 });

/** Twice the exponent, plus one for a log factor. Zero for O(1), below zero when nothing was modeled. */
function growthRank(growth: string | null): number {
  const match = /^O\((1|n(?:\^(\d+))?)( log n)?\)$/.exec(growth ?? '');
  if (!match) return -1;
  return (match[1] === '1' ? 0 : 2 * Number(match[2] ?? 1)) + Number(!!match[3]);
}

/** Unweighted sum of the five memory counts. It orders files for review and has no unit. */
const memoryScore = ({ memory }: CodeHealthRow) => MEMORY_RULES.reduce((sum, rule) => sum + memory[rule], 0);

async function measurePerformance(path: string, text: string, parse?: SourceTreeParse): Promise<PerformanceRow> {
  const row: PerformanceRow = { growth: null, memory: noCounts(), sites: [], truncated: false };
  const unmeasured = (reason: string): PerformanceRow => ({ ...row, unmeasured: reason });
  if (!supportsPerformancePath(path)) return unmeasured('No performance analyzer for this language');
  let result: Awaited<ReturnType<typeof compareSource>>;
  try {
    result = await compareSource(text, undefined, path, 'auto', parse);
  } catch (error) {
    return unmeasured(error instanceof Error ? error.message : String(error));
  }
  if ('reason' in result && result.reason) return unmeasured(result.reason);
  row.truncated = result.truncated;
  for (const { modeledGrowth } of result.scopes) {
    if (growthRank(modeledGrowth) > growthRank(row.growth)) row.growth = modeledGrowth;
  }
  for (const { rule, line, advice } of result.findings) {
    const memoryRule = MEMORY_RULES.find(id => id === rule);
    if (!memoryRule) continue;
    row.memory[memoryRule]++;
    const ruleId = SITE_RULE_IDS.get(memoryRule);
    if (ruleId) row.sites.push({ ruleId, line, advice });
  }
  return row;
}

/** One production file's row, or null for a test or a file that is not code. */
export async function measureFileHealth(path: string, text: string, parse?: SourceTreeParse): Promise<CodeHealthRow | null> {
  if (!isProductionCodePath(path)) return null;
  const { max, total, functions, line } = complexityReport(path, text);
  return { file: path, maxComplexity: max, totalComplexity: total, functions, line, ...await measurePerformance(path, text, parse) };
}

export async function measureCodeHealth(texts: ReadonlyMap<string, string>, parse?: SourceTreeParse): Promise<CodeHealthRow[]> {
  const rows: CodeHealthRow[] = [];
  for (const [path, text] of texts) {
    const row = await measureFileHealth(path, text, parse);
    if (row) rows.push(row);
  }
  return rows;
}

function rowFindings(row: CodeHealthRow, texts: ReadonlyMap<string, string>): Finding[] {
  const finding = (ruleId: string, severity: string, line: number, message: string): Finding => ({
    analyzer: 'code-health', ruleId, severity, file: row.file, line, message,
    snippet: maskSnippet(lineSnippet(texts, row.file, line), false),
  });
  const { complexityWarn, complexityError } = CODE_HEALTH_THRESHOLDS;
  const findings = row.sites.map(site => finding(site.ruleId, 'warn', site.line, site.advice));
  if (row.maxComplexity > complexityWarn) {
    findings.unshift(finding('high-complexity', row.maxComplexity > complexityError ? 'error' : 'warn', row.line ?? 1,
      `Cyclomatic complexity ${row.maxComplexity} exceeds ${complexityWarn}`));
  }
  return findings;
}

/** Order-independent: rows are put in path order first, so any split over workers gives the same result. */
export function reduceCodeHealth(rows: readonly CodeHealthRow[], texts: ReadonlyMap<string, string>): { findings: Finding[]; report: CodeHealthReport } {
  const ordered = [...rows].sort((a, b) => a.file < b.file ? -1 : a.file > b.file ? 1 : 0);
  // The sort is stable, so equal scores stay in path order.
  const top = (score: (row: CodeHealthRow) => number) =>
    ordered.filter(row => score(row) > 0).sort((a, b) => score(b) - score(a)).slice(0, TOP);
  const totals = { files: ordered.length, functions: 0, complexity: 0, memory: noCounts() };
  const unmeasured: CodeHealthReport['unmeasured'] = [];
  let truncated = 0;
  for (const row of ordered) {
    totals.functions += row.functions;
    totals.complexity += row.totalComplexity;
    for (const rule of MEMORY_RULES) totals.memory[rule] += row.memory[rule];
    if (row.unmeasured) unmeasured.push({ file: row.file, reason: row.unmeasured });
    if (row.truncated) truncated++;
  }
  return {
    findings: ordered.flatMap(row => rowFindings(row, texts)),
    report: {
      note: 'Memory and growth are structural estimates from syntax, not measured heap or run time. Files listed under unmeasured '
        + 'have a complexity score only. Counts from truncated files are lower bounds. The memory score is the plain sum of the counts.',
      thresholds: CODE_HEALTH_THRESHOLDS,
      measured: ordered.length - unmeasured.length,
      unmeasured,
      truncated,
      totals,
      topComplexity: top(row => row.maxComplexity)
        .map(({ file, maxComplexity, totalComplexity, functions, line }) => ({ file, maxComplexity, totalComplexity, functions, line })),
      topMemory: top(memoryScore).map(row => ({ file: row.file, score: memoryScore(row), memory: row.memory, truncated: row.truncated })),
      topGrowth: top(row => growthRank(row.growth)).map(({ file, growth }) => ({ file, growth })),
    },
  };
}
