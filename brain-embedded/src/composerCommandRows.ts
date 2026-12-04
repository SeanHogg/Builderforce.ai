/**
 * COMPOSER COMMAND ROWS — a `/` command the person ran from the composer, kept in the chat's history.
 *
 * `/launch`, `/help`, an Actions-menu entry, a reply's follow-up button: each is a conversation the
 * person had with the HOST, not with a model. It is persisted like any other message (the local
 * journal and the account's rows already hold any role plus metadata — no new storage), as
 *
 * - an `input` row: `role: 'user'`, the typed line as content;
 * - a `reply` row: `role: 'assistant'`, the reply's text lines as content (what a copy, a search or an
 *   old build reads) and the full structured reply in `metadata.reply`, which a surface renders itself.
 *
 * Both carry `metadata.composerCommand` and are NEVER model input: the transcript seed, the
 * "what did the model answer" reader and the unanswered-turn / person-spoke-since checks all skip
 * them through {@link isComposerCommandMessage}. One module, one spelling, as `injectedTurn.ts` does.
 */

/** The metadata key that marks a persisted row as a composer command row; its value is the row's kind. */
export const COMPOSER_COMMAND_META_KEY = 'composerCommand';

export type ComposerCommandRowKind = 'input' | 'reply';

/** What the key holds on a parsed row: its kind, the host job it belongs to, and (reply rows) the structured reply. */
export interface ComposerCommandRow {
  kind: ComposerCommandRowKind;
  jobId?: string;
  /** The host's structured reply, opaque here: the surface that produced it types it. */
  reply?: unknown;
}

/** The metadata JSON for a command row, ready for `persistence.sendMessages`. */
export function composerCommandMetadata(row: ComposerCommandRow): string {
  return JSON.stringify({
    [COMPOSER_COMMAND_META_KEY]: row.kind,
    ...(row.jobId ? { jobId: row.jobId } : {}),
    ...(row.reply !== undefined ? { reply: row.reply } : {}),
  });
}

/** A persisted row's command mark, or null for an ordinary message. Never throws: unreadable metadata is an ordinary row. */
export function parseComposerCommandRow(msg: { metadata?: string | null }): ComposerCommandRow | null {
  if (!msg.metadata || !msg.metadata.includes(COMPOSER_COMMAND_META_KEY)) return null;
  let meta: unknown;
  try {
    meta = JSON.parse(msg.metadata);
  } catch {
    return null;
  }
  if (typeof meta !== 'object' || meta === null) return null;
  const record = meta as Record<string, unknown>;
  const kind = record[COMPOSER_COMMAND_META_KEY];
  if (kind !== 'input' && kind !== 'reply') return null;
  return {
    kind,
    ...(typeof record.jobId === 'string' ? { jobId: record.jobId } : {}),
    ...(record.reply !== undefined ? { reply: record.reply } : {}),
  };
}

/** True when a persisted message is a composer command's input or reply — a record for the reader, never a model turn. */
export function isComposerCommandMessage(msg: { metadata?: string | null }): boolean {
  return parseComposerCommandRow(msg) !== null;
}
