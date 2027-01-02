// @vitest-environment jsdom
/** The shell's ONE World: who it belongs to, how long it is held for the next one, and where its element stands. */
import { describe, expect, it, vi } from 'vitest';
import { createWorldStage } from './worldStage';

const world = (name: string) => <p>{name}</p>;
const box = () => ({ onDrop: vi.fn() });

describe('whose World it is', () => {
  it('is the one of who is on show now, and one who has gone cannot take it from them', () => {
    const stage = createWorldStage(), a = {}, b = {}, first = world('a'), second = world('b');
    stage.keep(true);
    stage.show(a, first);
    stage.show(b, second);
    stage.leave(a, world('held a'));
    expect(stage.now().world).toBe(second);
  });

  it('is held for the next one while the route shows the World, and lent to nobody', () => {
    const stage = createWorldStage(), a = {}, held = world('held');
    stage.keep(true);
    stage.show(a, world('a'));
    stage.leave(a, held);
    expect(stage.now().world).toBe(held);
    stage.letGo();
    expect(stage.now().world).toBeNull();
  });

  it('regression: says while it is held, and no longer once the next one is on show or it is let go', () => {
    const stage = createWorldStage(), a = {}, b = {};
    stage.keep(true);
    stage.show(a, world('a'));
    expect(stage.now().held).toBe(false);
    stage.leave(a, world('held'));
    expect(stage.now().held).toBe(true);
    stage.show(b, world('b'));
    expect(stage.now().held).toBe(false);
    stage.leave(b, world('held'));
    stage.letGo();
    expect(stage.now().held).toBe(false);
  });

  it('is not held where the route does not show it', () => {
    const stage = createWorldStage(), a = {};
    stage.show(a, world('a'));
    stage.leave(a, world('held'));
    expect(stage.now().world).toBeNull();
    stage.keep(true);
    stage.show(a, world('a'));
    stage.leave(a, world('held'));
    stage.keep(false);
    expect(stage.now().world).toBeNull();
  });

  it('stays with who is on show when a held one is let go', () => {
    const stage = createWorldStage(), own = world('a');
    stage.show({}, own);
    stage.letGo();
    stage.keep(false);
    expect(stage.now().world).toBe(own);
  });

  it('tells who listens, until they stop', () => {
    const stage = createWorldStage(), heard = vi.fn(), stop = stage.subscribe(heard);
    stage.show({}, world('a'));
    expect(heard).toHaveBeenCalledTimes(1);
    stop();
    stage.show({}, world('b'));
    expect(heard).toHaveBeenCalledTimes(1);
  });
});

describe('where its element stands', () => {
  it('is one element: in the place of who is on show, else in its base', () => {
    const stage = createWorldStage(), base = document.createElement('div'), here = document.createElement('div'), there = document.createElement('div');
    const element = stage.element();
    stage.setBase(base);
    expect(element.parentNode).toBe(base);
    const leaveHere = stage.place(here);
    expect(element.parentNode).toBe(here);
    const leaveThere = stage.place(there);
    leaveHere();
    expect(element.parentNode).toBe(there);
    leaveThere();
    expect(element.parentNode).toBe(base);
    expect(stage.element()).toBe(element);
  });

  it('goes with its base, and a base that changes does not take it out of a place', () => {
    const stage = createWorldStage(), base = document.createElement('div'), next = document.createElement('div'), here = document.createElement('div');
    stage.setBase(base);
    stage.setBase(null);
    expect(stage.element().parentNode).toBeNull();
    const leave = stage.place(here);
    stage.setBase(next);
    expect(stage.element().parentNode).toBe(here);
    leave();
    expect(stage.element().parentNode).toBe(next);
  });
});

it('the box is the last board\'s, and one that has gone does not take it from the next', () => {
  const stage = createWorldStage(), first = box(), second = box();
  const undoFirst = stage.setBox(first), undoSecond = stage.setBox(second);
  undoFirst();
  expect(stage.now().box).toBe(second);
  undoSecond();
  expect(stage.now().box).toBeNull();
});
