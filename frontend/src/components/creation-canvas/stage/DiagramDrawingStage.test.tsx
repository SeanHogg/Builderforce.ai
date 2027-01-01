// @vitest-environment jsdom
import { act, cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { useEffect, useState } from 'react';

/** The body draws its SVG a moment after it is mounted, as the diagram renderers do; "broken" never does. */
vi.mock('../bodies/LazyDiagramBody', () => ({
  DiagramBody: ({ data }: { data: { title: string } }) => {
    const [ready, setReady] = useState(false);
    useEffect(() => { const timer = setTimeout(() => setReady(true), 0); return () => clearTimeout(timer); }, []);
    return <div><svg className="icon" />{ready && data.title !== 'broken' && <svg role="img" viewBox="0 0 10 10"><text>{data.title}</text></svg>}</div>;
  },
}));

import { canvasObjectSvg } from '@/lib/renderedSvg';
import { DiagramDrawingStage } from './DiagramDrawingStage';

const diagram = (title: string) => ({ kind: 'diagram', title }) as never;
afterEach(() => { cleanup(); vi.useRealTimers(); });

it('regression: a diagram is taken as an SVG with no card of it on screen', async () => {
  const { container } = render(<DiagramDrawingStage />);
  let svg: string | null = null;
  act(() => { void canvasObjectSvg(diagram('Login flow')).then((drawn) => { svg = drawn; }); });
  await waitFor(() => expect(svg).toContain('Login flow'));
  expect(svg).toContain('xmlns="http://www.w3.org/2000/svg"');
  // Nothing of it stays behind.
  await waitFor(() => expect(container).toBeEmptyDOMElement());
});

it('says there is no drawing when its source cannot be drawn, and when no canvas is open', async () => {
  expect(await canvasObjectSvg(diagram('Login flow'))).toBeNull();
  vi.useFakeTimers();
  render(<DiagramDrawingStage />);
  let svg: string | null | undefined;
  act(() => { void canvasObjectSvg(diagram('broken')).then((drawn) => { svg = drawn; }); });
  await act(async () => { await vi.advanceTimersByTimeAsync(10_000); });
  expect(svg).toBeNull();
});

it('answers what it still owes when the canvas closes', async () => {
  const { unmount } = render(<DiagramDrawingStage />);
  let waiting!: Promise<string | null>;
  act(() => { waiting = canvasObjectSvg(diagram('broken')); });
  unmount();
  expect(await waiting).toBeNull();
});
