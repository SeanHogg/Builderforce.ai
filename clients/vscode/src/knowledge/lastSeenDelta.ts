/**
 * The last-seen file's DELTA form (AE-G077 Phase 4) — the ONE module that knows both on-disk shapes, so nothing else does.
 *
 *   `<key>.json`        the BASE: the whole record, exactly the form earlier builds wrote (a full file is still a valid file);
 *   `<key>.delta.jsonl` appended lines, each the change from the state before it: arrays by item (removed ids, added items,
 *                       and the new order only when it is not "kept items in their order, then the added ones"), other graph
 *                       fields whole when they changed. Each line names the BASE it applies to (its SHA-1).
 *
 * A reader takes the base and applies the lines whose base matches, in order, stopping at the first line that does not parse
 * (a torn append); a base rewritten by a compaction makes older lines not match, so they are ignored. A file written by an
 * older build has no delta file and reads as it always did. {@link overlayDeltas} is the whole read side.
 *
 * An array item's id is the hash of its JSON (a repeated item gets a `~n` suffix), so "changed" is "old id gone, new id added"
 * and no schema of the graph is assumed. Pure but for `node:crypto`; no `vscode`, so the graph worker may import it.
 */

import { createHash } from "node:crypto";
import type { KnowledgeGraph } from "@seanhogg/builderforce-memory/knowledge";
import type { KnowledgeScopeRow } from "./knowledgeProtocol";

export interface LastSeenShape {
  scopes: KnowledgeScopeRow[];
  rootId: string;
  graph: KnowledgeGraph;
}

/** Deltas are folded into a fresh base after this many lines, or once they outweigh half the base. */
export const COMPACT_AFTER_LINES = 24;
export const COMPACT_AFTER_FRACTION = 0.5;

export const sha1 = (text: string): string => createHash("sha1").update(text).digest("hex");
export const deltaFileFor = (baseFile: string): string => baseFile.replace(/\.json$/, ".delta.jsonl");

/** One appended line. */
interface DeltaLine {
  v: 1;
  /** SHA-1 of the base file's text this line applies to. */
  base: string;
  seq: number;
  rootId: string;
  scopes: KnowledgeScopeRow[];
  /** Graph fields (dot paths, e.g. `stats`, `outline.counts`) set whole. */
  atoms?: Record<string, unknown>;
  /** Graph fields that are gone. */
  drop?: string[];
  /** Array fields by dot path: removed ids, added `[id, item]` pairs, the full new id order when it is not the natural one. */
  arrays?: Record<string, { remove: string[]; add: Array<[string, unknown]>; order?: string[] }>;
}

/** What the last write left on disk, as ids and JSON texts: the writer's reference for the next delta. */
export interface DeltaState {
  baseSha: string;
  baseBytes: number;
  seq: number;
  deltaBytes: number;
  arrays: Map<string, string[]>;
  atoms: Map<string, string>;
  /** JSON of the record's `rootId` and `scopes` (every line carries them; a write that moves only these still appends one). */
  meta: string;
  /** The hash of each array item the writer has met, by reference: carried from one state to the next, so an item is hashed once. */
  idCache: WeakMap<object, string>;
}

type Fields = { arrays: Map<string, unknown[]>; atoms: Map<string, unknown> };

/** A graph's fields: arrays (top level, and one level into an object such as `outline`) and everything else as atoms. */
function fieldsOf(graph: KnowledgeGraph): Fields {
  const out: Fields = { arrays: new Map(), atoms: new Map() };
  for (const [key, value] of Object.entries(graph as unknown as Record<string, unknown>)) {
    if (value === undefined) continue;
    if (Array.isArray(value)) out.arrays.set(key, value);
    else if (value !== null && typeof value === "object") {
      for (const [sub, inner] of Object.entries(value as Record<string, unknown>)) {
        if (inner === undefined) continue;
        if (Array.isArray(inner)) out.arrays.set(`${key}.${sub}`, inner);
        else out.atoms.set(`${key}.${sub}`, inner);
      }
      // An object that held nothing still exists: keep the empty object as an atom so a rebuild restores it.
      if (Object.keys(value as object).length === 0) out.atoms.set(key, value);
    } else out.atoms.set(key, value);
  }
  return out;
}

/**
 * The ids of an array's items: the hash of each item's JSON; a repeat gets `~n`, so ids are unique within the array. `cache` (the
 * state's {@link DeltaState.idCache}) remembers an object item's hash by reference, so an item the next write meets again is not
 * serialised and hashed again; a built graph's items are not mutated after the build.
 */
export function idsOf(items: readonly unknown[], cache?: WeakMap<object, string>): string[] {
  const seen = new Map<string, number>();
  return items.map((item) => {
    const cacheable = cache !== undefined && item !== null && typeof item === "object";
    const held = cacheable ? cache.get(item as object) : undefined;
    const id = held ?? createHash("sha1").update(JSON.stringify(item) ?? "null").digest("base64").slice(0, 14);
    if (cacheable && held === undefined) cache.set(item as object, id);
    const n = seen.get(id) ?? 0;
    seen.set(id, n + 1);
    return n === 0 ? id : `${id}~${n}`;
  });
}

const metaOf = (record: LastSeenShape): string => JSON.stringify([record.rootId, record.scopes]);

/** The writer's reference state for a record just written as a base of `baseBytes` bytes and hash `baseSha`. */
export function stateOf(record: LastSeenShape, baseSha: string, baseBytes: number): DeltaState {
  const { arrays, atoms } = fieldsOf(record.graph);
  const idCache = new WeakMap<object, string>();
  return {
    baseSha, baseBytes, seq: 0, deltaBytes: 0, meta: metaOf(record), idCache,
    arrays: new Map([...arrays].map(([path, items]) => [path, idsOf(items, idCache)] as const)),
    atoms: new Map([...atoms].map(([path, value]) => [path, JSON.stringify(value)] as const)),
  };
}

/** The line that turns `state` into `record`, with the state after it; undefined when nothing moved (the file stays as it is). */
export function deltaBetween(state: DeltaState, record: LastSeenShape): { line: string; next: DeltaState } | undefined {
  const { arrays, atoms } = fieldsOf(record.graph);
  const line: DeltaLine = { v: 1, base: state.baseSha, seq: state.seq + 1, rootId: record.rootId, scopes: record.scopes };
  const nextArrays = new Map<string, string[]>();
  const arrayDeltas: NonNullable<DeltaLine["arrays"]> = {};
  const drop: string[] = [];
  for (const [path, items] of arrays) {
    const ids = idsOf(items, state.idCache);
    nextArrays.set(path, ids);
    const before = state.arrays.get(path) ?? [];
    const had = new Set(before);
    const has = new Set(ids);
    const remove = before.filter((id) => !has.has(id));
    const add: Array<[string, unknown]> = [];
    ids.forEach((id, i) => { if (!had.has(id)) add.push([id, items[i]]); });
    const natural = [...before.filter((id) => has.has(id)), ...add.map(([id]) => id)];
    const ordered = natural.length === ids.length && natural.every((id, i) => id === ids[i]);
    if (remove.length > 0 || add.length > 0 || !ordered || !state.arrays.has(path)) arrayDeltas[path] = { remove, add, ...(ordered ? {} : { order: ids }) };
  }
  for (const path of state.arrays.keys()) if (!arrays.has(path)) drop.push(path);
  const nextAtoms = new Map<string, string>();
  const atomDeltas: Record<string, unknown> = {};
  for (const [path, value] of atoms) {
    const json = JSON.stringify(value);
    nextAtoms.set(path, json);
    if (state.atoms.get(path) !== json) atomDeltas[path] = value;
  }
  for (const path of state.atoms.keys()) if (!atoms.has(path)) drop.push(path);
  if (Object.keys(arrayDeltas).length > 0) line.arrays = arrayDeltas;
  if (Object.keys(atomDeltas).length > 0) line.atoms = atomDeltas;
  if (drop.length > 0) line.drop = drop;
  if (state.meta === metaOf(record) && !line.arrays && !line.atoms && !line.drop) return undefined;
  const text = `${JSON.stringify(line)}\n`;
  return { line: text, next: { ...state, seq: line.seq, deltaBytes: state.deltaBytes + Buffer.byteLength(text), arrays: nextArrays, atoms: nextAtoms, meta: metaOf(record) } };
}

/** Whether the state's deltas are due to be folded into a fresh base. */
export const dueForCompaction = (state: DeltaState, nextLineBytes: number): boolean =>
  state.seq + 1 >= COMPACT_AFTER_LINES || state.deltaBytes + nextLineBytes > state.baseBytes * COMPACT_AFTER_FRACTION;

function setPath(root: Record<string, unknown>, path: string, value: unknown): void {
  const [head, sub] = path.split(".") as [string, string | undefined];
  if (sub === undefined) { root[head] = value; return; }
  const holder = root[head];
  const target = holder !== null && typeof holder === "object" && !Array.isArray(holder) ? { ...(holder as Record<string, unknown>) } : {};
  target[sub] = value;
  root[head] = target;
}

function dropPath(root: Record<string, unknown>, path: string): void {
  const [head, sub] = path.split(".") as [string, string | undefined];
  if (sub === undefined) { delete root[head]; return; }
  const holder = root[head];
  if (holder !== null && typeof holder === "object" && !Array.isArray(holder)) {
    const copy = { ...(holder as Record<string, unknown>) };
    delete copy[sub];
    root[head] = copy;
  }
}

const getPath = (root: Record<string, unknown>, path: string): unknown => {
  const [head, sub] = path.split(".") as [string, string | undefined];
  const value = root[head];
  return sub === undefined ? value : value !== null && typeof value === "object" ? (value as Record<string, unknown>)[sub] : undefined;
};

/**
 * The record a base plus its delta lines read as. `baseText` is the base file's text (its SHA-1 is what lines name), `base` its
 * parse. Lines of another base, and everything from the first line that does not parse, are ignored. No lines ⇒ `base` itself.
 */
export function overlayDeltas(base: LastSeenShape, baseText: string, deltaText: string | undefined): LastSeenShape {
  if (!deltaText) return base;
  const baseSha = sha1(baseText);
  const graph = { ...(base.graph as unknown as Record<string, unknown>) };
  const held = new Map<string, Map<string, unknown>>();
  const order = new Map<string, string[]>();
  let rootId = base.rootId;
  let scopes = base.scopes;
  let applied = 0;
  const load = (path: string): Map<string, unknown> => {
    let items = held.get(path);
    if (!items) {
      const array = getPath(graph, path);
      const list = Array.isArray(array) ? array : [];
      const ids = idsOf(list);
      items = new Map(ids.map((id, i) => [id, list[i]] as const));
      held.set(path, items);
      order.set(path, ids);
    }
    return items;
  };
  for (const raw of deltaText.split("\n")) {
    if (raw === "") continue;
    let line: DeltaLine;
    try { line = JSON.parse(raw) as DeltaLine; } catch { break; }
    if (line.v !== 1 || line.base !== baseSha) continue;
    applied += 1;
    rootId = line.rootId;
    scopes = line.scopes;
    for (const [path, value] of Object.entries(line.atoms ?? {})) setPath(graph, path, value);
    for (const path of line.drop ?? []) { dropPath(graph, path); held.delete(path); order.delete(path); }
    for (const [path, change] of Object.entries(line.arrays ?? {})) {
      const items = load(path);
      for (const id of change.remove) items.delete(id);
      const kept = (order.get(path) ?? []).filter((id) => items.has(id));
      for (const [id, item] of change.add) { items.set(id, item); kept.push(id); }
      order.set(path, change.order ?? kept);
    }
  }
  for (const [path, items] of held) setPath(graph, path, (order.get(path) ?? []).map((id) => items.get(id)));
  return { rootId, scopes, graph: graph as unknown as KnowledgeGraph };
}
