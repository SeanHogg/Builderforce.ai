/**
 * `canvas-import` — promote rows a person assembled on the canvas into a fine-tune corpus,
 * governance and all (moved from `POST /api/ide/datasets/import`).
 *
 * The rows, the classification, the policy and the canvas object they came from arrive in
 * ONE call, because splitting them is how a corpus ends up created and classified in two
 * steps with a train dispatched in between. Both governance documents go through the
 * contract's normalizers, so a malformed tag is DROPPED rather than trusted: an unreadable
 * `pii` silently read as `none` would turn a refusal into a permission.
 */
import { normalizeClassifications, normalizeUsePolicy } from '@builderforce/creation-canvas-contract';
import type { DatasetRow } from '@builderforce/model-artifact';
import { readDatasetGroup } from '../datasetGroup';
import { optionText, type DatasetSourceEntry } from './datasetSource';

/** Ceiling on one promoted corpus. Well above any board a person assembles by hand and
 *  well below a payload that would time the Worker out mid-write; `generate` caps itself
 *  at 200 for the same reason. */
export const MAX_IMPORTED_EXAMPLES = 5_000;

export const NO_USABLE_EXAMPLES = 'No usable examples: each row needs an instruction and an output';

/** A row whose `group` breaks the rule (`datasetGroup.ts`): the import is refused, naming the row. */
export class MalformedGroupError extends Error {}

/**
 * The rows an import keeps: `instruction` and `output` strings; `input` defaults to ''. A row's `group` (a Teach
 * recording's id) is kept, so the rows that share one are split together; a malformed one throws {@link MalformedGroupError}.
 * Only the rows kept are checked: a row that is not used cannot refuse the import, on either route.
 */
export function importedRows(examples: unknown): DatasetRow[] {
  if (!Array.isArray(examples)) return [];
  return examples
    .map((row: unknown, index) => ({ row, index }))
    .filter((kept): kept is { row: { instruction: string; input?: unknown; output: string; group?: unknown }; index: number } => {
      const row = kept.row as { instruction?: unknown; output?: unknown } | null;
      return !!row && typeof row === 'object' && typeof row.instruction === 'string' && typeof row.output === 'string';
    })
    .slice(0, MAX_IMPORTED_EXAMPLES)
    .map(({ row, index }) => {
      const read = readDatasetGroup(row.group);
      if (!read.ok) throw new MalformedGroupError(`examples.${index}: ${read.reason}`);
      return {
        instruction: row.instruction,
        input: typeof row.input === 'string' ? row.input : '',
        output: row.output,
        ...(read.group !== undefined ? { group: read.group } : {}),
      };
    });
}

/** {@link importedRows}, or why they are refused. */
function rowsOrRefusal(examples: unknown): DatasetRow[] | string {
  try {
    return importedRows(examples);
  } catch (error) {
    if (error instanceof MalformedGroupError) return error.message; // the caller's mistake: answered as its 400
    throw error;
  }
}

export const canvasImportSource: DatasetSourceEntry = {
  id: 'canvas-import',
  reservesRow: false,
  async collect(input) {
    const rows = rowsOrRefusal(input.options.examples);
    if (typeof rows === 'string') return { ok: false, code: 'invalid_group', error: rows };
    if (rows.length === 0) return { ok: false, code: 'empty', error: NO_USABLE_EXAMPLES };
    const name = input.name?.trim() || 'Canvas import';
    return {
      ok: true,
      sourceItems: Array.isArray(input.options.examples) ? input.options.examples.length : 0,
      rows,
      meta: {
        name,
        // A promoted corpus has no capability prompt — it was not generated FROM one. The
        // column is NOT NULL, so it records what the corpus IS instead of inventing a prompt
        // nobody wrote.
        capabilityPrompt: optionText(input.options, 'capabilityPrompt') || `Imported from the canvas: ${name}`,
        classifications: normalizeClassifications(input.options.classifications),
        usePolicy: normalizeUsePolicy(input.options.usePolicy),
        sourceSessionId: optionText(input.options, 'sourceSessionId'),
        sourceObjectId: optionText(input.options, 'sourceObjectId'),
      },
    };
  },
};
