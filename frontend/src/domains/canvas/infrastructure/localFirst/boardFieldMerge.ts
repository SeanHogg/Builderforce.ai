/**
 * The field-level view of a board record's payload, and the three-way merge built on it.
 *
 * A stored record another writer changed is a CONFLICT only when it and this tab changed the same
 * FIELD to different values (`base -> mine` against `base -> theirs`). Two writers who touched
 * different fields - or a server that merely normalised what this tab pushed - are merged: the other
 * writer's fields stand and this tab's changed fields are applied on top, silently.
 *
 * The Brain (`chat`) object's mirror (transcript, trace, last answer) is not authored board content:
 * it never makes a conflict, and the writer that settled last wins (`canvasBrainMirror`).
 *
 * `flattenFields` is the one flattening of a payload; the conflict card's field listing
 * (`boardConflictView`) reads the same paths, so what the merge treats as a field and what the card
 * names as one cannot drift.
 */

import { BRAIN_MIRROR_FIELDS } from '@/lib/canvasBrainMirror';
import { samePayload } from './boardRecords';

/** The payload groups whose members are fields of their own (`content.title`, `canvasData.x`). */
const NESTED_GROUPS = ['content', 'canvasData', 'metadata', 'data'] as const;

const isPlainObject = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);

/** A payload as flat `path -> value` pairs: a plain-object group is split into `group.field`, everything else is one field. */
export function flattenFields(payload: unknown): Map<string, unknown> {
  const flat = new Map<string, unknown>();
  if (!isPlainObject(payload)) return flat;
  for (const [key, value] of Object.entries(payload)) {
    if ((NESTED_GROUPS as readonly string[]).includes(key) && isPlainObject(value)) {
      for (const [inner, innerValue] of Object.entries(value)) flat.set(`${key}.${inner}`, innerValue);
    } else {
      flat.set(key, value);
    }
  }
  return flat;
}

/** The paths of the live-turn mirror when the payload is a Brain (`chat`) object, else none. */
export function mirrorPathsOf(payload: unknown): ReadonlySet<string> {
  if (!isPlainObject(payload)) return new Set();
  const content = isPlainObject(payload.content) ? payload.content : undefined;
  const isBrain = payload.kind === 'chat' || content?.kind === 'chat';
  return new Set(isBrain ? BRAIN_MIRROR_FIELDS.map((field) => `content.${field}`) : []);
}

/** The paths whose value differs between two flattened payloads. */
function changedPaths(from: ReadonlyMap<string, unknown>, to: ReadonlyMap<string, unknown>): Set<string> {
  const changed = new Set<string>();
  for (const path of new Set([...from.keys(), ...to.keys()])) {
    if (!samePayload(from.get(path), to.get(path))) changed.add(path);
  }
  return changed;
}

/** Whether two paths are the same field or one contains the other (`content` against `content.title`). */
const related = (a: string, b: string): boolean => a === b || a.startsWith(`${b}.`) || b.startsWith(`${a}.`);

export type FieldMerge<T> = { conflict: false; payload: T } | { conflict: true; fields: string[] };

/**
 * `base` is what this tab last held, `mine` what it now proposes, `theirs` what is stored. Conflict
 * (with the paths that collide) when both sides changed the same field to different values; otherwise
 * the merged payload: `theirs` with every field this tab changed applied on top.
 */
export function mergeFields<T>(base: T, mine: T, theirs: T): FieldMerge<T> {
  const b = flattenFields(base);
  const m = flattenFields(mine);
  const t = flattenFields(theirs);
  const mirror = new Set([...mirrorPathsOf(mine), ...mirrorPathsOf(theirs)]);
  const mineChanged = changedPaths(b, m);
  const theirsChanged = changedPaths(b, t);
  const colliding = [...mineChanged].filter((path) => !mirror.has(path)
    && [...theirsChanged].some((other) => related(path, other) && !(path === other && samePayload(m.get(path), t.get(path)))));
  if (colliding.length) return { conflict: true, fields: colliding };
  return { conflict: false, payload: applyFields(theirs, m, mineChanged, mine) };
}

/**
 * `target` with each of `paths` set to (or, when `source` lacks it, removed in favour of) `source`'s
 * value. A group this tab removed whole (`mine` has no such key) that nobody else put anything into is
 * removed, not left as `{}`.
 */
function applyFields<T>(target: T, source: ReadonlyMap<string, unknown>, paths: ReadonlySet<string>, mine: T): T {
  const result: Record<string, unknown> = { ...(isPlainObject(target) ? target : {}) };
  const touched = new Set<string>();
  for (const path of paths) {
    const group = NESTED_GROUPS.find((name) => path.startsWith(`${name}.`));
    if (!group) {
      if (source.has(path)) result[path] = source.get(path);
      else delete result[path];
      continue;
    }
    const inner = path.slice(group.length + 1);
    const nested = { ...(isPlainObject(result[group]) ? (result[group] as Record<string, unknown>) : {}) };
    if (source.has(path)) nested[inner] = source.get(path);
    else delete nested[inner];
    result[group] = nested;
    touched.add(group);
  }
  for (const group of touched) {
    const left = result[group];
    if (isPlainObject(left) && Object.keys(left).length === 0 && isPlainObject(mine) && !(group in mine)) delete result[group];
  }
  return result as T;
}
