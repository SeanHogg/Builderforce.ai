// @vitest-environment jsdom
/** regression: on a phone's header, the menu that holds where you are is opened with the keyboard, and the keyboard stands on its first place. */
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { WorldHeader } from '@builderforce/knowledge-graph-view';
import { installPhoneViewport, type PhoneViewportHandle } from '@/test/phoneViewport';
import { HostedProject } from './ProjectSwitcher';

let phone: PhoneViewportHandle;
beforeEach(() => {
  phone = installPhoneViewport(360);
  vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame'] });
});
afterEach(() => { vi.useRealTimers(); phone.restore(); });
const frames = (count: number) => act(() => { for (let i = 0; i < count; i += 1) vi.advanceTimersToNextFrame(); });

/** As on a page: the World draws the crumbs into the element the header gives it, and may do so later than the menu opens. */
function Header({ crumbs }: { crumbs: boolean }) {
  const [place, setPlace] = useState<HTMLElement | null>(null);
  return <>
    <WorldHeader project={<HostedProject title="Shop" />} place={<div ref={setPlace} />} />
    {place && crumbs && createPortal(<button type="button" data-crumb="world">World</button>, place)}
  </>;
}
const trigger = () => screen.getByRole('button', { name: /projectSwitcher/ });
const world = () => screen.getByTestId('agent-world-header-fold').querySelector('[data-crumb="world"]');
function openByKeyboard() {
  trigger().focus();
  // Enter on a button is a click of it.
  fireEvent.click(trigger());
}

it.each([true, false])('regression: the first crumb has the keyboard, and Escape gives it back to the button (crumbs there at once: %s)', (atOnce) => {
  const { rerender } = render(<Header crumbs={atOnce} />);
  openByKeyboard();
  frames(3);
  rerender(<Header crumbs />);
  frames(2);
  expect(world()).toHaveFocus();
  fireEvent.keyDown(world()!, { key: 'Escape' });
  expect(screen.queryByTestId('agent-world-header-fold')).toBeNull();
  expect(trigger()).toHaveFocus();
});
