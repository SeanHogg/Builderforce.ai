// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest';
import { bareKey } from './bareKey';

const stage = () => {
  const world = document.createElement('div');
  world.className = 'aw-stage';
  world.dataset.mode = 'walk';
  document.body.append(world);
  return world;
};
const key = () => bareKey(new KeyboardEvent('keydown', { key: '2' }));

afterEach(() => document.body.replaceChildren());

it('regression: a board kept hidden behind another does not hold the keyboard, though someone walked in it', () => {
  const world = stage();
  // As a browser answers for `visibility: hidden`: the box is there, so only asking for visibility by name says it is not seen.
  world.checkVisibility = (options) => !options?.visibilityProperty;
  expect(key()).toBe('2');
});

it('the World a person walks in holds it', () => {
  stage().checkVisibility = () => true;
  expect(key()).toBeNull();
});
