/**
 * The ONE rule for a dataset row's `group` (the rows of one group are split together): what a row somebody sends may carry
 * (`importedRows`, behind both `/datasets/import` and `/datasets/build`), and how a group WE write is kept inside that rule,
 * so a dataset we built can always be imported again. A group that cannot be read is refused, never dropped.
 */
import { sha256Hex } from '@seanhogg/builderforce-memory/knowledge';

/** The longest group a row may carry. What we name groups by (a file path) has no bound of its own: see {@link writtenGroup}. */
export const DATASET_GROUP_MAX = 1_024;

export type DatasetGroupRead = { ok: true; group: string | undefined } | { ok: false; reason: string };

/** Absent, null and blank are no group; anything else that is not a string of at most {@link DATASET_GROUP_MAX} characters is refused. */
export function readDatasetGroup(value: unknown): DatasetGroupRead {
  if (value === undefined || value === null) return { ok: true, group: undefined };
  if (typeof value !== 'string') return { ok: false, reason: 'group must be a string' };
  if (value.length > DATASET_GROUP_MAX) return { ok: false, reason: `group must be at most ${DATASET_GROUP_MAX} characters` };
  return { ok: true, group: value.trim() ? value : undefined };
}

/** `name` as a group we write: itself, or its digest when it is over the limit (the same name always gives the same group). */
export function writtenGroup(name: string): string {
  return name.length <= DATASET_GROUP_MAX ? name : `sha256:${sha256Hex(name)}`;
}
