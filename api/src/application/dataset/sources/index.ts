/**
 * The dataset source registry — DATA keyed by source id (docs/specs/own-model.md §4). Adding a
 * source is one entry here and one adapter file; `buildDataset` never branches on the id.
 */
import { canvasImportSource } from './canvasImportSource';
import type { DatasetSourceEntry } from './datasetSource';
import { generateSource } from './generateSource';
import { knowledgePackSource } from './knowledgePackSource';
import { runTracesSource } from './runTracesSource';

export const DATASET_SOURCES: readonly DatasetSourceEntry[] = [knowledgePackSource, runTracesSource, canvasImportSource, generateSource];

export const DATASET_SOURCE_IDS: readonly string[] = DATASET_SOURCES.map((s) => s.id);

export function datasetSource(id: string, registry: readonly DatasetSourceEntry[] = DATASET_SOURCES): DatasetSourceEntry | null {
  return registry.find((s) => s.id === id) ?? null;
}
