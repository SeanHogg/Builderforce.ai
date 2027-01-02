import { expect, it } from 'vitest';
import { readBoardEntry } from './boardEntry';

const read = (query: string) => readBoardEntry(new URLSearchParams(query), null);

it('reads everything a board\'s address can ask for', () => {
  expect(read('focus=mail&share=1&present=1&prompt=Go&compare=1&model=a&model=b')).toEqual({
    focusId: 'mail', surface: null, starter: undefined, reading: undefined, prompt: 'Go', shareOpen: true, present: true, modelComparisonIds: ['a', 'b'],
  });
  expect(read('')).toMatchObject({ focusId: null, surface: null, shareOpen: false, present: false, modelComparisonIds: [] });
});

it('regression: a surface the address does not name is the one of who reads it', () => {
  expect(readBoardEntry(new URLSearchParams(), 'room').surface).toBe('room');
  expect(read('surface=graph').surface).toBeNull();
  expect(read('surface=app&starter=designer')).toMatchObject({ surface: 'app', starter: 'designer' });
  expect(read('build=1').surface).toBe('app');
  // The timeline is a video's: without one there is nothing to show in it.
  expect([read('surface=timeline').surface, read('surface=timeline&focus=v').surface]).toEqual([null, 'timeline']);
});
