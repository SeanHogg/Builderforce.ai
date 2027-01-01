import { expect, it } from 'vitest';
import { holdsPrivateData } from './index.js';

it.each([
  ['public', false], ['internal', false], ['confidential', true], ['restricted', true],
])('a %s column makes the object private: %s', (classification, expected) => {
  expect(holdsPrivateData({ title: 'People', classifications: [{ column: 'city', classification: 'public' }, { column: 'value', classification }] })).toBe(expected);
});

it('an object nobody classified is not private', () => {
  expect(holdsPrivateData({ title: 'Plan' })).toBe(false);
  expect(holdsPrivateData({ classifications: 'restricted' })).toBe(false);
});
