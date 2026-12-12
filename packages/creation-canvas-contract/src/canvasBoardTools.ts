/**
 * The canvas agent tools applied to a board's PERSISTED graph (WC-G022) — no browser, no open tab.
 *
 * `agentCanvasTools.ts` names the nine tools a manifest agent may be granted; the canvas host runs them as the
 * Brain's own BrainActions, which needs a mounted canvas. This is the same vocabulary as a PURE reducer over the
 * stored graph (objects + connections), so the API can run a call for an MCP client or a headless/cloud run and the
 * open canvas adopts the result through the room broadcast. One reducer, one argument schema per key: the MCP
 * catalog, the API's built-in tool slice and the API route all read these, never a copy.
 *
 * What it deliberately does NOT do: the per-kind authoring gates the Brain applies in the browser (empty-shell and
 * website checks, kind-specific field sanitising) live with the canvas's object registry. Here a call stores the
 * fields it is given (bounded, plain JSON, never overriding identity fields) and the board's own review applies.
 * `canvas.room.create` needs the room-design generator and stays an open-canvas tool: it answers `unsupported`.
 */
import { CANVAS_OBJECT_AUTHOR_FIELD, canvasAgentToolOf } from './agentCanvasTools';
import { buildTheaterRoomDesign, canvasAddKindProblem, canvasTitleTwin, canvasUpdateKindProblem, emptyShellProblem, theaterRoomSummary } from './canvasAuthoringGates';
import { ROOM_LAYOUT_CUSTOM } from './roomDesign';
import { CREATION_CONNECTION_KINDS, CREATION_OBJECT_KINDS, isCreationConnectionKind, isCreationObjectKind } from './objectKinds';

/** A stored board object, in the writer's row shape. */
export interface CanvasBoardObject {
  id: string;
  kind: string;
  resourceType?: string | null;
  resourceId?: string | null;
  resourceRevision?: string | null;
  canvasData?: unknown;
  content?: unknown;
}

/** A stored board connection, in the writer's row shape. */
export interface CanvasBoardConnection {
  id: string;
  sourceObjectId: string;
  targetObjectId: string;
  kind?: string;
  label?: string | null;
  metadata?: unknown;
}

export interface CanvasBoardGraph {
  objects: CanvasBoardObject[];
  connections: CanvasBoardConnection[];
}

/** Who the call is attributed to (`manifest:<id>`). */
export interface CanvasBoardToolAuthor {
  ref: string;
  name: string;
}

/** The result of one tool on a graph: the next graph when it wrote, always a result the agent's model reads. */
export type CanvasBoardToolOutcome =
  | { graph: CanvasBoardGraph; result: Record<string, unknown> }
  | { unchanged: true; result: Record<string, unknown> };

type Args = Record<string, unknown>;

/** Largest JSON an object's authored fields may carry through this door. */
export const CANVAS_BOARD_FIELDS_MAX_BYTES = 200_000;
const RESERVED_FIELDS: ReadonlySet<string> = new Set(['kind', CANVAS_OBJECT_AUTHOR_FIELD, '__proto__', 'constructor', 'prototype']);
const DEFAULT_SIZE = { width: 320, height: 220 };
const ORIGIN = { x: 160, y: 120 };

const STR = { type: 'string' } as const;
const NUM = { type: 'number' } as const;
const objectSchema = (properties: Record<string, unknown>, required: string[] = []) => ({
  type: 'object' as const, additionalProperties: false, properties, ...(required.length ? { required } : {}),
});

/** The argument schema of each canvas tool key, one declaration for every host that advertises them. */
export const CANVAS_BOARD_TOOL_SCHEMAS: Readonly<Record<string, Record<string, unknown>>> = {
  'canvas.board.read': objectSchema({}),
  'canvas.objects.read': objectSchema({ objectId: STR, name: { ...STR, description: 'Title the person used for the object.' } }),
  'canvas.objects.add': objectSchema({
    kind: { type: 'string', enum: [...CREATION_OBJECT_KINDS] },
    title: STR, subtitle: STR, status: STR,
    fields: { type: 'object', additionalProperties: true, description: 'Type-specific authored content.' },
    allowDuplicateTitle: { type: 'boolean' },
    x: NUM, y: NUM, width: NUM, height: NUM,
  }, ['kind']),
  'canvas.objects.update': objectSchema({ objectId: STR, fields: { type: 'object', additionalProperties: true } }, ['objectId', 'fields']),
  'canvas.objects.delete': objectSchema({ objectId: STR }, ['objectId']),
  'canvas.objects.arrange': objectSchema({
    objectIds: { type: 'array', items: STR }, arrangement: { type: 'string', enum: ['grid', 'row', 'column'] }, gap: NUM, columns: NUM,
  }),
  'canvas.objects.connect': objectSchema({
    sourceId: STR, targetId: STR, kind: { type: 'string', enum: [...CREATION_CONNECTION_KINDS] }, label: STR,
  }, ['sourceId', 'targetId']),
  'canvas.objects.disconnect': objectSchema({ connectionId: STR }, ['connectionId']),
  'canvas.room.create': objectSchema({ seats: NUM, title: STR, x: NUM, y: NUM, width: NUM, height: NUM }),
};

const isRecord = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const text = (value: unknown, max: number): string | undefined => (typeof value === 'string' && value.trim() ? value.trim().slice(0, max) : undefined);
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
const refuse = (error: string, code = 'invalid_arguments'): CanvasBoardToolOutcome => ({ unchanged: true, result: { ok: false, code, error } });

/** The fields a call may store: plain JSON, no identity or prototype keys, bounded. Null when too large. */
export function canvasBoardAuthoredFields(raw: unknown): Record<string, unknown> | null {
  if (!isRecord(raw)) return {};
  const kept: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(raw)) if (!RESERVED_FIELDS.has(key) && value !== undefined) kept[key] = value;
  return JSON.stringify(kept).length > CANVAS_BOARD_FIELDS_MAX_BYTES ? null : kept;
}

const contentOf = (object: CanvasBoardObject): Record<string, unknown> => (isRecord(object.content) ? object.content : {});
const placeOf = (object: CanvasBoardObject): { x: number; y: number; width: number; height: number } => {
  const data = isRecord(object.canvasData) ? object.canvasData : {};
  const n = (value: unknown, fallback: number) => (typeof value === 'number' && Number.isFinite(value) ? value : fallback);
  return { x: n(data.x, ORIGIN.x), y: n(data.y, ORIGIN.y), width: n(data.width, DEFAULT_SIZE.width), height: n(data.height, DEFAULT_SIZE.height) };
};
const titleOf = (object: CanvasBoardObject) => String(contentOf(object).title ?? '');

/** Where a new object goes: below the lowest existing one, level with the left-most, or the origin on an empty board. */
function nextPosition(objects: readonly CanvasBoardObject[]): { x: number; y: number } {
  if (!objects.length) return { ...ORIGIN };
  const places = objects.map(placeOf);
  return { x: Math.min(...places.map((p) => p.x)), y: Math.max(...places.map((p) => p.y + p.height)) + 48 };
}

const summary = (object: CanvasBoardObject) => ({
  id: object.id, kind: object.kind, title: titleOf(object), status: contentOf(object).status ?? null, position: placeOf(object),
});
const edgeView = (c: CanvasBoardConnection) => ({ id: c.id, source: c.sourceObjectId, target: c.targetObjectId, kind: c.kind ?? 'reference', label: c.label ?? null });

/** Options a host supplies: deterministic ids/clock for tests, and whether this agent's removals wait for a person. */
export interface CanvasBoardToolOptions {
  newId?: () => string;
  now?: () => string;
  /** The manifest's autonomy requires a person to approve a removal: `canvas.objects.delete` marks the object pending instead of deleting. */
  deleteNeedsApproval?: boolean;
}

/** The content field a pending removal is recorded in; the open board surfaces it for a person to accept. */
export const CANVAS_PENDING_REMOVAL_FIELD = 'pendingRemoval';

function add(graph: CanvasBoardGraph, args: Args, author: CanvasBoardToolAuthor, newId: () => string): CanvasBoardToolOutcome {
  if (!isCreationObjectKind(args.kind)) return refuse('Unsupported canvas object kind');
  const kind = args.kind;
  const title = text(args.title, 160);
  const fields = canvasBoardAuthoredFields(args.fields);
  if (!fields) return refuse(`The fields exceed ${CANVAS_BOARD_FIELDS_MAX_BYTES} bytes of JSON.`);
  if (!title && !Object.keys(fields).length) return refuse('A canvas object needs a title or authored fields; an empty shell is not added.');
  const authored = { ...fields, ...(title ? { title } : {}), ...(text(args.subtitle, 240) ? { subtitle: text(args.subtitle, 240) } : {}), ...(text(args.status, 48) ? { status: text(args.status, 48) } : {}) };
  // The Brain's own authoring gates (`canvasAuthoringGates.ts`): misroutes, per-kind requirements, empty shells. The kind's
  // content-field vocabulary is the browser registry's, so the generic "title or fields" rule above stands in for it here.
  const gate = canvasAddKindProblem(kind, authored) ?? emptyShellProblem(kind, authored, []);
  if (gate) return refuse(gate, 'rejected_by_gate');
  const twin = args.allowDuplicateTitle === true
    ? undefined
    : canvasTitleTwin(kind, title, graph.objects.map((o) => ({ id: o.id, kind: o.kind, title: titleOf(o) })));
  if (twin) return refuse(`This board already holds ${kind} "${title}" (${twin.id}). Call canvas_objects_update on it, or pass allowDuplicateTitle for a second one.`, 'duplicate');
  const at = nextPosition(graph.objects);
  const n = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? value : undefined);
  const width = n(args.width), height = n(args.height);
  const object: CanvasBoardObject = {
    id: newId(),
    kind,
    canvasData: {
      x: n(args.x) ?? at.x, y: n(args.y) ?? at.y,
      width: width === undefined ? DEFAULT_SIZE.width : clamp(width, 240, 2_400),
      height: height === undefined ? DEFAULT_SIZE.height : clamp(height, 130, 1_800),
    },
    content: {
      ...fields, kind,
      ...(title ? { title } : {}), ...(text(args.subtitle, 240) ? { subtitle: text(args.subtitle, 240) } : {}), ...(text(args.status, 48) ? { status: text(args.status, 48) } : {}),
      [CANVAS_OBJECT_AUTHOR_FIELD]: { kind: 'agent', ref: author.ref, name: author.name },
    },
  };
  return { graph: { ...graph, objects: [...graph.objects, object] }, result: { ok: true, object: { id: object.id, kind, title: title ?? '' } } };
}

function update(graph: CanvasBoardGraph, args: Args): CanvasBoardToolOutcome {
  const target = graph.objects.find((o) => o.id === args.objectId);
  if (!target) return refuse('Object not found', 'not_found');
  const fields = canvasBoardAuthoredFields(args.fields);
  if (!fields) return refuse(`The fields exceed ${CANVAS_BOARD_FIELDS_MAX_BYTES} bytes of JSON.`);
  if (!Object.keys(fields).length) return refuse('No supported fields supplied.');
  const next = { ...target, content: { ...contentOf(target), ...fields } };
  return { graph: { ...graph, objects: graph.objects.map((o) => (o === target ? next : o)) }, result: { ok: true, objectId: target.id, updatedFields: Object.keys(fields) } };
}

function remove(graph: CanvasBoardGraph, args: Args): CanvasBoardToolOutcome {
  const target = graph.objects.find((o) => o.id === args.objectId);
  if (!target) return refuse('Object not found', 'not_found');
  const connections = graph.connections.filter((c) => c.sourceObjectId !== target.id && c.targetObjectId !== target.id);
  return {
    graph: { objects: graph.objects.filter((o) => o !== target), connections },
    result: { ok: true, objectId: target.id, removedConnections: graph.connections.length - connections.length },
  };
}

function arrange(graph: CanvasBoardGraph, args: Args): CanvasBoardToolOutcome {
  const wanted = Array.isArray(args.objectIds) ? new Set(args.objectIds.filter((id): id is string => typeof id === 'string')) : null;
  const movable = (o: CanvasBoardObject) => contentOf(o).hidden !== true && contentOf(o).placementLocked !== true && (!wanted || wanted.has(o.id));
  const targets = graph.objects.filter(movable);
  if (targets.length < 2) return refuse('At least two unlocked objects are required to arrange the canvas');
  const arrangement = args.arrangement === 'row' || args.arrangement === 'column' ? args.arrangement : 'grid';
  const gap = clamp(Number.isFinite(Number(args.gap)) && args.gap !== undefined ? Number(args.gap) : 48, 16, 320);
  const columns = arrangement === 'row' ? targets.length : arrangement === 'column' ? 1
    : clamp(Math.floor(Number(args.columns)) || Math.ceil(Math.sqrt(targets.length)), 1, targets.length);
  const origin = { x: Math.min(...targets.map((o) => placeOf(o).x)), y: Math.min(...targets.map((o) => placeOf(o).y)) };
  const moved = new Map<string, { x: number; y: number }>();
  let y = origin.y;
  for (let start = 0; start < targets.length; start += columns) {
    const row = targets.slice(start, start + columns);
    let x = origin.x;
    for (const o of row) { moved.set(o.id, { x, y }); x += placeOf(o).width + gap; }
    y += Math.max(...row.map((o) => placeOf(o).height)) + gap;
  }
  const objects = graph.objects.map((o) => {
    const at = moved.get(o.id);
    return at ? { ...o, canvasData: { ...(isRecord(o.canvasData) ? o.canvasData : {}), ...placeOf(o), ...at } } : o;
  });
  return { graph: { ...graph, objects }, result: { ok: true, arrangedObjects: targets.length, arrangement, gap } };
}

function connect(graph: CanvasBoardGraph, args: Args, newId: () => string): CanvasBoardToolOutcome {
  const has = (id: unknown) => graph.objects.some((o) => o.id === id);
  if (typeof args.sourceId !== 'string' || typeof args.targetId !== 'string' || !has(args.sourceId) || !has(args.targetId)) return refuse('Source or target object not found', 'not_found');
  const kind = isCreationConnectionKind(args.kind) ? args.kind : 'reference';
  const connection: CanvasBoardConnection = { id: newId(), sourceObjectId: args.sourceId, targetObjectId: args.targetId, kind, label: text(args.label, 120) ?? null };
  return { graph: { ...graph, connections: [...graph.connections, connection] }, result: { ok: true, connectionId: connection.id } };
}

function disconnect(graph: CanvasBoardGraph, args: Args): CanvasBoardToolOutcome {
  if (!graph.connections.some((c) => c.id === args.connectionId)) return refuse('Connection not found', 'not_found');
  return { graph: { ...graph, connections: graph.connections.filter((c) => c.id !== args.connectionId) }, result: { ok: true, connectionId: args.connectionId } };
}

function readBoard(graph: CanvasBoardGraph): CanvasBoardToolOutcome {
  return { unchanged: true, result: { ok: true, objects: graph.objects.map((o) => ({ ...summary(o), fields: contentOf(o) })), connections: graph.connections.map(edgeView) } };
}

function readObject(graph: CanvasBoardGraph, args: Args): CanvasBoardToolOutcome {
  const name = text(args.name, 160)?.toLowerCase();
  const found = graph.objects.find((o) => o.id === args.objectId) ?? (name ? graph.objects.find((o) => titleOf(o).toLowerCase() === name) : undefined);
  if (!found) return { unchanged: true, result: { ok: true, found: false, inventory: graph.objects.map(summary), message: 'No object matches that id or title; the inventory lists what is on the board.' } };
  return {
    unchanged: true,
    result: { ok: true, found: true, object: { ...summary(found), fields: contentOf(found) }, connections: graph.connections.filter((c) => c.sourceObjectId === found.id || c.targetObjectId === found.id).map(edgeView) },
  };
}

/**
 * Apply canvas tool `keyOrName` (a manifest key or its function name) to `graph`. Pure: the caller loads the graph,
 * persists `outcome.graph` when present, and returns `outcome.result` to the agent. A refusal is data, never a throw.
 */
export function applyCanvasBoardTool(
  graph: CanvasBoardGraph,
  keyOrName: string,
  rawArgs: unknown,
  author: CanvasBoardToolAuthor,
  newId: () => string = () => crypto.randomUUID(),
): CanvasBoardToolOutcome {
  const tool = canvasAgentToolOf(keyOrName);
  if (!tool) return refuse(`\`${keyOrName}\` is not a canvas tool.`, 'not_canvas_tool');
  const args: Args = isRecord(rawArgs) ? rawArgs : {};
  switch (tool.key) {
    case 'canvas.board.read': return readBoard(graph);
    case 'canvas.objects.read': return readObject(graph, args);
    case 'canvas.objects.add': return add(graph, args, author, newId);
    case 'canvas.objects.update': return update(graph, args);
    case 'canvas.objects.delete': return remove(graph, args);
    case 'canvas.objects.arrange': return arrange(graph, args);
    case 'canvas.objects.connect': return connect(graph, args, newId);
    case 'canvas.objects.disconnect': return disconnect(graph, args);
    default: return refuse(`\`${tool.key}\` needs an open canvas (its room generator runs in the browser); open the board and try again.`, 'unsupported');
  }
}
