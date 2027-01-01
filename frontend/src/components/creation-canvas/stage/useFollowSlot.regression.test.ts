// @vitest-environment jsdom
import { cleanup, fireEvent, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { slotFollowStyle, slotFollowZIndex, useFollowSlot } from './useFollowSlot';

afterEach(() => { cleanup(); document.body.replaceChildren(); });

const attached = (parent: HTMLElement = document.body) => parent.appendChild(document.createElement('div'));

describe('slotFollowStyle', () => {
  it('lays an element over the rect, in the panel\'s layer by default', () => {
    expect(slotFollowStyle({ left: 1, top: 2, width: 3, height: 4 }))
      .toBe('position:fixed;z-index:8;display:flex;left:1px;top:2px;width:3px;height:4px;');
    expect(slotFollowStyle({ left: 1, top: 2, width: 3, height: 4 }, 10000))
      .toBe('position:fixed;z-index:10000;display:flex;left:1px;top:2px;width:3px;height:4px;');
  });
});

describe('regression: what is laid over the panel never covers the Brain, the composer, menus or dialogs', () => {
  it('regression: in the World panel it sits one above the World (z-index 7), under the Brain dock (17), composer (21), object picker (41) and modals (9999)', () => {
    const z = slotFollowZIndex(attached());
    expect(z).toBe(8);
    for (const over of [16, 17, 20, 21, 22, 41, 9998, 9999]) expect(z).toBeLessThan(over);
  });

  it('regression: only the panel\'s explicit Full screen (a modal dialog portalled to <body> at 9999) lifts it above that dialog', () => {
    const dialog = attached();
    dialog.setAttribute('aria-modal', 'true');
    expect(slotFollowZIndex(attached(dialog))).toBe(10000);
  });
});

describe('useFollowSlot', () => {
  it('regression: the element follows its slot, is hidden without one, and never changes its parent', () => {
    const park = attached(), element = attached(park), slot = attached();
    let left = 56;
    slot.getBoundingClientRect = () => ({ left, top: 120, width: 480, height: 600 }) as DOMRect;
    const { rerender } = renderHook(({ over }: { over: HTMLElement | null }) => useFollowSlot(element, over), { initialProps: { over: slot as HTMLElement | null } });
    expect([element.style.position, element.style.zIndex, element.style.left, element.style.width]).toEqual(['fixed', '8', '56px', '480px']);

    left = 90;
    fireEvent(window, new Event('resize'));
    expect(element.style.left).toBe('90px');

    rerender({ over: null });
    expect(element.style.display).toBe('none');
    rerender({ over: slot });
    expect(element.style.display).toBe('flex');
    expect(element.parentElement).toBe(park);
  });
});
