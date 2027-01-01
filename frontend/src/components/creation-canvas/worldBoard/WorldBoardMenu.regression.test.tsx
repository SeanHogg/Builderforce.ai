// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useRef } from 'react';
import { createPortal } from 'react-dom';
import { afterEach, expect, it, vi } from 'vitest';

/* regression: the board's menu over the World stayed open whatever was pressed beside it. A slide-out one of its rows opened is still its own. */
vi.mock('../chrome/CanvasBoardExtras', () => ({ CanvasBoardExtras: () => null }));
vi.mock('../chrome/CanvasBoardMenu', () => ({
  CanvasBoardSheets: () => <><button type="button">row</button>{createPortal(<button type="button">in its slide-out</button>, document.body)}</>,
}));

import { CanvasTestValues } from '../testing/CanvasTestValues';
import { WorldBoardMenu } from './WorldBoardMenu';

const closeMoreMenu = vi.fn(), setTemplateOpen = vi.fn();
afterEach(() => { cleanup(); vi.clearAllMocks(); vi.useRealTimers(); });

function Menu() {
  const anchor = useRef<HTMLButtonElement>(null);
  return <><button type="button" ref={anchor}>Tools</button><button type="button">elsewhere</button><WorldBoardMenu anchorRef={anchor} /></>;
}
const open = () => render(<CanvasTestValues boardState={{ moreOpen: true, templateOpen: false, closeMoreMenu, setTemplateOpen } as never}><Menu /></CanvasTestValues>);

it('regression: a press beside it, and Escape, close the menu and its templates', () => {
  open();
  fireEvent.mouseDown(screen.getByText('elsewhere'));
  expect(closeMoreMenu).toHaveBeenCalledTimes(1);
  expect(setTemplateOpen).toHaveBeenCalledExactlyOnceWith(false);
  fireEvent.keyDown(document.body, { key: 'Escape' });
  expect(closeMoreMenu).toHaveBeenCalledTimes(2);
});

it('regression: a press in the menu, or in a slide-out it opened, leaves it open, and the next one beside it still closes it', () => {
  vi.useFakeTimers();
  open();
  for (const name of ['row', 'in its slide-out']) fireEvent.mouseDown(screen.getByText(name));
  expect(closeMoreMenu).not.toHaveBeenCalled();
  vi.runAllTimers();
  fireEvent.mouseDown(screen.getByText('elsewhere'));
  expect(closeMoreMenu).toHaveBeenCalledTimes(1);
});
