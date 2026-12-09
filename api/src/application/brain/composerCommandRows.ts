/**
 * `/` composer command rows (the typed line and the host's answer) are saved in a chat so the history reads back, but they are
 * never a person's words to the project: not a ticket comment, not an Evermind lesson. They carry `metadata.composerCommand`.
 * The key is pinned to brain-embedded's `COMPOSER_COMMAND_META_KEY` by `composerCommandRows.test.ts`.
 */
export const COMPOSER_COMMAND_META_KEY = 'composerCommand';

/** True when a row's stored metadata (a JSON string, or already an object) is marked as a composer command row. */
export function isComposerCommandMetadata(metadata: unknown): boolean {
  if (!metadata) return false;
  let parsed: unknown = metadata;
  if (typeof metadata === 'string') {
    try { parsed = JSON.parse(metadata); } catch { return false; }
  }
  return !!parsed && typeof parsed === 'object' && COMPOSER_COMMAND_META_KEY in (parsed as Record<string, unknown>);
}
