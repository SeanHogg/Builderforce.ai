import { describe, expect, it } from 'vitest';
import { objectsKeepingSystemNames, systemNamesAfterDelete } from './systemNames.js';

/** `a-b b-c` and the names on the objects, e.g. `{ b: 'Orders' }`. */
const board = (ids: string, links: string, names: Record<string, string>) => ({
  ids: [...ids],
  links: links.split(' ').filter(Boolean).map((link) => ({ from: link[0]!, to: link[2]! })),
  nameOf: (id: string) => names[id],
});
const after = (before: ReturnType<typeof board>, deleted: string, held = '') => Object.fromEntries(systemNamesAfterDelete(before, new Set(deleted), new Set(held)));

describe('regression: a System keeps its name when the object that carries it is deleted', () => {
  const chain = board('dcba', 'a-b b-c c-d', { a: 'Orders' });

  it('hands it to the remaining object with the lowest id, in whatever order they stand', () => {
    expect(after(chain, 'a')).toEqual({ b: 'Orders' });
  });

  it('with several deleted, the carrier among them', () => {
    expect(after(chain, 'ab')).toEqual({ c: 'Orders' });
    expect(after(chain, 'abc')).toEqual({ d: 'Orders' });
  });

  it('split by the delete, the part with the lowest id keeps it', () => {
    expect(after(board('abcde', 'c-b c-a c-d d-e', { c: 'Orders' }), 'c')).toEqual({ a: 'Orders' });
    expect(after(board('abcde', 'c-d d-e c-b c-a', { c: 'Orders' }), 'ca')).toEqual({ b: 'Orders' });
  });

  it('passes over an object somebody else holds, and stays in the same part while it can', () => {
    expect(after(chain, 'a', 'b')).toEqual({ c: 'Orders' });
    // {a, d} and {b, e}: `a` is held, `d` is in its part.
    const split = board('abcde', 'c-a a-d c-b b-e', { c: 'Orders' });
    expect(after(split, 'c', 'a')).toEqual({ d: 'Orders' });
    expect(after(split, 'c', 'ad')).toEqual({ b: 'Orders' });
    expect(after(split, 'c', 'abde')).toEqual({});
  });

  it('hands over nothing when the carrier stays, when nobody named it, and when the whole System goes', () => {
    expect(after(chain, 'bc')).toEqual({});
    expect(after(board('abc', 'a-b b-c', {}), 'a')).toEqual({});
    expect(after(chain, 'abcd')).toEqual({});
  });

  it('merged, the name in use is the one handed over, and the other stays on its object', () => {
    const merged = board('abcd', 'a-b b-c c-d', { b: 'Orders', d: 'Billing' });
    expect(after(merged, 'b')).toEqual({ a: 'Orders' });
    expect(after(merged, 'd')).toEqual({});
  });
});

it('regression: an object that has a System name of its own keeps it, and nothing is handed over', () => {
  const merged = board('abcd', 'a-b b-c c-d', { a: 'Orders', b: 'Billing' });
  expect(after(merged, 'a')).toEqual({});
  // Held by somebody else, it is passed over like any other.
  expect(after(merged, 'a', 'b')).toEqual({ c: 'Orders' });
});

it('regression: a stored board keeps the rest of each object, and the very same objects when no name is handed over', () => {
  const object = (id: string, systemName?: string) => ({ id, kind: 'note', content: { title: id, ...(systemName && { systemName }) } });
  const objects = [object('a', 'Orders'), object('b'), object('c')];
  const connections = [{ sourceObjectId: 'a', targetObjectId: 'b' }, { sourceObjectId: 'b', targetObjectId: 'c' }];
  const left = objects.slice(1);
  expect(objectsKeepingSystemNames({ objects, connections }, left)).toEqual([object('b', 'Orders'), object('c')]);
  expect(objectsKeepingSystemNames({ objects, connections }, left, new Set(['b']))).toEqual([object('b'), object('c', 'Orders')]);
  const without = objects.slice(0, 2);
  expect(objectsKeepingSystemNames({ objects, connections }, without)).toBe(without);
});
