/**
 * The contract every dataset source adapter implements (docs/specs/own-model.md §4,
 * Knowledge → dataset). A source turns ONE kind of input — the project knowledge, scored run
 * traces, rows promoted from the canvas, or a generated set — into `DatasetRow`s (and, when it
 * has its own raw text, `CorpusRow`s for CPT). `buildDataset` does everything after that:
 * the split, the JSONL, the digest, the row, the trace and the span.
 *
 * The ports a source reads are bound per request in `datasetServices.ts`; a source never
 * imports a table, a bucket or the gateway.
 */
import type { CorpusRow, DatasetRow, TrainMethod } from '@builderforce/model-artifact';
import type { StoredFact } from '@seanhogg/builderforce-memory/knowledge';
import type { ColumnClassification, DatasetUsePolicy } from '@builderforce/creation-canvas-contract';
import type { DatasetFilter, SftRecord } from '../trainingDataset';

/** The project knowledge a `knowledge-pack` build reads (the cached knowledge list reads). */
export interface KnowledgeFactsPort {
  scopes(tenantId: number, projectId: number): Promise<Array<{ rootId: string; title: string }>>;
  /** The facts of every root named, read together; an unknown root is absent. */
  facts(tenantId: number, projectId: number, rootIds: readonly string[]): Promise<ReadonlyMap<string, StoredFact[]>>;
}

/** The scored run-trace export (`trainingDataset.buildSftDataset`). */
export interface RunTracesPort {
  sft(tenantId: number, filter: DatasetFilter): Promise<SftRecord[]>;
}

export interface GeneratedExample {
  instruction: string;
  input: string;
  output: string;
}

/** Synthesises instruction rows from a capability prompt (the gateway; `generateSource.ts`). */
export interface ExampleGeneratorPort {
  generate(tenantId: number, capabilityPrompt: string, count: number): Promise<{ ok: true; examples: GeneratedExample[] } | { ok: false; error: string }>;
}

export interface DatasetSourcePorts {
  knowledge: KnowledgeFactsPort;
  runTraces: RunTracesPort;
  generator: ExampleGeneratorPort;
}

export interface DatasetSourceInput {
  tenantId: number;
  projectId: number;
  /** The name the caller gave; a source may supply a default. */
  name: string | null;
  method: TrainMethod;
  /** Source-specific; each source reads and checks its own keys. */
  options: Record<string, unknown>;
  onStatus?: (message: string) => void;
}

/** The `ide_datasets` fields a source decides. */
export interface DatasetSourceMeta {
  name: string;
  capabilityPrompt: string;
  description?: string | null;
  classifications?: ColumnClassification[] | null;
  usePolicy?: DatasetUsePolicy | null;
  sourceSessionId?: string | null;
  sourceObjectId?: string | null;
}

export type DatasetSourceCollection =
  | {
      ok: true;
      /** How many input items the source read (facts, traces, rows, generated examples). */
      sourceItems: number;
      rows: DatasetRow[];
      /** Raw text for a corpus method, when the source has its own; else it is derived from `rows`. */
      corpus?: CorpusRow[];
      meta: DatasetSourceMeta;
    }
  | { ok: false; code: 'invalid_options' | 'invalid_group' | 'empty' | 'source_failed'; error: string };

export interface DatasetSourceEntry {
  id: string;
  /**
   * The row is inserted as `generating` BEFORE the source runs (and marked `error` if it
   * fails), so a long-running source has an id the client can watch. A fast source writes its
   * row only once the rows exist, so a refusal leaves nothing behind.
   */
  reservesRow: boolean;
  /** The meta used for a reserved row before the source has run. */
  reserveMeta?(input: DatasetSourceInput): DatasetSourceMeta;
  collect(input: DatasetSourceInput, ports: DatasetSourcePorts): Promise<DatasetSourceCollection>;
}

/** A trimmed string option, or null. */
export function optionText(options: Record<string, unknown>, key: string): string | null {
  const value = options[key];
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}
