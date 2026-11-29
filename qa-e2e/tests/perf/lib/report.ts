/**
 * Writing, merging and printing results. Each spec writes its AREA to a per-run parts
 * folder; the global teardown merges the parts into `perf-results/<timestamp>.json` and
 * prints the table. A spec that did not run leaves no area, and a crashed worker loses
 * nothing already written.
 */
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { AreaResult, Metric } from './result';

export interface PerfReport {
  runId: string;
  generatedAt: string;
  areas: AreaResult[];
}

export const RESULTS_DIR = fileURLToPath(new URL('../../../perf-results', import.meta.url));

/** One id per `playwright test` invocation, set by the config (inherited by every worker). */
export const currentRunId = (): string => {
  const id = process.env.BF_PERF_RUN;
  if (!id) throw new Error('BF_PERF_RUN is unset: run through playwright.perf.config.ts');
  return id;
};

const partsDir = (runId: string): string => join(RESULTS_DIR, '.parts', runId);

export function writeAreaPart(area: AreaResult, runId = currentRunId()): void {
  const dir = partsDir(runId);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, `${area.area}.json`), JSON.stringify(area, null, 2));
}

export function readParts(runId: string): AreaResult[] {
  try {
    return readdirSync(partsDir(runId))
      .filter((name) => name.endsWith('.json'))
      .sort()
      .map((name) => JSON.parse(readFileSync(join(partsDir(runId), name), 'utf8')) as AreaResult);
  } catch {
    return [];
  }
}

export function writeReport(report: PerfReport): string {
  mkdirSync(RESULTS_DIR, { recursive: true });
  const file = join(RESULTS_DIR, `${report.runId}.json`);
  writeFileSync(file, JSON.stringify(report, null, 2));
  rmSync(partsDir(report.runId), { recursive: true, force: true });
  return file;
}

const comparatorSymbol = (comparator: 'lt' | 'gte'): string => (comparator === 'lt' ? '<' : '>=');

function cell(metric: Metric): { value: string; target: string } {
  if (metric.status === 'skipped') return { value: `skipped: ${metric.reason}`, target: '' };
  const target = metric.target
    ? `${metric.target.verdict.toUpperCase()} (${comparatorSymbol(metric.target.comparator)} ${metric.target.threshold})`
    : '';
  return { value: `${metric.median} ${metric.unit}  [n=${metric.runs.length}]`, target };
}

/** The report as a fixed-width table: one row per metric. */
export function formatTable(report: PerfReport): string {
  const rows: string[][] = [['area', 'subject', 'metric', 'median', 'target']];
  for (const area of report.areas) {
    for (const subject of area.subjects) {
      for (const [name, metric] of Object.entries(subject.metrics)) {
        const { value, target } = cell(metric);
        rows.push([area.area, subject.subject, name, value, target]);
      }
    }
  }
  const header = rows[0]!;
  const widths = header.map((_, column) => Math.max(...rows.map((row) => row[column]!.length)));
  const line = (row: string[]): string => row.map((text, column) => text.padEnd(widths[column]!)).join('  ').trimEnd();
  return [line(header), widths.map((width) => '-'.repeat(width)).join('  '), ...rows.slice(1).map(line)].join('\n');
}

/** Every measured metric whose target verdict is `fail`, as "area/subject/metric". */
export function failedTargets(report: PerfReport): string[] {
  return report.areas.flatMap((area) =>
    area.subjects.flatMap((subject) =>
      Object.entries(subject.metrics)
        .filter(([, metric]) => metric.status === 'measured' && metric.target?.verdict === 'fail')
        .map(([name]) => `${area.area}/${subject.subject}/${name}`)));
}
