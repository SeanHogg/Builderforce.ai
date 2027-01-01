// @vitest-environment jsdom
/** Who else is at work, as the World is told: whose pointer counts, where it lands on the ground, their name and their colour. */
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { boardToGround } from '@builderforce/knowledge-graph-view';
import { presenceColor, presenceColorIndex } from '@/lib/canvas/presenceColor';
import { objectPlaceId } from '@/lib/canvas/worldPlaceIds';
import { CanvasTestValues } from '../testing/CanvasTestValues';
import { createPeopleStore, peopleAtWork, WorldPeopleFeed, type PeopleStore, type WorkingMember } from './WorldPeopleFeed';

afterEach(cleanup);

const member = (userId: string, over: Partial<WorkingMember> = {}): WorkingMember => ({ userId, displayName: userId, cursor: { x: 10, y: 20 }, ...over });
const atWork = (members: WorkingMember[], self: string | null = 'me') => peopleAtWork(members, self, (one) => one.displayName ?? '', () => 'red');

describe('who is shown at work', () => {
  it('regression: the reader\'s own pointer is never drawn', () => {
    expect(atWork([member('me'), member('maya')]).map(({ id }) => id)).toEqual(['maya']);
  });

  it('regression: a pointer without coordinates is no pointer, not one at the origin', () => {
    expect(atWork([member('a', { cursor: null }), member('b', { cursor: {} }), member('c', { cursor: { x: 4 } }), member('d', { cursor: undefined })])).toEqual([]);
  });

  it('the origin is a real position, and every position is the board\'s, put on the ground', () => {
    expect(atWork([member('maya', { cursor: { x: 0, y: 0 } }), member('reeve', { cursor: { x: 300, y: -40 } })]).map(({ at }) => at))
      .toEqual([boardToGround({ x: 0, y: 0 }), boardToGround({ x: 300, y: -40 })]);
  });

  it('somebody with a selection and no pointer still counts, for the ring round what they selected', () => {
    expect(atWork([member('maya', { cursor: null, selection: ['card'] })])).toEqual([{ id: 'maya', name: 'maya', colour: 'red', at: null, selected: [objectPlaceId('card')] }]);
  });
});

describe('presenceColor', () => {
  it('is one of the four presence tokens, and the same for the same person every time', () => {
    expect(presenceColor('maya')).toBe(presenceColor('maya'));
    expect(presenceColor('maya')).toMatch(/^var\(--canvas-presence-[1-4]\)$/);
  });

  it('spreads people over the palette', () => {
    expect(new Set(['maya', 'reeve', 'cass', 'wren', 'sean', 'ada'].map(presenceColorIndex)).size).toBeGreaterThan(1);
  });
});

describe('the World\'s people store', () => {
  it('tells nobody while there is nobody, and tells once more when the last person leaves', () => {
    const store = createPeopleStore(), told = vi.fn();
    const stop = store.subscribe(told);
    store.publish([]);
    expect(told).not.toHaveBeenCalled();
    store.publish(atWork([member('maya')]));
    store.publish([]);
    expect(told).toHaveBeenCalledTimes(2);
    expect(store.read()).toEqual([]);
    stop();
    store.publish(atWork([member('maya')]));
    expect(told).toHaveBeenCalledTimes(2);
  });
});

describe('WorldPeopleFeed', () => {
  function feed(liveMembers: WorkingMember[]): PeopleStore {
    const store = createPeopleStore(), shell = document.createElement('div');
    for (const slot of [1, 2, 3, 4]) shell.style.setProperty(`--canvas-presence-${slot}`, `rgb(${slot}, 0, 0)`);
    render(
      <CanvasTestValues boardState={{ shellRef: { current: shell } } as never} runtime={{ liveMembers, presenceSelfId: 'me' } as never}>
        <WorldPeopleFeed store={store} />
      </CanvasTestValues>,
    );
    return store;
  }

  it('names a person by the roster, falls back for one it cannot name, and says who is typing', () => {
    const names = feed([member('maya', { displayName: 'Maya' }), member('x', { displayName: null }), member('reeve', { displayName: 'Reeve', typing: true })]).read().map(({ name }) => name);
    expect(names).toEqual(['Maya', 'creationCanvas.collaborator', 'Reeve creationCanvas.cursorTyping']);
  });

  it('regression: a person\'s colour is theirs, resolved, and does not change when somebody before them leaves', () => {
    const colourOfMaya = (members: WorkingMember[]) => feed(members).read().find(({ id }) => id === 'maya')!.colour;
    const colour = colourOfMaya([member('reeve'), member('cass'), member('maya')]);
    expect(colour).toBe(`rgb(${presenceColorIndex('maya') + 1}, 0, 0)`);
    expect(colourOfMaya([member('maya')])).toBe(colour);
  });
});
