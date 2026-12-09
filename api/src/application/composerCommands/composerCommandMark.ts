/**
 * What a transcript KEEPS of a `/` composer command row's mark (`metadata.composerCommand`). ONE owner for every
 * transcript that stores one: a board's timeline (NESTED `{composerCommand:{kind,jobId,reply}}`, `creation/timelineMetadata.ts`)
 * and a Brain chat message (the FLAT `{"composerCommand":"input"|"reply", jobId, reply}`, `brain/brainMessageStore.ts`
 * and the sync importer).
 *
 * Allow-listed key by key; the reply by SHAPE and size (`sanitizeComposerReply`): a reply outside the shape, or over its cap,
 * is DROPPED (never stored truncated) and the client renders the row's readable `content` instead. A mark is kept only for
 * the role that writes it: `input` (the typed line) for `user`, `reply` (the host's answer) for `assistant`.
 */
import { sanitizeComposerReply } from './composerReplySanitizer';

export const COMPOSER_COMMAND_KEY = 'composerCommand';
const COMMAND_JOB_ID_CAP = 64;

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

type CommandKind = 'input' | 'reply';

/** The mark's kind when `role` may write it, else undefined. */
function allowedKind(kind: unknown, role: string): CommandKind | undefined {
  if (kind === 'input' && role === 'user') return 'input';
  if (kind === 'reply' && role === 'assistant') return 'reply';
  return undefined;
}

function markBody(kind: CommandKind, jobId: unknown, replyRaw: unknown): Record<string, unknown> {
  const reply = kind === 'reply' ? sanitizeComposerReply(replyRaw) : undefined;
  return {
    ...(typeof jobId === 'string' ? { jobId: jobId.slice(0, COMMAND_JOB_ID_CAP) } : {}),
    ...(reply !== undefined ? { reply } : {}),
  };
}

/** A board timeline's NESTED mark (`{ kind, jobId, reply }`), kept for the role that writes it, else `{}`. */
export function sanitizeComposerCommand(raw: unknown, role: string): { composerCommand?: Record<string, unknown> } {
  if (!isRecord(raw)) return {};
  const kind = allowedKind(raw.kind, role);
  if (!kind) return {};
  return { composerCommand: { kind, ...markBody(kind, raw.jobId, raw.reply) } };
}

/**
 * A Brain chat message's metadata (a JSON string) with its composer-command mark sanitized — the FLAT mark
 * (`composerCommand` is the kind string, `jobId` / `reply` siblings) or the nested one. Every other key is left exactly as
 * sent. A mark the role may not write, or of an unknown shape, is removed along with its `jobId` / `reply` siblings.
 * Metadata without the key (the common case) is returned untouched, and unparseable metadata too (it carries no mark).
 */
export function sanitizeBrainMessageMetadata(metadata: string | null | undefined, role: string): string | null | undefined {
  if (typeof metadata !== 'string' || !metadata.includes(COMPOSER_COMMAND_KEY)) return metadata;
  let parsed: unknown;
  try { parsed = JSON.parse(metadata); } catch { return metadata; }
  if (!isRecord(parsed) || !(COMPOSER_COMMAND_KEY in parsed)) return metadata;
  const { [COMPOSER_COMMAND_KEY]: mark, jobId, reply, ...rest } = parsed as Record<string, unknown>;
  const kept: Record<string, unknown> = { ...rest };
  if (typeof mark === 'string') {
    const kind = allowedKind(mark, role);
    if (kind) Object.assign(kept, { [COMPOSER_COMMAND_KEY]: kind, ...markBody(kind, jobId, reply) });
  } else {
    Object.assign(kept, sanitizeComposerCommand(mark, role));
    // The nested form carries its own jobId / reply; stray top-level siblings are not part of any mark.
  }
  return JSON.stringify(kept);
}
