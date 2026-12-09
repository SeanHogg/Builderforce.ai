/**
 * `/` composer command rows (the typed line and the host's answer) are saved in a chat so the history reads back, but they are
 * never a person's words to the project: not a ticket comment, not an Evermind lesson. They carry `metadata.composerCommand`.
 * The key is pinned to brain-embedded's `COMPOSER_COMMAND_META_KEY` by `composerCommandRows.test.ts`.
 */
export const COMPOSER_COMMAND_META_KEY = 'composerCommand';

const isCommandKind = (kind: unknown): boolean => kind === 'input' || kind === 'reply';

/**
 * True when a row's stored metadata (a JSON string, or already an object) is marked as a composer command row. The server
 * accepts the FLAT string kind (`{"composerCommand":"input","jobId":…}`, the Brain chat's mark, which is all the client's
 * `parseComposerCommandRow` accepts) AND a board timeline's NESTED `{composerCommand:{kind:"reply",…}}` — a superset of the
 * client parser (the board converts nested to flat in `canvasConversationMessages.ts`). A null / unknown-kind mark is an ordinary row.
 */
export function isComposerCommandMetadata(metadata: unknown): boolean {
  if (!metadata) return false;
  let parsed: unknown = metadata;
  if (typeof metadata === 'string') {
    try { parsed = JSON.parse(metadata); } catch { return false; }
  }
  if (!parsed || typeof parsed !== 'object') return false;
  const mark = (parsed as Record<string, unknown>)[COMPOSER_COMMAND_META_KEY];
  if (isCommandKind(mark)) return true;
  return !!mark && typeof mark === 'object' && !Array.isArray(mark) && isCommandKind((mark as Record<string, unknown>).kind);
}

/** The rows a model (or a project's memory) may read: composer command rows are the person talking to the HOST, never a turn. */
export function withoutComposerCommandRows<T extends { metadata?: unknown }>(rows: readonly T[]): T[] {
  return rows.filter((row) => !isComposerCommandMetadata(row.metadata));
}
