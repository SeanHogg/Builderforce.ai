// @vitest-environment jsdom
/** `/create` asks for the World's files when its module runs, before anything is drawn, and for a session's only after them. */
import { render } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

const spies = vi.hoisted(() => ({ loaders: [] as unknown[], startEarly: vi.fn(), ready: vi.fn(), here: Promise.resolve(), loadBoard: vi.fn() }));
vi.mock('next/dynamic', () => ({ default: (load: unknown) => { spies.loaders.push(load); return () => null; } }));
vi.mock('@/components/creation-canvas/startEarly', () => ({ startEarly: spies.startEarly.mockReturnValue(spies.here) }));
vi.mock('@/components/creation-canvas/useSessionWorldReady', () => ({ useSessionWorldReady: spies.ready }));
vi.mock('@/components/canvas/LazyCanvasStage', () => ({ loadCanvasStage: spies.loadBoard }));
vi.mock('@/lib/ProjectScopeContext', () => ({ useOptionalProjectScope: () => null }));
vi.mock('./CanvasLibraryClient', () => ({ default: () => null }));

const { default: CanvasWorldClient } = await import('./CanvasWorldClient');

it('regression: the World is asked for before it is drawn, with the very loader it is drawn with', () => {
  expect(spies.startEarly).toHaveBeenCalledTimes(1);
  const load = spies.startEarly.mock.calls[0]![1] as unknown;
  expect(load).toBeTypeOf('function');
  expect(spies.loaders).toContain(load);
  expect(String(load)).toContain('WholeWorld');
});

it('regression: a session\'s World and its board wait for the World on show', () => {
  render(<CanvasWorldClient />);
  expect(spies.ready).toHaveBeenCalledWith(spies.here, spies.loadBoard);
  expect(spies.loadBoard).not.toHaveBeenCalled();
});
