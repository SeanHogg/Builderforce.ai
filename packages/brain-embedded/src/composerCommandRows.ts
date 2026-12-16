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

import { storedComposerReply } from './composerCommands/reply';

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

/** How a composer command came out, as a reader of the chat can tell from its rows alone. */
export type ComposerCommandOutcome = 'ok' | 'error' | 'unavailable' | 'no-reply';

/** One command the person ran and what answered it, paired by the run's job id. */
export interface ComposerCommandExchange {
  /** The input row's stamp (the reply's when the input row is not loaded). */
  at: string | null;
  /** The line as typed; null when only the reply row is loaded. */
  line: string | null;
  jobId: string | null;
  /** `no-reply`: no reply row yet — the command is still running, or its panel went away before it answered. */
  outcome: ComposerCommandOutcome;
  /** The reply row's text lines (already token-free: `replyRow.ts` strips a link's fragment before storing). */
  reply: string[];
}

function replyOutcome(stored: unknown): ComposerCommandOutcome {
  const reply = storedComposerReply(stored);
  if (!reply || reply.kind !== 'text' || reply.tone !== 'error') return 'ok';
  return reply.refusal === 'unavailable' ? 'unavailable' : 'error';
}

/**
 * The conversation's composer command exchanges, in the order the commands were run: each input row with the reply row
 * that carries its job id. Built on {@link parseComposerCommandRow} — the one reader of a command row's mark.
 */
export function composerCommandExchanges(messages: ReadonlyArray<{ content: string; metadata?: string | null; createdAt?: string }>): ComposerCommandExchange[] {
  const exchanges: ComposerCommandExchange[] = [];
  const byJob = new Map<string, ComposerCommandExchange>();
  for (const message of messages) {
    const row = parseComposerCommandRow(message);
    if (!row) continue;
    const at = message.createdAt ?? null;
    if (row.kind === 'input') {
      const exchange: ComposerCommandExchange = { at, line: message.content, jobId: row.jobId ?? null, outcome: 'no-reply', reply: [] };
      exchanges.push(exchange);
      if (row.jobId) byJob.set(row.jobId, exchange);
      continue;
    }
    const reply = message.content.split('\n').filter((line) => line.trim().length > 0);
    const outcome = replyOutcome(row.reply);
    const asked = row.jobId ? byJob.get(row.jobId) : undefined;
    if (asked && asked.outcome === 'no-reply') Object.assign(asked, { outcome, reply });
    else exchanges.push({ at, line: null, jobId: row.jobId ?? null, outcome, reply });
  }
  return exchanges;
}
