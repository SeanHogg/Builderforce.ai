import { describe, expect, it } from 'vitest';
import { boardHeaderChanges, type BoardHeaderPatch } from './boardHeaderPatch';

const AREA = { x: 1, y: 2, w: 30, h: 20, hue: 40 };
const NOON = '2027-01-02T12:00:00.000Z';
const changes = (patch: BoardHeaderPatch) => boardHeaderChanges(patch, () => new Date(NOON));

describe('boardHeaderChanges', () => {
  it('sets nothing for an empty patch, and leaves the role to the caller', () => {
    expect(Object.keys(changes({}))).toEqual([]);
    expect(Object.keys(changes({ role: 'viewer' }))).toEqual([]);
  });

  it('trims and bounds a name, ignores a blank one, and takes the name away for null', () => {
    expect(changes({ title: '  Budget ' })).toEqual({ title: 'Budget' });
    expect(changes({ title: 'x'.repeat(90) }).title).toHaveLength(80);
    expect(Object.keys(changes({ title: '   ' }))).toEqual([]);
    // The field is named, so the write clears it.
    expect(Object.keys(changes({ title: null }))).toEqual(['title']);
    expect(changes({ title: null }).title).toBeUndefined();
  });

  it('replaces the server\'s word on the folder with every move, and a blank folder is none', () => {
    const moved = changes({ folder: ` ${'f'.repeat(130)}` });
    expect(moved.folder).toBe('f'.repeat(120));
    expect(Object.keys(moved)).toEqual(['folder', 'serverFolder']);
    expect(moved.serverFolder).toBeUndefined();
    for (const folder of ['  ', null]) expect(changes({ folder }).folder).toBeNull();
  });

  it('sets the mode, the place and when a draft was put away; null takes the last two back', () => {
    expect(changes({ mode: 'chat', worldArea: AREA, putAway: true })).toEqual({ mode: 'chat', worldArea: AREA, putAway: NOON });
    expect(changes({ worldArea: null, putAway: false })).toEqual({ worldArea: null, putAway: null });
  });
});
