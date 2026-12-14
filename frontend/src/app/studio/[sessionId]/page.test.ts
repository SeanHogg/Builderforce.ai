import { expect, it, vi } from 'vitest';
import { notFound, redirect } from 'next/navigation';
import StudioSessionPage from './page';

vi.mock('next/navigation', () => ({
  notFound: vi.fn(() => { throw new Error('notFound'); }),
  redirect: vi.fn(() => { throw new Error('redirect'); }),
}));

const board = '3edb71de-fa23-41f5-9871-54839a9e1192';

it.each([board, 'local-' + board])('redirects bookmark %s and preserves explicit intents', async (sessionId) => {
  const searchParams = Promise.resolve({ surface: 'app', focus: 'site', reading: 'code', share: '1',
    play: 'scheduled', run: 'run-1', objects: ['first', 'second'] });
  await expect(StudioSessionPage({ params: Promise.resolve({ sessionId }), searchParams })).rejects.toThrow('redirect');
  const href = vi.mocked(redirect).mock.lastCall?.[0];
  const target = new URL(href!, 'https://builderforce.ai');
  expect(target.pathname).toBe('/create/' + board);
  const { objects, ...params } = await searchParams;
  expect(Object.fromEntries(target.searchParams)).toMatchObject(params);
  expect(target.searchParams.getAll('objects')).toEqual(objects);
});

it('rejects an invalid Studio session segment', async () => {
  await expect(StudioSessionPage({ params: Promise.resolve({ sessionId: 'not-a-board' }),
    searchParams: Promise.resolve({}) })).rejects.toThrow('notFound');
  expect(notFound).toHaveBeenCalledOnce();
});
