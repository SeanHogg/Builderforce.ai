// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';

/* regression: a page that found no storage for boards once answered "none" until it was loaded again. */

const openWebLocalFirstStore = vi.hoisted(() => vi.fn());
vi.mock('./store', () => ({ openWebLocalFirstStore }));
vi.mock('./reportLocalFirstFailure', () => ({ reportLocalFirstFailure: vi.fn() }));

import { getStudioRuntime, resetStudioRuntime, retryStudioRuntime } from './studioRuntime';

afterEach(async () => { await resetStudioRuntime(); openWebLocalFirstStore.mockReset(); });

it('regression: trying again looks for the storage again, and only trying again does', async () => {
  openWebLocalFirstStore.mockResolvedValue({ storage: { state: 'unavailable' } });
  expect(await getStudioRuntime()).toBeUndefined();
  expect(await getStudioRuntime()).toBeUndefined();
  expect(openWebLocalFirstStore).toHaveBeenCalledTimes(1);
  expect(await retryStudioRuntime()).toBeUndefined();
  expect(openWebLocalFirstStore).toHaveBeenCalledTimes(2);
});

it('regression: a start that broke off can be tried again too', async () => {
  openWebLocalFirstStore.mockRejectedValueOnce(new Error('blocked')).mockResolvedValue({ storage: { state: 'unavailable' } });
  await expect(getStudioRuntime()).rejects.toThrow('blocked');
  expect(await retryStudioRuntime()).toBeUndefined();
  expect(openWebLocalFirstStore).toHaveBeenCalledTimes(2);
});
