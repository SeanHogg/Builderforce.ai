/**
 * TWO SESSIONS MADE ONE — what of the second is added to the first, worked out before anything is written. Pure.
 *
 * The first keeps its id, its objects and their ids. The second's objects are added as copies under new ids, because the second
 * stays as it was, in the archive, for an undo. So everything that names one of its objects is rewritten to the new id.
 */
import { formatResourceRef, type BoardShift } from '@builderforce/creation-canvas-contract';
import type { AgentAssignment } from '../agent/AgentAssignmentService';
import { oneRowPerAgent, type AgentRefs } from '../canvas/agents/seatedAgents';
import { accessLevelFor, parseSessionAgentAccess, type ObjectAccessLevel, type SessionAgentAccess } from '../canvas/agents/sessionAgentAccess';
import type { GraphConnectionInput, GraphObjectInput } from './creationGraphWriter';

export interface BoardGraph { objects: readonly GraphObjectInput[]; connections: readonly GraphConnectionInput[] }

/** Old object id, in lower case → the id it has in the merged session. */
export type IdMap = ReadonlyMap<string, string>;

export interface GraphMergePlan {
  objects: GraphObjectInput[];
  connections: GraphConnectionInput[];
  /** Every object of the second session, those already in the first included. */
  ids: IdMap;
}

const asRecord = (value: unknown): Record<string, unknown> =>
  (typeof value === 'object' && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : {});

/** `value` with every string and key that is one of the ids replaced by its new one. */
export function withNewIds(value: unknown, ids: IdMap): unknown {
  if (typeof value === 'string') return (value.length === 36 && ids.get(value.toLowerCase())) || value;
  if (Array.isArray(value)) return value.map((entry) => withNewIds(entry, ids));
  if (typeof value !== 'object' || value === null) return value;
  return Object.fromEntries(Object.entries(value).map(([key, entry]) => [withNewIds(key, ids) as string, withNewIds(entry, ids)]));
}

/** Two connections that say the same: a second one adds nothing. */
const connectionKey = ({ sourceObjectId, targetObjectId, kind, label }: GraphConnectionInput): string =>
  JSON.stringify([sourceObjectId.toLowerCase(), targetObjectId.toLowerCase(), kind ?? 'reference', label ?? '']);

/** The objects and connections `source` adds to `target`, moved by `shift` px. A record both show is one object, with the links of both. */
export function planGraphMerge(target: BoardGraph, source: BoardGraph, shift: BoardShift, newId: () => string): GraphMergePlan {
  const shown = new Map<string, string>();
  for (const { id, resourceType, resourceId } of target.objects) {
    const ref = formatResourceRef(resourceType, resourceId);
    if (ref) shown.set(ref, id);
  }
  const ids = new Map<string, string>();
  const added: GraphObjectInput[] = [];
  for (const object of source.objects) {
    const ref = formatResourceRef(object.resourceType, object.resourceId);
    const already = ref ? shown.get(ref) : undefined;
    ids.set(object.id.toLowerCase(), already ?? newId());
    if (!already) added.push(object);
  }
  const known = new Set(target.connections.map(connectionKey));
  return {
    ids,
    objects: added.map((object) => {
      const canvasData = asRecord(withNewIds(object.canvasData, ids));
      return {
        ...object,
        id: ids.get(object.id.toLowerCase())!,
        canvasData: { ...canvasData, x: Number(canvasData.x ?? 0) + shift.x, y: Number(canvasData.y ?? 0) + shift.y },
        content: withNewIds(object.content ?? null, ids),
      };
    }),
    connections: source.connections.flatMap((edge) => {
      const sourceObjectId = ids.get(edge.sourceObjectId.toLowerCase()), targetObjectId = ids.get(edge.targetObjectId.toLowerCase());
      if (!sourceObjectId || !targetObjectId) return [];
      const moved = { ...edge, id: newId(), sourceObjectId, targetObjectId, metadata: withNewIds(edge.metadata ?? null, ids) };
      const key = connectionKey(moved);
      if (known.has(key)) return [];
      known.add(key);
      return [moved];
    }),
  };
}

/** A comment of a board, and what it is pinned to. */
export interface PlacedComment { id: number; parentId: number | null; anchor: unknown }
/** Where a comment goes: to the other board, with this anchor. */
export interface MovedComment { id: number; anchor: unknown }

const pinnedTo = ({ anchor }: PlacedComment): string | null => {
  const { canvasObjectId } = asRecord(anchor);
  return typeof canvasObjectId === 'string' ? canvasObjectId.toLowerCase() : null;
};

/** The comments of every thread in which one comment `goes`: a thread is never divided over two boards. */
function wholeThreads(comments: readonly PlacedComment[], goes: (comment: PlacedComment) => boolean): PlacedComment[] {
  const byId = new Map(comments.map((comment) => [comment.id, comment]));
  const rootOf = (comment: PlacedComment): number => {
    const seen = new Set<number>();
    let at = comment;
    while (at.parentId !== null && !seen.has(at.id)) {
      seen.add(at.id);
      const parent = byId.get(at.parentId);
      if (!parent) return at.parentId;
      at = parent;
    }
    return at.id;
  };
  const going = new Set(comments.filter(goes).map(rootOf));
  return comments.filter((comment) => going.has(rootOf(comment)));
}

/** The second session's comments on its objects, as comments of the merged one. What is about its board as a whole stays with it. */
export const planCommentMerge = (comments: readonly PlacedComment[], ids: IdMap): MovedComment[] =>
  wholeThreads(comments, (comment) => ids.has(pinnedTo(comment) ?? '')).map(({ id, anchor }) => ({ id, anchor: withNewIds(anchor, ids) }));

/**
 * The comments of the merged session that go back with the objects a merge added: those that `came`, as they were, and what was said since
 * in their threads or in a thread begun on one of those objects.
 */
export function planCommentReturn(
  comments: readonly PlacedComment[], { came, ids, addedIds }: { came: readonly MovedComment[]; ids: IdMap; addedIds: ReadonlySet<string> },
): MovedComment[] {
  const were = new Map(came.map(({ id, anchor }) => [id, anchor]));
  const back = new Map([...ids].map(([oldId, newId]) => [newId, oldId]));
  return wholeThreads(comments, (comment) => were.has(comment.id) || (comment.parentId === null && addedIds.has(pinnedTo(comment) ?? '')))
    .map(({ id, anchor }) => ({ id, anchor: were.has(id) ? were.get(id) : withNewIds(anchor, back) }));
}

export interface AgentMergePlan {
  /** Rows of the first session whose access names the added objects too. */
  changed: { id: string; access: SessionAgentAccess }[];
  /** Agents only the second session has, as rows of the first. */
  added: { from: AgentAssignment; access: unknown }[];
}

/** What `agent` may do with an object of its own session once it works beside a row that asks about fewer tools: then every edit asks. */
const carried = (level: ObjectAccessLevel, asks: readonly string[], askedThere: readonly string[]): ObjectAccessLevel =>
  (level === 'edit' && asks.some((tool) => !askedThere.includes(tool)) ? 'ask' : level);

/** The access with `levels` named, those that the default already says left out. */
const naming = (access: SessionAgentAccess, levels: ReadonlyMap<string, ObjectAccessLevel>): SessionAgentAccess => ({
  ...access,
  objects: { ...access.objects, ...Object.fromEntries([...levels].filter(([, level]) => level !== access.default)) },
});

/**
 * The agents of both sessions, one row per agent. Each may do with an object exactly what it might before: what it was never given
 * in its own session stays closed to it. An agent in both keeps the instructions, model and criteria it has in the first.
 */
export function planAgentMerge(
  target: readonly AgentAssignment[], source: readonly AgentAssignment[], refs: AgentRefs,
  { ids, addedIds, targetIds }: { ids: IdMap; addedIds: readonly string[]; targetIds: readonly string[] },
): AgentMergePlan {
  const added = new Set(addedIds);
  const fromSource = new Map(oneRowPerAgent(source, refs).map((row) => [refs.canonical(row.agentRef), row]));
  const changed: AgentMergePlan['changed'] = [];
  for (const row of target) {
    const access = parseSessionAgentAccess(row.session?.access);
    // What nobody can read grants nothing, and goes on granting nothing.
    if (!access) continue;
    const theirs = parseSessionAgentAccess(fromSource.get(refs.canonical(row.agentRef))?.session?.access);
    const levels = new Map<string, ObjectAccessLevel>();
    for (const [oldId, newId] of ids) {
      if (added.has(newId)) levels.set(newId, theirs ? carried(accessLevelFor(theirs, oldId), theirs.askFirst, access.askFirst) : 'none');
    }
    if (levels.size > 0) changed.push({ id: row.id, access: naming(access, levels) });
  }
  const here = new Set(target.map((row) => refs.canonical(row.agentRef)));
  return {
    changed,
    added: [...fromSource].filter(([agent]) => !here.has(agent)).map(([, from]) => {
      const access = parseSessionAgentAccess(from.session?.access);
      if (!access) return { from, access: from.session?.access ?? null };
      const levels = new Map<string, ObjectAccessLevel>(targetIds.map((id) => [id.toLowerCase(), 'none']));
      for (const [oldId, newId] of ids) levels.set(newId.toLowerCase(), accessLevelFor(access, oldId));
      return { from, access: naming({ ...access, objects: {} }, levels) };
    }),
  };
}

/** The stored access without these objects; null when there is nothing to take out of it. */
export function accessWithout(stored: unknown, objectIds: ReadonlySet<string>): SessionAgentAccess | null {
  const access = parseSessionAgentAccess(stored);
  if (!access || !Object.keys(access.objects).some((id) => objectIds.has(id))) return null;
  return { ...access, objects: Object.fromEntries(Object.entries(access.objects).filter(([id]) => !objectIds.has(id))) };
}
