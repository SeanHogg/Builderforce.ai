import { describe, expect, it } from 'vitest';
import { CANVAS_BOARD } from './boardRecords';
import { sameServerValue } from './boardServerForm';

describe('a board folder in the server form', () => {
  it('regression: a move is a different value from the server\'s, and taking a board out of its folder is too', () => {
    const inQ4 = { title: 'T', folder: 'Q4' };
    expect(sameServerValue(CANVAS_BOARD, { title: 'T', folder: 'Plans' }, inQ4)).toBe(false);
    expect(sameServerValue(CANVAS_BOARD, { title: 'T', folder: null }, inQ4)).toBe(false);
    expect(sameServerValue(CANVAS_BOARD, { title: 'T' }, { title: 'T', folder: null })).toBe(true);
  });
});
