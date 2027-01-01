/**
 * Dataset rows, their JSONL codec, and the deterministic train/eval split.
 *
 * `DatasetRow` replaces `SftRecord {prompt, completion}`; `CorpusRow` is the raw-text shape
 * continued pre-training reads. The split is a pure function of the row (or its group) and a
 * seed, so every host computes the same held-out set without storing it, and rows that share
 * a group (one source document, one conversation) never land on both sides.
 */
import { fnv1a32 } from '@builderforce/code/hash';

export interface DatasetRow {
  instruction: string;
  input?: string;
  output: string;
  /** Rows sharing a group are split together. */
  group?: string;
}

export interface CorpusRow {
  text: string;
  group?: string;
}

export type Split = 'train' | 'eval';

export interface JsonlParse<Row> {
  rows: Row[];
  /** 1-based line numbers of lines that were not a valid row, with why. */
  errors: Array<{ line: number; reason: string }>;
}

const isOptionalString = (value: unknown): boolean => value === undefined || typeof value === 'string';

function toDatasetRow(value: unknown): DatasetRow | string {
  if (typeof value !== 'object' || value === null) return 'not an object';
  const record = value as Record<string, unknown>;
  if (typeof record.instruction !== 'string') return 'instruction is not a string';
  if (typeof record.output !== 'string') return 'output is not a string';
  if (!isOptionalString(record.input)) return 'input is not a string';
  if (!isOptionalString(record.group)) return 'group is not a string';
  return {
    instruction: record.instruction,
    ...(typeof record.input === 'string' ? { input: record.input } : {}),
    output: record.output,
    ...(typeof record.group === 'string' ? { group: record.group } : {}),
  };
}

function toCorpusRow(value: unknown): CorpusRow | string {
  if (typeof value !== 'object' || value === null) return 'not an object';
  const record = value as Record<string, unknown>;
  if (typeof record.text !== 'string') return 'text is not a string';
  if (!isOptionalString(record.group)) return 'group is not a string';
  return { text: record.text, ...(typeof record.group === 'string' ? { group: record.group } : {}) };
}

/** One JSONL reader for both row shapes; blank lines are skipped, bad lines are reported, never dropped silently. */
function parseJsonl<Row>(text: string, coerce: (value: unknown) => Row | string): JsonlParse<Row> {
  const rows: Row[] = [];
  const errors: JsonlParse<Row>['errors'] = [];
  text.split(/\r?\n/).forEach((raw, index) => {
    const line = raw.trim();
    if (!line) return;
    let value: unknown;
    try {
      value = JSON.parse(line);
    } catch {
      errors.push({ line: index + 1, reason: 'not valid JSON' });
      return;
    }
    const row = coerce(value);
    if (typeof row === 'string') errors.push({ line: index + 1, reason: row });
    else rows.push(row);
  });
  return { rows, errors };
}

export function parseDatasetJsonl(text: string): JsonlParse<DatasetRow> {
  return parseJsonl(text, toDatasetRow);
}

export function parseCorpusJsonl(text: string): JsonlParse<CorpusRow> {
  return parseJsonl(text, toCorpusRow);
}

/**
 * One JSONL writer for both row shapes: one row per line, keys in a fixed order (the coercer's),
 * so the same rows always serialise to the same bytes (digests). An invalid row throws.
 */
function writeJsonl<Row>(rows: readonly Row[], coerce: (value: unknown) => Row | string, kind: string): string {
  return rows
    .map((row) => {
      const normalised = coerce(row);
      if (typeof normalised === 'string') throw new Error(`model-artifact: invalid ${kind} row (${normalised})`);
      return JSON.stringify(normalised) + '\n';
    })
    .join('');
}

export function toDatasetJsonl(rows: readonly DatasetRow[]): string {
  return writeJsonl(rows, toDatasetRow, 'dataset');
}

export function toCorpusJsonl(rows: readonly CorpusRow[]): string {
  return writeJsonl(rows, toCorpusRow, 'corpus');
}

/** The repo's one FNV-1a 32 (`@builderforce/code/hash`), re-exported for the split's callers. */
export { fnv1a32 };

/**
 * An instruction row's content identity: two rows with the same instruction, input and output are
 * the same row, however they are grouped. The split itself groups first; the overlap check an eval
 * runs against the training split reads THIS — content must not straddle the split even when a
 * duplicate was grouped apart.
 */
export function datasetRowContentKey(row: DatasetRow): string {
  return JSON.stringify([row.instruction, row.input ?? '', row.output]);
}

/** What a row is split by: its group, else its own content. */
function splitKey(row: DatasetRow | CorpusRow): string {
  if (row.group !== undefined) return `g:${row.group}`;
  if ('text' in row) return `t:${JSON.stringify([row.text])}`;
  return `r:${datasetRowContentKey(row)}`;
}

/**
 * `'eval'` for roughly `evalRatio` of rows, `'train'` for the rest — deterministic in
 * (`row` or its group, `seed`). Changing the seed reshuffles; nothing else does.
 */
export function splitOf(row: DatasetRow | CorpusRow, seed: string | number, evalRatio: number): Split {
  if (!(evalRatio > 0)) return 'train';
  if (evalRatio >= 1) return 'eval';
  const bucket = fnv1a32(JSON.stringify([String(seed), splitKey(row)])) / 0x1_0000_0000;
  return bucket < evalRatio ? 'eval' : 'train';
}
