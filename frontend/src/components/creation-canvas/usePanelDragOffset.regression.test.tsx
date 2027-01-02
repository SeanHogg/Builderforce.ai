// @vitest-environment jsdom
/** regression: an offset remembered from a wide screen was applied as it was, and put the prompt half off the edge of a narrow one. */
import { act, fireEvent, render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { clampOffset, usePanelDragOffset } from './usePanelDragOffset';

const reported = vi.hoisted(() => vi.fn());
vi.mock('@/lib/reportError', () => ({ recordedFailure: () => reported }));

const KEY = 'builderforce:create:panelOffset:2:composer', OLD = 'builderforce:create:panelOffset:';
const room = { left: 0, top: 0, right: 1000, bottom: 800 }, card = { left: 200, top: 700, right: 800, bottom: 760 };
const rect = (box: typeof room) => ({ ...box, x: box.left, y: box.top, width: box.right - box.left, height: box.bottom - box.top, toJSON: () => ({}) });

function Card({ enabled = true }: { enabled?: boolean }) {
  const drag = usePanelDragOffset('composer', enabled);
  return <div data-canvas-shell=""><div data-testid="card" ref={(node) => { drag.elementRef.current = node; }} style={drag.style}><button type="button" {...drag.handleProps}>move</button></div></div>;
}

let shell = room;
beforeEach(() => {
  localStorage.clear();
  shell = room;
  // jsdom lays nothing out: the card stands at `card`, moved by what is applied to it.
  vi.spyOn(HTMLElement.prototype, 'offsetParent', 'get').mockImplementation(function parent(this: HTMLElement) { return this.parentElement; });
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function box(this: HTMLElement) {
    if (this.dataset.testid !== 'card') return rect(shell);
    const [x = 0, y = 0] = (this.style.translate || '0px 0px').split(' ').map(Number.parseFloat);
    return rect({ left: card.left + x, top: card.top + y, right: card.right + x, bottom: card.bottom + y });
  });
});
afterEach(() => vi.restoreAllMocks());

it('regression: what is applied keeps the card inside the room', () => {
  expect(clampOffset({ x: -220, y: -41 }, card, room)).toEqual({ x: -200, y: -41 });
  expect(clampOffset({ x: 900, y: 900 }, card, room)).toEqual({ x: 200, y: 40 });
  expect(clampOffset({ x: -72, y: 0 }, card, { ...room, right: 360 })).toEqual({ x: 0, y: 0 });
});

it('regression: a remembered offset is brought inside the room on load, and what was wanted is kept', () => {
  localStorage.setItem(KEY, JSON.stringify({ x: -500, y: -40 }));
  const { getByTestId } = render(<Card />);
  expect(getByTestId('card').style.translate || '').toBe('-200px -40px');
  expect(JSON.parse(localStorage.getItem(KEY)!)).toEqual({ x: -500, y: -40 });
});

it('regression: a chat that docks leaves less room, and the card goes with it', async () => {
  localStorage.setItem(KEY, JSON.stringify({ x: 200, y: 0 }));
  const { getByTestId } = render(<Card />);
  expect(getByTestId('card').style.translate || '').toBe('200px 0px');
  const frame = getByTestId('card').parentElement!;
  await act(async () => { frame.style.setProperty('--brain-dock-right', '150px'); await Promise.resolve(); });
  expect(getByTestId('card').style.translate || '').toBe('50px 0px');
});

it('regression: offsets of the older layout are removed and move nothing', () => {
  localStorage.setItem(`${OLD}composer`, JSON.stringify({ x: -220, y: -41 }));
  localStorage.setItem(`${OLD}commandBar`, JSON.stringify({ x: -72, y: -32 }));
  const { getByTestId } = render(<Card />);
  expect(getByTestId('card').style.translate || '').toBe('');
  expect(Object.keys(localStorage)).toEqual([]);
});

it('regression: an offset that cannot be kept is reported, and the card still moves', async () => {
  const failure = new Error('full');
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw failure; });
  const { getByTestId, getByRole } = render(<Card />);
  fireEvent.keyDown(getByRole('button'), { key: 'ArrowRight' });
  expect(getByTestId('card').style.translate).toBe('16px 0px');
  await waitFor(() => expect(reported.mock.calls).toEqual([[failure]]));
});

it('regression: where it is not to be moved (a phone, the World) it stands where its CSS puts it', () => {
  localStorage.setItem(KEY, JSON.stringify({ x: 100, y: 0 }));
  const { getByTestId } = render(<Card enabled={false} />);
  expect(getByTestId('card').style.translate || '').toBe('');
});
