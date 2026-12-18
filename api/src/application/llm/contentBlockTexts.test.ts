import { describe, expect, it } from 'vitest';
import { contentBlockTexts } from './contentBlockTexts';

describe('contentBlockTexts', () => {
  it('reads a plain string as one block', () => {
    expect(contentBlockTexts('hello')).toEqual(['hello']);
  });

  it("reads each block's text, '' for a block without one", () => {
    expect(contentBlockTexts([{ type: 'text', text: 'a' }, { type: 'image' }, null, 'raw', { text: 'b' }])).toEqual(['a', '', '', '', 'b']);
  });

  it('gives no block for anything else', () => {
    expect(contentBlockTexts(undefined)).toEqual([]);
    expect(contentBlockTexts({ text: 'not an array' })).toEqual([]);
  });
});
