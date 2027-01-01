// @vitest-environment jsdom
import { useState } from 'react';
import { useTranslations } from 'use-intl';
import { afterEach, expect, it, vi } from 'vitest';
import { act, cleanup, render } from '../visualization/reactHarness.test-util';

const post = vi.hoisted(() => vi.fn());
vi.mock('../bridge/vscodeBridge', () => ({ post }));

import { CanvasIntlProvider } from './CanvasIntlProvider';

const messages = { board: { title: 'Board' } };
afterEach(() => { cleanup(); post.mockClear(); });

it('regression: a screen drawn again keeps its translators, so a board does not place every object again', () => {
  const seen: unknown[] = [];
  let drawAgain = () => undefined as void;
  function Board() { seen.push(useTranslations('board')); return null; }
  function Screen() {
    const [, setCount] = useState(0);
    drawAgain = () => setCount((count) => count + 1);
    return <CanvasIntlProvider locale="en" messages={messages}><Board /></CanvasIntlProvider>;
  }
  render(<Screen />);
  act(() => drawAgain());
  expect(seen.length).toBeGreaterThan(1);
  expect(new Set(seen).size).toBe(1);
});

it('a text that is missing shows its key and is reported to the editor', () => {
  function Board() { return <p>{useTranslations('board')('gone' as never)}</p>; }
  const { container } = render(<CanvasIntlProvider locale="en" messages={messages}><Board /></CanvasIntlProvider>);
  expect(container.textContent).toBe('gone');
  expect(post).toHaveBeenCalledWith('canvas.i18nError', { message: expect.stringContaining('gone') });
});
