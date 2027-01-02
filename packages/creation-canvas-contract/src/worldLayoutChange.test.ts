/** A step that says how the ground stood for whoever asks. */
import { describe, expect, it } from 'vitest';
import { DESIGN_LAYOUT, changedSince, patchedLayout, readWorldLayout, readWorldLayoutChange, type WorldLayout, type WorldLayoutPatch } from './worldLayout';

const TOWN = { x: 70, z: 20, w: 17.2, d: 11.8 }, LAMP = { kind: 'lamp', x: 1, z: 2 } as const;
const layout: WorldLayout = { things: { 'town:make': TOWN }, scenery: { 'pine:1': { off: true } }, decor: { 'd-1': LAMP } };

describe('a sent step', () => {
  it('regression: says what it expects, or nothing of it', () => {
    expect(readWorldLayoutChange({ decor: { 'd-1': null }, expected: { decor: { 'd-1': { ...LAMP, x: 1.001 } } } }))
      .toEqual({ patch: { decor: { 'd-1': null } }, expected: { decor: { 'd-1': LAMP } } });
    expect(readWorldLayoutChange({ decor: { 'd-1': null } })).toEqual({ patch: { decor: { 'd-1': null } }, expected: null });
  });

  it('regression: is none when any of it cannot be read', () => {
    expect(readWorldLayoutChange({ decor: { 'd-1': { kind: 'castle' } } })).toBeNull();
    expect(readWorldLayoutChange({ decor: {}, expected: { decor: { 'd-1': { kind: 'castle' } } } })).toBeNull();
    expect(readWorldLayoutChange({ decor: {}, expected: null })).toBeNull();
    expect(readWorldLayoutChange(null)).toBeNull();
  });
});

describe('what was changed since', () => {
  it('regression: is nothing while all of it stands as it was left, in whatever order its parts were stored', () => {
    const patch: WorldLayoutPatch = { things: { 'town:make': TOWN, 'town:run': null }, scenery: { 'pine:1': { off: true } }, decor: { 'd-1': { ...LAMP, x: 1.001 } } };
    expect(changedSince(layout, patch)).toBeNull();
    expect(changedSince(readWorldLayout({ ...layout, decor: { 'd-1': { z: 2, x: 1, kind: 'lamp' } } }), patch)).toBeNull();
    expect(changedSince(DESIGN_LAYOUT, {})).toBeNull();
  });

  it('regression: is the first thing that was moved, taken away or put there', () => {
    expect(changedSince(patchedLayout(layout, { decor: { 'd-1': { ...LAMP, x: 3 } } }), { decor: { 'd-1': LAMP } })).toBe('d-1');
    expect(changedSince(layout, { decor: { 'd-1': { ...LAMP, kind: 'pine' } } })).toBe('d-1');
    expect(changedSince(DESIGN_LAYOUT, { things: { 'town:make': TOWN } })).toBe('town:make');
    expect(changedSince(layout, { scenery: { 'pine:2': null, 'pine:1': null } })).toBe('pine:1');
  });
});
