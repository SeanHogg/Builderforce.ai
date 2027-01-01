import { describe, expect, it } from 'vitest';
import { CANVAS_BOARD } from './boardRecords';
import { UNNAMED_SESSION } from '@builderforce/creation-canvas-contract';
import { sameServerValue, withServerBoardFields } from './boardServerForm';

describe('a board folder in the server form', () => {
  it('regression: a move is a different value from the server\'s, and taking a board out of its folder is too', () => {
    const inQ4 = { title: 'T', folder: 'Q4' };
    expect(sameServerValue(CANVAS_BOARD, { title: 'T', folder: 'Plans' }, inQ4)).toBe(false);
    expect(sameServerValue(CANVAS_BOARD, { title: 'T', folder: null }, inQ4)).toBe(false);
    expect(sameServerValue(CANVAS_BOARD, { title: 'T' }, { title: 'T', folder: null })).toBe(true);
  });
});

describe('a board nobody named in the server form', () => {
  it('regression: no name, an empty one and the default name are one value, and a given name is another', () => {
    for (const title of ['', UNNAMED_SESSION, 'Untitled board']) expect(sameServerValue(CANVAS_BOARD, {}, { title, mode: 'chat' })).toBe(true);
    expect(sameServerValue(CANVAS_BOARD, {}, { title: 'Budget', mode: 'chat' })).toBe(false);
  });

  it('regression: taking the workspace\'s value of one clears the name here, and keeps the rest', () => {
    const local = { title: 'Mine', role: 'owner' as const };
    expect(withServerBoardFields(local, { title: '', mode: 'work' })).toEqual({ role: 'owner', mode: 'work' });
    expect(withServerBoardFields(local, { title: UNNAMED_SESSION })).toEqual({ role: 'owner' });
  });
});
