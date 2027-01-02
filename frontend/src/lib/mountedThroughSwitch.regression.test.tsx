// @vitest-environment jsdom
/** Readers that stay mounted while another workspace or person takes over: they show nothing of the one before, and read again. */
import { act, cleanup, render, renderHook, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

/** Who the API answers for now. */
const now = vi.hoisted(() => ({ who: 'A' }));
const wait = vi.hoisted(() => ({ until: null as Promise<void> | null }));
/** The answer is for who asked, however late it comes. */
const answer = vi.hoisted(() => async <T,>(of: (who: string) => T): Promise<T> => {
  const asked = now.who;
  await wait.until;
  return of(asked);
});
vi.mock('@/lib/adsApi', () => ({ adsApi: { accounts: () => answer((id) => ({ accounts: [{ id, ready: true }] })), networks: async () => ({ networks: [] }) } }));
const message = vi.hoisted(() => () => 'failed');
vi.mock('@/i18n/useErrorMessage', () => ({ useErrorMessage: () => message }));
vi.mock('./personaCadenceApi', () => ({ memberPersonasApi: { get: () => answer((who) => ({ primary: who === 'A' ? 'ceo' : 'cfo' })) } }));
vi.mock('./auth', async (importOriginal) => ({ ...(await importOriginal<typeof import('./auth')>()), getStoredWebToken: () => 'token' }));
vi.mock('./auth/session', () => ({ profileApi: { me: () => answer((who) => ({ psychometric: who })) } }));
vi.mock('./personalityApi', () => ({ fetchPersonalityBlock: async (who: string) => `block of ${who}` }));
vi.mock('@/lib/builderforceApi', () => ({
  creationSessionsApi: { list: () => answer((who) => ({ sessions: [{ id: who, title: who }] })) }, pmoApi: {}, tasksApi: {},
}));
vi.mock('./reports/reportSchedulesApi', () => ({ reportSchedulesApi: { boardPackFrames: () => answer((id) => [{ id }]), list: () => answer((id) => [{ id }]) } }));
vi.mock('@/lib/meetingsApi', () => ({ calendarApi: {}, meetingsApi: {} }));
vi.mock('@/lib/releasesApi', () => ({ releasesApi: { list: () => answer((who) => ({ releases: [{ id: who, name: who, targetDate: '2027-01-02' }] })) } }));
vi.mock('@/components/calendar/Calendar', () => ({
  Calendar: ({ events }: { events: readonly { subject: string }[] }) => <output>{events.map(({ subject }) => subject).join()}</output>,
}));

import { BoundCalendar } from '@/components/calendar/BoundCalendar';
import { invalidateClientCache, startClientCacheSession } from '@/infrastructure/http/readThrough';
import { useAdAccounts } from './ads/useAdAccounts';
import { useBoardPackPicker } from './reports/useBoardPackPicker';
import { useReportSchedules } from './reports/useReportSchedules';
import { useLensPersona } from './useLensPersona';
import { usePersonalityBlock } from './usePersonalityBlock';

const hook = <T,>(use: () => T, shown: (value: T) => unknown) => () => {
  const { result } = renderHook(use);
  return () => shown(result.current);
};
const context = {};
const readers: [string, () => () => unknown, { a: unknown; b: unknown; nothing: unknown }][] = [
  ['ad accounts offered for a launch', hook(useAdAccounts, ({ ready }) => ready.map(({ id }) => id)), { a: ['A'], b: ['B'], nothing: [] }],
  ['lens persona', hook(useLensPersona, ({ persona, loaded }) => (loaded ? persona : null)), { a: 'ceo', b: 'cfo', nothing: null }],
  ['personality', hook(usePersonalityBlock, (block) => block), { a: 'block of A', b: 'block of B', nothing: '' }],
  ['board-pack picker', hook(() => useBoardPackPicker('s1', true), ({ sessions, frames }) => [sessions.map(({ id }) => id), frames.map(({ id }) => id)]),
    { a: [['A'], ['A']], b: [['B'], ['B']], nothing: [[], []] }],
  ['report schedules', hook(useReportSchedules, ({ schedules, loading }) => (loading ? 'reading' : schedules.map(({ id }) => id))), { a: ['A'], b: ['B'], nothing: 'reading' }],
  ['calendar', () => {
    render(<BoundCalendar sourceId="releases" context={context} nowMs={Date.parse('2027-01-02')} />);
    return () => screen.getByRole('status').textContent;
  }, { a: 'A', b: 'B', nothing: '' }],
];

beforeEach(() => { now.who = 'A'; wait.until = null; invalidateClientCache(''); });
afterEach(cleanup);

it.each(readers)('regression: %s, mounted through a switch, goes at once and is read again', async (_what, mount, { a, b, nothing }) => {
  const shown = mount();
  await act(async () => undefined);
  expect(shown()).toEqual(a);
  let release = () => undefined as void;
  wait.until = new Promise<void>((resolve) => { release = resolve; });
  now.who = 'B';
  await act(async () => startClientCacheSession());
  expect(shown()).toEqual(nothing);
  await act(async () => release());
  expect(shown()).toEqual(b);
});

it.each(readers)('regression: %s asked for before a switch is not shown when it arrives after it', async (_what, mount, { a, b }) => {
  let release = () => undefined as void;
  wait.until = new Promise<void>((resolve) => { release = resolve; });
  const shown = mount();
  await act(async () => undefined);
  now.who = 'B';
  wait.until = null;
  await act(async () => startClientCacheSession());
  expect(shown()).toEqual(b);
  await act(async () => release());
  expect(shown()).toEqual(b);
  expect(shown()).not.toEqual(a);
});
