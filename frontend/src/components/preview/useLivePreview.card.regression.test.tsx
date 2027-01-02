/** Whose card a preview's run is, while the board changes which card is its app. */
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const startRun = vi.hoisted(() => vi.fn());

vi.mock('@/lib/appBlueprintApi', () => ({ fetchProjectBlueprint: async () => null }));
vi.mock('@/lib/runTarget/projectRunFiles', () => ({ loadProjectRunFiles: async () => ({ files: {}, unreadable: [] }) }));
vi.mock('@/lib/runTarget/runtimeTools/runtimeToolRouter', () => ({ serveRuntimeToolsFromThisTab: () => () => {} }));
vi.mock('@/lib/runTarget/runTargetRegistry', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/runTarget/runTargetRegistry')>()),
  startRun,
}));

import { activeRunFor, activeRuns } from '@/lib/runTarget/activeRun';
import { restartableRunFor } from '@/lib/runTarget/runRestarts';
import { useLivePreview } from './useLivePreview';

const session = (targetId: string) => ({ targetId, services: () => [], onState: () => () => {}, stop: vi.fn(async () => {}), restart: vi.fn(async () => {}) });
let started: ReturnType<typeof session>;
const show = (siteId?: string) => renderHook((props: { siteId?: string }) => useLivePreview({ projectId: 81, ...props }), { initialProps: { siteId } });

beforeEach(() => {
  started = session('browser');
  startRun.mockReset();
  startRun.mockImplementation(async () => ({ ok: true, session: started, declined: [] }));
});
afterEach(cleanup);

it('regression: another card becoming the board\'s app neither stops nor restarts the run, which stays its first card\'s', async () => {
  const { result, rerender } = show('a');
  await waitFor(() => expect(result.current.card).toBe('a'));
  rerender({ siteId: 'b' });
  await act(async () => {});
  expect(startRun).toHaveBeenCalledOnce();
  expect(started.stop).not.toHaveBeenCalled();
  expect(result.current).toMatchObject({ card: 'a', session: started, loading: false });
  expect(activeRunFor('81', 'a')?.session).toBe(started);
  expect(activeRunFor('81', 'b')).toBeUndefined();
  expect(restartableRunFor('81', 'b')).toBeUndefined();
});

it('regression: a run that started before the board\'s cards were known becomes its card\'s without a restart', async () => {
  const { result, rerender, unmount } = show();
  await waitFor(() => expect(result.current.session).toBe(started));
  expect(result.current.card).toBeUndefined();
  rerender({ siteId: 'a' });
  await waitFor(() => expect(result.current.card).toBe('a'));
  expect(startRun).toHaveBeenCalledOnce();
  expect(started.stop).not.toHaveBeenCalled();
  expect(activeRuns().map(({ siteId }) => siteId)).toEqual(['a']);
  expect(restartableRunFor('81', 'a')).toBeDefined();
  expect(restartableRunFor('81', 'b')).toBeUndefined();
  // From then on it keeps that card.
  rerender({ siteId: 'b' });
  await act(async () => {});
  expect(result.current.card).toBe('a');
  unmount();
  expect(activeRuns()).toEqual([]);
  expect(restartableRunFor('81')).toBeUndefined();
});

it('regression: a restart keeps the run\'s card after another card became the board\'s app, and a person\'s own Run takes the current one', async () => {
  const { result, rerender } = show('a');
  await waitFor(() => expect(result.current.card).toBe('a'));
  rerender({ siteId: 'b' });
  const first = started;
  started = session('browser');
  let running!: Promise<boolean>;
  // Not awaited inside `act`, which renders the restart only once it returns.
  await act(async () => { running = restartableRunFor('81', 'a')!.restart(); });
  expect(await running).toBe(true);
  await waitFor(() => expect(result.current.session).toBe(started));
  expect(first.stop).toHaveBeenCalledOnce();
  expect(result.current).toMatchObject({ card: 'a', session: started });
  expect(activeRunFor('81', 'a')?.session).toBe(started);
  expect(activeRunFor('81', 'b')).toBeUndefined();
  expect(restartableRunFor('81', 'b')).toBeUndefined();
  started = session('browser');
  await act(async () => result.current.start());
  await waitFor(() => expect(result.current.card).toBe('b'));
  expect(activeRuns().map(({ siteId }) => siteId)).toEqual(['b']);
});

it('a card that becomes known while the run is starting is the run\'s', async () => {
  let land!: () => void;
  startRun.mockImplementation(() => new Promise((resolve) => { land = () => resolve({ ok: true, session: started, declined: [] }); }));
  const { result, rerender } = show();
  await waitFor(() => expect(startRun).toHaveBeenCalledOnce());
  rerender({ siteId: 'a' });
  await act(async () => land());
  expect(result.current.card).toBe('a');
  expect(startRun).toHaveBeenCalledOnce();
});

it('a container stays the project\'s own when a card becomes known', async () => {
  started = session('container');
  const { result, rerender } = show();
  await waitFor(() => expect(result.current.session).toBe(started));
  rerender({ siteId: 'a' });
  await act(async () => {});
  expect(result.current.card).toBeUndefined();
  expect(activeRuns().map(({ siteId }) => siteId)).toEqual([undefined]);
});
