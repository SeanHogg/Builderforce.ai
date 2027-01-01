import { describe, expect, it } from 'vitest';
import { canvasRoomDesignFrom, roomLayoutDesign } from '@builderforce/creation-canvas-contract';
import { readOfficeFile } from './folderOffices';

const kitchen = canvasRoomDesignFrom(roomLayoutDesign('kitchen'));
const OWN = '/api/brain/uploads/t1/part.glb';
const piece = (id: string, more: object) => ({ id, position: [0, 0, 0], yaw: 0, scale: [1, 1, 1], ...more });
const model = (id: string, url: string) => piece(id, { kind: 'model', model: { url, format: 'glb', size: [1, 1, 1] } });
const withPieces = (...furniture: object[]) => ({ ...kitchen, schemaVersion: 3, furniture });

describe('an office read from a file', () => {
  it('regression: is the office that was saved', () => {
    expect(readOfficeFile(kitchen)).toEqual({ design: kitchen, dropped: 0 });
  });

  it('regression: keeps the account\'s own pictures and models only, and says how many were left out', () => {
    const read = readOfficeFile(withPieces(
      model('mine', OWN), model('theirs', 'https://files.example/part.glb'),
      piece('poster', { kind: 'poster', imageUrl: 'https://files.example/poster.png' }),
    ));
    if ('refused' in read) throw new Error(read.refused);
    expect(read.dropped).toBe(2);
    expect(read.design.furniture.map(({ id }) => id)).toEqual(['mine', 'poster']);
    expect(read.design.furniture[0]!.model?.url).toBe(OWN);
    expect(read.design.furniture[1]!.imageUrl).toBeUndefined();
  });

  it.each([['words', 'a room'], ['nothing', null], ['another file', { name: 'package' }]])('regression: is refused when it is no room: %s', (_what, content) => {
    expect(readOfficeFile(content)).toEqual({ refused: 'notARoom' });
  });

  it('regression: is refused, not cut down, when a newer version saved it', () => {
    expect(readOfficeFile({ ...kitchen, schemaVersion: 99 })).toEqual({ refused: 'newer' });
  });
});
