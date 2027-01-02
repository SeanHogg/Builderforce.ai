import { describe, expect, it } from 'vitest';
import { boardsOfChunk } from './chunkBoards';

const id = (n: number) => `${String(n).padStart(8, '0')}-0000-4000-8000-00000000000a`;
const event = (entityType: string, clientEntityId: string, boardId?: string) => ({ entityType, clientEntityId, payload: boardId === undefined ? null : { boardId } });

describe('the boards a chunk of a push changes', () => {
  it('regression: names every board once, and the records whose board only the store knows', () => {
    expect(boardsOfChunk(7, [
      event('canvas-object', id(10), id(2).toUpperCase()), event('canvas-board', id(1)), event('canvas-edge', id(11), id(2)), event('canvas-object', id(12)), event('ticket', id(13), id(3)),
    ])).toEqual({ tenantId: 7, boardIds: [id(2), id(1)], recordIds: [id(12)] });
  });

  it('asks for nothing where there is no order to keep', () => {
    expect(boardsOfChunk(7, [event('canvas-object', id(10), id(1)), event('canvas-edge', id(11), id(1))])).toBeNull();
    expect(boardsOfChunk(7, [event('canvas-object', id(10)), event('canvas-object', id(11))])).toBeNull();
    expect(boardsOfChunk(7, [event('ticket', id(10)), event('chat', id(11))])).toBeNull();
  });
});
