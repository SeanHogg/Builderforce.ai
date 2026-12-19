import { expect, it } from 'vitest';
import { clipText } from './clipText.js';

it('regression: a content budget adds an ellipsis only when normalized text exceeds the limit', () => {
  expect(clipText('  a   b  ', 3, 'content')).toBe('a b');
  expect(clipText('abcd', 3, 'content')).toBe('abc…');
  expect(clipText('abcd', 3)).toBe('ab…');
});
