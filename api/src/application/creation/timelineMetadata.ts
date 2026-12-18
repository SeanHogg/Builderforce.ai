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

import { sanitizeComposerCommand } from '../composerCommands/composerCommandMark';
import { CREATION_UUID_RE } from './creationGraphWriter';
import { errorMessageOf } from '../../domain/shared/errors';

export type TimelineRole = 'user' | 'assistant' | 'system';

export function timelineRole(raw: unknown): TimelineRole {
  return raw === 'assistant' || raw === 'system' ? raw : 'user';
}

/**
 * The id, role and body of one message a client sent, bounded — or null when it has no id or no body. ONE reading for
 * `POST /:id/timeline` and `POST /:id/timeline/batch`, so the two can never accept different messages.
 */
export function readTimelineMessage(input: { clientMessageId?: unknown; role?: unknown; body?: unknown }): { clientMessageId: string; role: TimelineRole; body: string } | null {
  const clientMessageId = typeof input.clientMessageId === 'string' ? input.clientMessageId.trim().slice(0, 128) : '';
  const body = typeof input.body === 'string' ? input.body.trim().slice(0, 50_000) : '';
  return clientMessageId && body ? { clientMessageId, role: timelineRole(input.role), body } : null;
}

const I18N_KEY = /^[A-Za-z][A-Za-z0-9_.]{0,127}$/;
const I18N_PARAM_STRING_MAX = 4_000;
const I18N_PARAMS_MAX = 8;

/**
 * A message the PLATFORM words (an agent's "took on …", a grant review's state): its catalog key and params, so every
 * viewer reads it in their own language (`metadata.i18n`; the row's `body` carries the key as the fallback). Only an
 * assistant or system row may carry one — a person's row is their own words — and the key must look like a catalog path.
 */
export function sanitizeTimelineI18n(raw: unknown, role: TimelineRole): { i18n: { key: string; params?: Record<string, string | number> } } | Record<string, never> {
  if (role === 'user' || !raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const { key, params } = raw as { key?: unknown; params?: unknown };
  if (typeof key !== 'string' || !I18N_KEY.test(key)) return {};
  const kept: Record<string, string | number> = {};
  if (params && typeof params === 'object' && !Array.isArray(params)) {
    for (const [name, value] of Object.entries(params as Record<string, unknown>).slice(0, I18N_PARAMS_MAX)) {
      if (typeof value === 'string') kept[name.slice(0, 40)] = value.slice(0, I18N_PARAM_STRING_MAX);
      else if (typeof value === 'number' && Number.isFinite(value)) kept[name.slice(0, 40)] = value;
    }
  }
  return { i18n: { key, ...(Object.keys(kept).length ? { params: kept } : {}) } };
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
    return `[unserializable step value: ${errorMessageOf(error)}]`;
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

/**
 * The metadata a CLAIMED guest transcript row keeps when a local session is claimed into an account: who authored it (an
 * agent or the Brain; a person's row is attributed by the claim itself) and its `/` command mark, allow-listed exactly as a
 * live timeline write (`sanitizeComposerCommand`) so a claimed command row still reads back as one.
 */
export function sanitizeClaimedTimelineMetadata(raw: unknown, role: TimelineRole): Record<string, unknown> {
  const meta = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw as Record<string, unknown> : {};
  const author = meta.authoredBy && typeof meta.authoredBy === 'object' && !Array.isArray(meta.authoredBy)
    ? meta.authoredBy as Record<string, unknown>
    : null;
  return {
    ...(author ? {
      authoredBy: {
        kind: author.kind === 'agent' ? 'agent' : 'brain',
        ref: String(author.ref || '').slice(0, 128),
        name: String(author.name || '').slice(0, 160),
      },
    } : {}),
    ...sanitizeComposerCommand(meta.composerCommand, role),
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
    ...sanitizeTimelineI18n(meta.i18n, role),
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
