/**
 * What a Creation Canvas board holds, told to an agent that is answering FROM it.
 *
 * A canvas group turn reaches a seated agent (the built-in CMO, CFO…) through the
 * ordinary team-chat reply, `agentReply`, which grounds on the project —
 * its tasks, files and knowledge — and never saw the board. Measured (session
 * `bf886fc1`, 2026-09-13): asked to "combine all the competitive analysis research into
 * one document" on a board holding nine `competitor` cards, the CMO replied "I don't see
 * any existing competitive analysis documents or tasks in this project", then explained
 * it had checked attachments, project files and tasks. Every word was true of the
 * project and false of the board the question was asked on.
 *
 * The canvas already tags the message it sends with `creationSessionId` (via
 * `withDirectedMetadata`), so the server resolves the board itself — through the ONE
 * membership rule (`resolveSessionAccess`), never trusting a client-supplied snapshot —
 * and hands the agent a bounded digest of it.
 */

import { clipText } from '@builderforce/spend-contract';
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';
import { readPublicBoardGraph } from '../publicApi/publicCanvasBoardService';
import type { GraphObjectInput } from './creationGraphWriter';
import { isUuid } from '../../domain/shared/uuid';
import type { AgentAssignment } from '../agent/agentAssignmentModel';
import { accessLevelFor, HIDDEN_OBJECTS_NOTE, parseSessionAgentAccess } from '../canvas/agents/sessionAgentAccess';
import { findSessionAgents } from '../canvas/agents/sessionAgentAssignments';
import { agentRefsOf } from '../canvas/agents/sessionAgentIdentity';
import { EVERY_TEAMMATE } from '../brain/chatAccess';
import { closedResources, type IsClosed } from './resourceAccess';
import { resolveSessionAccess } from './sessionAccess';

/** Whole-digest ceiling. A board is summarised, not dumped: this is a system-prompt
 *  section beside the transcript, and a big board must not crowd the conversation out. */
export const CANVAS_DIGEST_MAX_CHARS = 16_000;

/** One field's ceiling — enough for a summary or a list of strengths, not a document. */
const FIELD_MAX_CHARS = 400;

/** Kinds that are the conversation or the chrome rather than the work on the board. */
const SKIPPED_KINDS = new Set(['chat']);

/** Fields every line already shows, and fields that are identity or rendering plumbing. */
const HEADLINE_FIELDS = new Set(['kind', 'title', 'status', 'summary']);
const PLUMBING_FIELD = /(^|[a-z])(Id|Ids|Ref|Url)$|^(resourceId|agentRef|frameable|httpStatus|frameBlockedBy|frameCheckedUrl|viewport|builtinAgent|model|accent|locations)$/;

/** The board a message was sent from, when the canvas tagged it with one. */
export function creationSessionIdFromMetadata(metadata: string | null | undefined): string | null {
  if (!metadata) return null;
  try {
    const id = (JSON.parse(metadata) as { creationSessionId?: unknown }).creationSessionId;
    return isUuid(id) ? id : null;
  } catch {
    return null;
  }
}


/** A field value as one short line, or null when it carries nothing worth reading. */
function fieldText(value: unknown): string | null {
  if (value == null || value === '') return null;
  if (typeof value === 'string') return clipText(value, FIELD_MAX_CHARS);
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (Array.isArray(value)) {
    const items = value
      .map((item) => {
        if (typeof item === 'string' || typeof item === 'number') return String(item);
        if (item && typeof item === 'object') {
          const record = item as Record<string, unknown>;
          const head = [record.title, record.name, record.label, record.channel].find((part) => typeof part === 'string');
          const tail = [record.detail, record.expected, record.url].find((part) => typeof part === 'string');
          return [head, tail].filter(Boolean).join(': ') || null;
        }
        return null;
      })
      .filter((item): item is string => !!item);
    return items.length ? clipText(items.join('; '), FIELD_MAX_CHARS) : null;
  }
  return null;
}

/**
 * The board as prompt text: one entry per object with its kind, title, status, summary
 * and readable fields. Pure, so what an agent is told is testable without a database.
 * `someHidden`: the board has objects that are not in `objects`. That is said, also when
 * none are left to list, and the count is of the listed ones alone.
 */
export function canvasBoardDigest(boardTitle: string | null | undefined, objects: readonly GraphObjectInput[], someHidden = false): string | null {
  const work = objects.filter((object) => !SKIPPED_KINDS.has(object.kind));
  if (!work.length && !someHidden) return null;
  const entries: string[] = [];
  let used = 0;
  for (const object of work) {
    const content = (object.content && typeof object.content === 'object' ? object.content : {}) as Record<string, unknown>;
    const title = typeof content.title === 'string' && content.title.trim() ? clipText(content.title, 120) : '(untitled)';
    const status = typeof content.status === 'string' && content.status.trim() ? ` — ${clipText(content.status, 80)}` : '';
    const lines = [`- [${object.kind}] ${title}${status}`];
    const summary = fieldText(content.summary);
    if (summary) lines.push(`  ${summary}`);
    for (const [key, value] of Object.entries(content)) {
      if (HEADLINE_FIELDS.has(key) || PLUMBING_FIELD.test(key)) continue;
      const text = fieldText(value);
      if (text) lines.push(`  ${key}: ${text}`);
    }
    const entry = lines.join('\n');
    if (used + entry.length > CANVAS_DIGEST_MAX_CHARS) break;
    entries.push(entry);
    used += entry.length + 1;
  }
  const shown = entries.length < work.length ? `, the first ${entries.length} shown` : '';
  return [
    `This conversation is taking place on the Creation Canvas board "${clipText(boardTitle || 'Untitled board', 120)}". `,
    'The board IS the team\'s current work: answer from it first, and never say something does not exist when it is listed below. ',
    'You cannot change the board from this reply — Brain on the canvas does that — so say what should be made and let it build.\n\n',
    ...(someHidden ? [`${HIDDEN_OBJECTS_NOTE}\n\n`] : []),
    work.length ? `Board objects${someHidden ? ' you can see' : ''} (${work.length}${shown}):\n` : 'Board objects you can see: none.',
    entries.join('\n'),
  ].join('');
}

/**
 * The objects an agent's reply is grounded on: all of them for an agent nobody assigned to the session, and for an assigned
 * one those its saved access lets it read. An access that cannot be read, and an id that names more than one agent, read none.
 */
export function objectsForReply<T extends { id: string }>(
  objects: readonly T[],
  assignments: readonly Pick<AgentAssignment, 'session'>[],
): T[] {
  const [assignment, ...others] = assignments;
  if (!assignment) return [...objects];
  const access = others.length === 0 ? parseSessionAgentAccess(assignment.session?.access) : null;
  return access ? objects.filter((object) => accessLevelFor(access, object.id) !== 'none') : [];
}

/**
 * The digest an agent with these assignments is given of a board: what `objectsForReply` leaves it without what is `closed` to the
 * people the reply is for, and whether that is all.
 */
export function boardDigestForReply(
  boardTitle: string | null | undefined,
  objects: readonly GraphObjectInput[],
  assignments: readonly Pick<AgentAssignment, 'session'>[],
  closed: IsClosed = () => false,
): string | null {
  const readable = objectsForReply(objects, assignments).filter((object) => SKIPPED_KINDS.has(object.kind) || !closed(object));
  return canvasBoardDigest(boardTitle, readable, readable.length < objects.length);
}

/**
 * The digest of the board a message came from, for the person asking — or null when
 * the message carries no board, or the asker is not a member of it (answered exactly
 * like "no board", so an id cannot be probed through an agent's reply). `agentRef`:
 * the agent that answers, whose digest is `boardDigestForReply`.
 */
export async function loadCanvasBoardGrounding(
  db: Db,
  env: Env,
  tenantId: number,
  userId: string,
  metadata: string | null | undefined,
  agentRef: string,
): Promise<string | null> {
  const sessionId = creationSessionIdFromMetadata(metadata);
  if (!sessionId) return null;
  const access = await resolveSessionAccess(db, sessionId, tenantId, userId);
  if (!access || access.session.status === 'deleted') return null;
  const [graph, assignments] = await Promise.all([
    readPublicBoardGraph(db, env, access.session),
    findSessionAgents(db, env, { tenantId, sessionId: access.session.id }, agentRefsOf(agentRef)),
  ]);
  // The reply is read by everybody in its chat, so it is made from what each of them may read, the one who asks among them.
  const closed = await closedResources(db, graph.objects.filter(({ kind }) => !SKIPPED_KINDS.has(kind)), {
    tenantId: access.session.tenantId, segmentId: access.session.segmentId, userId: EVERY_TEAMMATE,
  });
  return boardDigestForReply(access.session.title, graph.objects, assignments, closed);
}
