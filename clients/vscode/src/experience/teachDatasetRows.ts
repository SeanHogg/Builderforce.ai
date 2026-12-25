import type { DatasetRow } from "@builderforce/model-artifact";

/**
 * Teach recordings → `DatasetRow`s (OWN-G008, docs/specs/own-model.md §5): the Model Studio's
 * `teach-recordings` dataset source in the editor. What the person taught Synapse becomes rows
 * on the SAME pipeline every other source feeds (`POST /api/ide/datasets/build`, `canvas-import`),
 * instead of the old dead end that trained a user-supplied `.evermind` file nothing else read.
 *
 * The procedure text is the engine's own (`experienceDocuments`: each skill or uncompiled
 * demonstration written as a procedure) — this only frames it as a row:
 *   instruction = what was taught (the skill or recording name),
 *   input       = where it runs (the program),
 *   output      = the written procedure,
 *   group       = the recording's id (a skill's source episode), so one recording never lands on both sides of the
 *                 split, however many skills were compiled from it.
 */

/** One procedure the engine wrote (`ExperienceDocument`). */
export interface TeachDocument {
  id: string;
  text: string;
}

/** The skill or episode a document came from. */
export interface TeachItem {
  id: string;
  name: string;
  program: string;
  /** The episode a skill was compiled from; an episode has none. */
  sourceEpisode?: string;
}

export function teachDatasetRows(documents: readonly TeachDocument[], items: readonly TeachItem[]): DatasetRow[] {
  const byId = new Map(items.map((item) => [item.id, item]));
  const rows: DatasetRow[] = [];
  for (const doc of documents) {
    const text = doc.text.trim();
    const item = byId.get(doc.id);
    // A document with no source item or no text has nothing to frame: it is not a row.
    if (!text || !item) continue;
    const instruction = item.name.trim() || item.program.trim();
    if (!instruction) continue;
    rows.push({ instruction, input: item.program.trim(), output: text, group: item.sourceEpisode?.trim() || item.id });
  }
  return rows;
}
