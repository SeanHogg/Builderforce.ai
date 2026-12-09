/**
 * The metadata a board's transcript message may carry — what is KEPT of whatever the
 * caller sent.
 *
 * The transcript is shared by everyone on the board and read by the Brain, so a message
 * never stores arbitrary client JSON: a scope tag, the objects it is about, the model that
 * answered, an error flag, and WHO wrote it. A person's message is always attributed to
 * that person (never to a name the body claims); an assistant or system message may name
 * the Brain or an agent. One definition for `POST /:id/timeline` and the sync importer for
 * a canvas transcript message (`creation/sync/importSyncedCanvasTimeline.ts`).
 */

import { CREATION_UUID_RE } from './creationGraphWriter';

export type TimelineRole = 'user' | 'assistant' | 'system';

export function timelineRole(raw: unknown): TimelineRole {
  return raw === 'assistant' || raw === 'system' ? raw : 'user';
}

const STEP_JSON_CAP = 4096;
const STEP_STRING_KEYS = ['kind', 'runId', 'category', 'label', 'finishReason'] as const;
const STEP_NUMBER_KEYS = ['durationMs', 'resultBytes', 'textChars', 'ttftMs'] as const;
/** `ts` is the step's ISO timestamp (agent-loop `stepRow`) — a STRING; readers dedupe steps by it. */
const STEP_TS_CAP = 64;

/**
 * A JSON-plain value that serialises within the cap; a larger one is kept as its truncated
 * JSON text plus a marker (the way agent-loop's `stepRow` caps a result), never dropped.
 */
function boundedJson(value: unknown, cap: number): unknown {
  if (value === null || typeof value === 'number' || typeof value === 'boolean') return value;
  if (typeof value === 'string') return value.length <= cap ? value : `${value.slice(0, cap)}…[${value.length - cap} more chars]`;
  if (typeof value !== 'object') return undefined;
  let text: string;
  try {
    text = JSON.stringify(value);
  } catch (error) {
    return `[unserializable step value: ${error instanceof Error ? error.message : String(error)}]`;
  }
  return text.length <= cap ? JSON.parse(text) : `${text.slice(0, cap)}…[${text.length - cap} more chars]`;
}

/**
 * The execution STEP a canvas run writes as a system row (`canvasTurnPersistence`): the
 * agent-loop `stepRow` shape, allow-listed key by key and size-capped, so a step survives the
 * server board without the transcript storing arbitrary client JSON.
 */
export function sanitizeStepMetadata(raw: unknown): Record<string, unknown> | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const step = raw as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const key of STEP_STRING_KEYS) if (typeof step[key] === 'string') out[key] = (step[key] as string).slice(0, 256);
  if (typeof step.ts === 'string') out.ts = step.ts.slice(0, STEP_TS_CAP);
  for (const key of STEP_NUMBER_KEYS) if (typeof step[key] === 'number' && Number.isFinite(step[key])) out[key] = step[key];
  if (typeof step.isError === 'boolean') out.isError = step.isError;
  if (step.truncated === true) out.truncated = true;
  for (const key of ['args', 'result', 'usage'] as const) {
    const value = boundedJson(step[key], STEP_JSON_CAP);
    if (value !== undefined) out[key] = value;
    if (typeof value === 'string' && typeof step[key] === 'string' && value !== step[key]) out.truncated = true;
  }
  return Object.keys(out).length ? out : null;
}

function stepEntry(raw: unknown): { step?: Record<string, unknown> } {
  const step = sanitizeStepMetadata(raw);
  return step ? { step } : {};
}

/** The `metadata.composerCommand` mark's size cap on the structured reply a reply row carries. */
const COMMAND_REPLY_JSON_CAP = 8192;
const COMMAND_JOB_ID_CAP = 64;

/**
 * A `/` composer command's row mark (`composerCommandMetadata` in brain-embedded): the typed line (`input`, a person's
 * message) or the host's answer (`reply`, with its structured reply), joined by the job id. Allow-listed key by key and size
 * capped like a step, so a board keeps its command rows without storing arbitrary client JSON. Kept for the roles that write
 * them — `user` for the line, `assistant` for the reply — and dropped otherwise.
 */
export function sanitizeComposerCommand(raw: unknown, role: TimelineRole): { composerCommand?: Record<string, unknown> } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const mark = raw as Record<string, unknown>;
  const kind = mark.kind;
  if (!((kind === 'input' && role === 'user') || (kind === 'reply' && role === 'assistant'))) return {};
  const reply = kind === 'reply' ? boundedJson(mark.reply, COMMAND_REPLY_JSON_CAP) : undefined;
  return {
    composerCommand: {
      kind,
      ...(typeof mark.jobId === 'string' ? { jobId: mark.jobId.slice(0, COMMAND_JOB_ID_CAP) } : {}),
      ...(reply !== undefined ? { reply } : {}),
    },
  };
}

export function sanitizeTimelineMetadata(
  raw: unknown,
  role: TimelineRole,
  human: { userId: string; name: string | null | undefined },
): Record<string, unknown> {
  const meta = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw as Record<string, unknown> : {};
  const author = meta.authoredBy && typeof meta.authoredBy === 'object' && !Array.isArray(meta.authoredBy)
    ? meta.authoredBy as Record<string, unknown>
    : null;
  return {
    ...(typeof meta.scope === 'string' ? { scope: meta.scope.slice(0, 32) } : {}),
    ...(Array.isArray(meta.objectIds)
      ? { objectIds: meta.objectIds.filter((id): id is string => typeof id === 'string' && CREATION_UUID_RE.test(id)).slice(0, 100) }
      : {}),
    ...(typeof meta.model === 'string' ? { model: meta.model.slice(0, 120) } : {}),
    ...(typeof meta.error === 'boolean' ? { error: meta.error } : {}),
    ...(role === 'system' ? stepEntry(meta.step) : {}),
    ...sanitizeComposerCommand(meta.composerCommand, role),
    ...(role === 'user'
      ? { authoredBy: { kind: 'human', ref: human.userId, name: human.name || 'Collaborator' } }
      : author
        ? {
            authoredBy: {
              kind: author.kind === 'agent' ? 'agent' : 'brain',
              ref: String(author.ref || '').slice(0, 128),
              name: String(author.name || '').slice(0, 160),
            },
          }
        : {}),
  };
}
