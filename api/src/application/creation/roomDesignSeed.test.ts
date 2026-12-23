import { describe, expect, it } from 'vitest';
import { canvasRoomDesignFrom, isRoomDesignDocument, roomLayoutDesign } from '@builderforce/creation-canvas-contract';
import { roomDesignSeedObject } from './roomDesignSeed';

describe('roomDesignSeedObject', () => {
  it('is a room card the canvas, the World and Stage read the same way', () => {
    const design = roomLayoutDesign('kitchen');
    const card = roomDesignSeedObject(design, { id: 'room-1', title: '  Our kitchen ', now: new Date('2026-12-22T00:00:00Z') });
    expect(card).toMatchObject({ id: 'room-1', kind: 'room', resourceType: null, resourceId: null });
    expect(card.content).toEqual({
      kind: 'room', title: 'Our kitchen', status: 'Ready', roomLayout: 'kitchen', roomDesign: canvasRoomDesignFrom(design),
      activatedAt: '2026-12-22T00:00:00.000Z',
    });
  });

  it('names an untitled room by what it holds', () => {
    const card = roomDesignSeedObject(roomLayoutDesign('boardroom'), { id: 'r' });
    expect((card.content as { title: string }).title).toMatch(/^Room \(\d+\)$/);
  });

  it('reads the design through the contract reader only', () => {
    const raw = { floor: { width: 1e6 }, furniture: 'nope', extra: true };
    expect((roomDesignSeedObject(raw, { id: 'r' }).content as { roomDesign: unknown }).roomDesign).toEqual(canvasRoomDesignFrom(raw));
  });
});

describe('what counts as a room to seed', () => {
  it('regression: is the contract\'s ONE predicate — {} is not a room, so it never seeds a sale', () => {
    expect(isRoomDesignDocument({})).toBe(false);
    expect(isRoomDesignDocument(roomLayoutDesign('kitchen'))).toBe(true);
    for (const value of [null, undefined, 'x', 3, []]) expect(isRoomDesignDocument(value)).toBe(false);
  });
});
