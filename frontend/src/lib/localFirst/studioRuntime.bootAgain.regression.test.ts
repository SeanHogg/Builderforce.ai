// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

/* regression: trying the storage again discarded why the first start broke off, and told nobody there was a new one. */

const h = vi.hoisted(() => ({ open: vi.fn(), report: vi.fn() }));
vi.mock('./store', () => ({ openWebLocalFirstStore: h.open }));
vi.mock('./reportLocalFirstFailure', () => ({ reportLocalFirstFailure: h.report }));

import { getStudioRuntime, resetStudioRuntime, retryStudioRuntime } from './studioRuntime';
import { useStudioBoots } from './useStudioBoots';

afterEach(async () => { await resetStudioRuntime(); vi.clearAllMocks(); });

it('regression: a start that broke off is reported, and whoever follows the runtime hears of the next one', async () => {
  const failure = new Error('blocked');
  h.open.mockRejectedValueOnce(failure).mockResolvedValue({ storage: { state: 'unavailable' } });
  const { result } = renderHook(() => useStudioBoots());
  const before = result.current;
  await expect(getStudioRuntime()).rejects.toThrow('blocked');
  await act(async () => { await retryStudioRuntime(); });
  expect(h.report).toHaveBeenCalledWith('studioRuntime.boot', failure);
  expect(result.current).toBe(before + 1);
});
