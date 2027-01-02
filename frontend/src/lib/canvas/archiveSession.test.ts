import { beforeEach, expect, it, vi } from 'vitest';

const seen = vi.hoisted(() => ({ update: vi.fn(), track: vi.fn() }));
vi.mock('@/lib/builderforceApi', () => ({ creationSessionsApi: { update: seen.update } }));
vi.mock('@/lib/activity/tracker', () => ({ trackActivity: seen.track }));

import { setSessionArchived } from './archiveSession';

beforeEach(() => { seen.update.mockReset().mockResolvedValue(undefined); seen.track.mockReset(); });

it('puts a session into the archive and takes it out again, and counts only the first', async () => {
  await setSessionArchived('a', true);
  expect(seen.update).toHaveBeenLastCalledWith('a', { status: 'archived' });
  expect(seen.track).toHaveBeenCalledTimes(1);
  await setSessionArchived('a', false);
  expect(seen.update).toHaveBeenLastCalledWith('a', { status: 'active' });
  expect(seen.track).toHaveBeenCalledTimes(1);
});

it('one the workspace does not archive is not counted, and whoever asked is told', async () => {
  const refused = new Error('no');
  seen.update.mockRejectedValue(refused);
  await expect(setSessionArchived('a', true)).rejects.toBe(refused);
  expect(seen.track).not.toHaveBeenCalled();
});
