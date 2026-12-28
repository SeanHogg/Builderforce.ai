import { splitOf, toDatasetJsonl, type DatasetRow } from '@builderforce/model-artifact';
import { isSecretKey, redactText } from '@builderforce/secret-redaction';

/** Data boundary for packages/agent-tools/src/run-delta/contract/result.ts v1.
 * Only selected counts and provenance survive. Neither snippets nor file names become training data.
 * A report's digest identifies the producer's run, it does not authenticate the file. */
export const evidenceBytes = 1024 * 1024;
export const evidenceLimit = 200;
const archiveKind = 'builderforce-evidence-v1';

interface Counts {
  maxBefore: number;
  maxAfter: number;
  totalBefore: number;
  totalAfter: number;
  loopWarnings: number | null;
}
export interface Evidence extends Counts {
  digest: string;
  revision: string;
}

type ObjectMap = Record<string, unknown>;
function object(value: unknown): ObjectMap {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error();
  return value as ObjectMap;
}

function objects(value: unknown): ObjectMap[] {
  if (!Array.isArray(value)) throw Error();
  return value.map(object);
}

function one(rows: ObjectMap[], field: string, id: string): ObjectMap {
  const matches = rows.filter(row => row[field] === id);
  if (matches.length !== 1) throw Error();
  return matches[0]!;
}

function count(n: unknown): number {
  if (typeof n !== 'number' || !Number.isSafeInteger(n) || n < 0) throw Error();
  return n;
}

function readRecord(row: ObjectMap): Evidence {
  const { digest, revision } = row;
  if (typeof digest !== 'string' || !/^[0-9a-f]{64}$/.test(digest) ||
      typeof revision !== 'string' || !/^[0-9a-f]{40}([0-9a-f]{24})?$/.test(revision)) throw Error();
  const record = {
    digest, revision,
    maxBefore: count(row.maxBefore), maxAfter: count(row.maxAfter),
    totalBefore: count(row.totalBefore), totalAfter: count(row.totalAfter),
    loopWarnings: row.loopWarnings === null ? null : count(row.loopWarnings),
  };
  if (record.maxBefore > record.totalBefore || record.maxAfter > record.totalAfter ||
      !(record.totalBefore || record.totalAfter) || Object.keys(record).length !== Object.keys(row).length) throw Error();
  return record;
}

function measured(dimension: ObjectMap, tool: string): boolean {
  if (typeof dimension.verdict !== 'string' || !['better', 'worse', 'same'].includes(dimension.verdict)) return false;
  const result = one(objects(dimension.measuredBy), 'tool', tool);
  return result.status === 'ok' && result.version === '1';
}

function complexity(metrics: ObjectMap[], id: 'complexity.max' | 'complexity.sum') {
  const row = one(metrics, 'metricId', id);
  if (row.unit !== 'cyclomatic' || row.step !== 1 || row.betterWhen !== 'lower') throw Error();
  return row;
}

const liveLineages = new Set(['introduced', 'persisting', 'changed', 'present']);
const loopCalls = new Set(['copy', 'rebuild', 'sort', 'drain', 'prepend']);

/** Count candidate-side copy/rebuild warnings only, never infer bytes or time from static rules. */
function loopWarnings(dimensions: ObjectMap[], files: string[]): number | null {
  if (!files.some(path => /\.[cm]?[jt]sx?$/.test(path))) return null;
  const rule = 'superlinear-in-loop';
  const perf = dimensions.find(d => d.id === 'performance');
  if (!perf || !objects(perf.measuredBy).some(m => m.tool === rule) || !measured(perf, rule)) return null;
  // A successful v1 rule run may have skipped every changed file (tests, generated code,
  // excluded directories). Only a live finding demonstrates any candidate-side coverage.
  let warnings: number | null = null;
  for (const finding of objects(perf.findings)) {
    if (finding.ruleId !== rule || finding.lineage === 'resolved') continue;
    if (finding.ruleVersion !== 1 || typeof finding.lineage !== 'string' ||
        !liveLineages.has(finding.lineage)) throw Error();
    const { call } = object(finding.params);
    if (typeof call !== 'string' || !loopCalls.has(call)) throw Error();
    warnings ??= 0;
    if (call === 'copy' || call === 'rebuild') warnings++;
  }
  return warnings;
}

function fromDelta(delta: ObjectMap): Evidence {
  const files = object(delta.impact).changedFiles;
  if (typeof delta.runId !== 'string' || !delta.runId.trim() || !Array.isArray(files) ||
      !files.length || files.some(path => typeof path !== 'string' || !path.trim()) ||
      typeof object(delta.after).merkleRoot !== 'string') throw Error();
  if (delta.version !== 1 || objects(delta.excluded).length || !Array.isArray(delta.blocking) || delta.blocking.length) throw Error();
  const dimensions = objects(delta.dimensions);
  if (new Set(dimensions.map(d => d.id)).size !== dimensions.length) throw Error();
  const quality = one(dimensions, 'id', 'quality');
  if (!measured(quality, 'complexity')) throw Error();
  const metrics = objects(quality.metrics);
  const max = complexity(metrics, 'complexity.max');
  const total = complexity(metrics, 'complexity.sum');
  const before = object(delta.before);
  return readRecord({
    digest: delta.digest, revision: before.baseCommit ?? before.merkleRoot,
    maxBefore: max.before, maxAfter: max.after, totalBefore: total.before, totalAfter: total.after,
    loopWarnings: loopWarnings(dimensions, files),
  });
}

const sensitive = /[\w.+-]+@[\w.-]+\.[a-z]{2,}|(?:^|\s)(?:[A-Z]:[\\/]|\/(?:home|Users)\/)|https?:\/\/[^\s]+[?@]/i;
const privateField = /^(?:email|private|isPrivate|confidential)$/i;

function rejectPrivate(key: string, value: unknown): unknown {
  if (key.length > 256 || sensitive.test(key) || key === '__proto__') throw Error();
  if (isSecretKey(key) || (privateField.test(key) && value !== false) || value === 'private') throw Error();
  if (typeof value === 'string' && (value.length > 8192 || sensitive.test(value) || redactText(value) !== value)) throw Error();
  return value;
}

/** Reopening a local archive always starts a fresh review. No imported approval is trusted. */
export function readEvidence(text: string, projectId: string | number): Evidence[] {
  if (!text || text.length > evidenceBytes) throw Error();
  const input = object(JSON.parse(text, rejectPrivate));
  if (input.kind !== archiveKind) return [fromDelta(input)];
  if (input.project !== String(projectId) || Object.keys(input).length !== 3) throw Error();
  const rows = objects(input.records);
  if (!rows.length || rows.length > evidenceLimit) throw Error();
  return rows.map(readRecord);
}

function evidenceKey(r: Evidence): string {
  return JSON.stringify([r.maxBefore, r.maxAfter, r.totalBefore, r.totalAfter, r.loopWarnings]);
}

export function mergeEvidence(current: Evidence[], incoming: Evidence[]): Evidence[] {
  const ids = new Map(current.map(r => [r.digest, r]));
  const prompts = new Set(current.map(evidenceKey));
  const result = [...current];
  for (const row of incoming) {
    const key = evidenceKey(row);
    const previous = ids.get(row.digest);
    if (previous && (previous.revision !== row.revision || evidenceKey(previous) !== key)) throw Error();
    if (prompts.has(key)) continue;
    if (result.length === evidenceLimit) throw Error();
    ids.set(row.digest, row);
    prompts.add(key);
    result.push(row);
  }
  return result;
}

export const evidenceNotices = ['invalid', 'duplicate', 'saveFailed'] as const;
export const responses = ['profile', 'branches', 'verify'] as const;
type ResponseKey = typeof responses[number];

export function recommendation(row: Evidence): ResponseKey {
  if (row.loopWarnings) return 'profile';
  if (row.maxAfter > row.maxBefore || row.totalAfter > row.totalBefore) return 'branches';
  return 'verify';
}

export interface ReviewedExample {
  evidence: Evidence;
  example: DatasetRow;
}

/** The build API hashes each row independently. Choose by size alone, before any
 * training, so the notebook receives a reproducible holdout even for a small sample. */
export function evidenceSplit(rows: readonly DatasetRow[]) {
  if (rows.length < 2 || rows.length > evidenceLimit) return null;
  const evalRatio = 0.2;
  const target = Math.max(1, Math.round(rows.length * evalRatio));
  const minimum = target >= 30 ? 30 : 1;
  let best: { seed: string; evalRatio: number; evalRows: number } | null = null;
  for (let attempt = 0; attempt < 64; attempt++) {
    const seed = 'evidence-v1-' + attempt;
    let evalRows = 0;
    for (const row of rows) {
      if (splitOf(row, seed, evalRatio) === 'eval') evalRows++;
    }
    if (evalRows < minimum || evalRows === rows.length) continue;
    if (!best || Math.abs(evalRows - target) < Math.abs(best.evalRows - target)) {
      best = { seed, evalRatio, evalRows };
      if (evalRows === target) break;
    }
  }
  return best;
}

export function exportEvidence(approved: ReviewedExample[], projectId: number | string, archive: boolean): string {
  if (!approved.length || approved.length > evidenceLimit) throw Error();
  if (archive) {
    return JSON.stringify({ kind: archiveKind, project: String(projectId), records: approved.map(item => item.evidence) });
  }
  return toDatasetJsonl(approved.map(item => item.example));
}
