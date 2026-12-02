import { describe, expect, it } from 'vitest';
import { entryObjectDecision } from './useCanvasEntryObject';

const entry = { kind: 'video', surface: 'timeline' } as const;

describe('entryObjectDecision', () => {
  it('does nothing when the lens names no entry object', () => {
    expect(entryObjectDecision({ entry: null, boardLoaded: true, canEdit: true, existingId: null })).toEqual({ open: null, create: false });
  });
  it('waits for the loaded board', () => {
    expect(entryObjectDecision({ entry, boardLoaded: false, canEdit: true, existingId: 'v1' })).toEqual({ open: null, create: false });
  });
  it('opens an existing object', () => {
    expect(entryObjectDecision({ entry, boardLoaded: true, canEdit: false, existingId: 'v1' })).toEqual({ open: 'v1', create: false });
  });
  it('creates one when there is none and the viewer may edit', () => {
    expect(entryObjectDecision({ entry, boardLoaded: true, canEdit: true, existingId: null })).toEqual({ open: null, create: true });
  });
  it('leaves a viewer on the board when there is none', () => {
    expect(entryObjectDecision({ entry, boardLoaded: true, canEdit: false, existingId: null })).toEqual({ open: null, create: false });
  });
});
