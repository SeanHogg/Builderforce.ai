import { expect, it } from 'vitest';
import { tokenize, tokenSet, tokenCounts } from './resumeLexicon';

it('regression: resume counts retain repeated skills and the set keeps their first-seen order', () => {
  const text = 'Python, SQL, Python';
  expect(tokenize(text)).toEqual(['python', 'sql', 'python']);
  expect(tokenSet(text)).toEqual(['python', 'sql']);
  expect([...tokenCounts(text)]).toEqual([['python', 2], ['sql', 1]]);
});
