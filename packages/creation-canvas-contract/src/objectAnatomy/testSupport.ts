/** Fixtures and lookups the anatomy tests share. Imported by tests only. */
import { readObjectAnatomy, type ObjectAnatomyReading } from './registry.js';
import type { AnatomyConnection, AnatomyInput, AnatomyObject, ObjectPart } from './types.js';

export const objectOf = (kind: string, data: Record<string, unknown> = {}, id = 'it'): AnatomyObject =>
  ({ id, kind, title: `The ${kind}`, data: { kind, title: `The ${kind}`, ...data } });

export const connect = (fromId: string, toId: string, kind = 'reference'): AnatomyConnection => ({ fromId, toId, kind });

export const read = (
  object: AnatomyObject, options: { others?: AnatomyObject[]; connections?: AnatomyConnection[]; readings?: AnatomyInput['readings'] } = {},
): ObjectAnatomyReading => readObjectAnatomy({
  object, board: { objects: [object, ...(options.others ?? [])], connections: options.connections ?? [] },
  ...(options.readings ? { readings: options.readings } : {}),
});

export const allParts = (parts: readonly ObjectPart[]): ObjectPart[] => parts.flatMap((part) => [part, ...allParts(part.children ?? [])]);

export const partOf = (reading: ObjectAnatomyReading, id: string) => allParts(reading.parts).find((part) => part.id === id);

/** `rule → state`, in the order the checks were given. */
export const states = (reading: ObjectAnatomyReading) => Object.fromEntries(reading.checks.map(({ rule, state }) => [rule, state]));

export const hopOf = (reading: ObjectAnatomyReading, from: string, to: string) =>
  reading.flow.edges.find((edge) => edge.from === from && edge.to === to)?.measure;

/** What must hold for any reading of any kind. Each entry is a sentence about what is wrong, so a failure reads itself. */
export function faultsOf(reading: ObjectAnatomyReading): string[] {
  const ids = allParts(reading.parts).map(({ id }) => id);
  const known = new Set(ids);
  const nodes = new Set(reading.flow.nodes.map(({ id }) => id));
  const rules = reading.checks.map(({ rule }) => rule);
  return [
    ...(ids.length ? [] : ['has no parts']),
    ...(reading.checks.length ? [] : ['has no checks']),
    ...(known.size === ids.length ? [] : ['repeats a part id']),
    ...(new Set(rules).size === rules.length ? [] : ['repeats a rule id']),
    ...(nodes.size === reading.flow.nodes.length ? [] : ['repeats a flow node id']),
    ...reading.checks.filter(({ partId }) => partId && !known.has(partId)).map(({ rule, partId }) => `${rule} names a missing part ${partId}`),
    ...reading.flow.nodes.filter(({ partId }) => partId && !known.has(partId)).map(({ id, partId }) => `${id} names a missing part ${partId}`),
    ...reading.flow.edges.filter(({ from, to }) => !nodes.has(from) || !nodes.has(to)).map(({ from, to }) => `${from} → ${to} leaves the flow`),
  ];
}
