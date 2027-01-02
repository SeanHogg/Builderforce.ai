/** The early load of a session's World is the load the session itself makes. */
import { expect, it, vi } from 'vitest';

const made = vi.hoisted(() => ({ loaders: [] as unknown[], opened: vi.fn() }));
vi.mock('next/dynamic', () => ({ default: (loader: unknown) => { made.loaders.push(loader); return () => null; } }));
vi.mock('./CanvasWorldSurface', () => { made.opened(); return { CanvasWorldSurface: () => 'the World' }; });

const { loadCanvasWorldSurface } = await import('./canvasLazyPanels');

it('regression: loads the World ahead with the loader its surface is made with, and not before it is asked', async () => {
  expect(made.opened).not.toHaveBeenCalled();
  const World = await loadCanvasWorldSurface();
  expect(made.opened).toHaveBeenCalledTimes(1);
  const own = await Promise.all(made.loaders
    .filter((loader) => String(loader).includes('CanvasWorldSurface'))
    .map((loader) => (loader as () => Promise<unknown>)()));
  expect(own).toEqual([World]);
});
