import { describe, expect, it } from 'vitest';
import { readRichBlock } from './richFormat';

describe('readRichBlock', () => {
  it('takes a block suffix, and the space before it, off the text', () => {
    expect(readRichBlock('Centred.  {align=center} ')).toEqual({ text: 'Centred.', align: 'center', marks: {} });
    expect(readRichBlock('text   {align=center}')).toEqual({ text: 'text', align: 'center', marks: {} });
    expect(readRichBlock('{align=right}')).toEqual({ text: '', align: 'right', marks: {} });
  });

  it('leaves text whose braces are not a block suffix as it is', () => {
    for (const text of ['A [stressed]{u}', 'A [stressed] {u}', 'returns {ok}', 'a {align=center} b', 'a  ', '']) {
      expect(readRichBlock(text)).toEqual({ text, marks: {} });
    }
  });

  /** Compared with prose of the same length: reading the run again from every space is thousands of times slower. */
  it.each([
    `a${' '.repeat(60_000)}b`,
    `a${' '.repeat(60_000)}{align=center}`,
    '{ '.repeat(30_000),
    '{} '.repeat(20_000),
  ])('regression: reads a long run of spaces or braces in time in line with its length (case %#)', (text) => {
    const time = (value: string): number => Math.min(...[1, 2, 3].map(() => {
      const started = performance.now();
      readRichBlock(value);
      return performance.now() - started;
    }));
    expect(time(text)).toBeLessThan(200 * Math.max(time('plain words '.repeat(5_000)), 1));
  });
});
