/**
 * The safety rule of `scripts/export-kits.mjs`: it clears its output folder, so it may only
 * do that to a folder it made itself (holds a `scenarios.json`) or one that is empty.
 */
export const SCENARIOS_FILE = 'scenarios.json';

/** `entries`: the folder's top-level entry names. */
export function canReplaceExportDir(entries: string[]): boolean {
  return entries.length === 0 || entries.includes(SCENARIOS_FILE);
}
