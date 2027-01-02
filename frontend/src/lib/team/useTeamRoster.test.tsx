// @vitest-environment jsdom
/** Whose team a surface shows: its workspace's, also when the host moves it to another one while it stands. */
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const getTeamRoster = vi.hoisted(() => vi.fn());
vi.mock('@/lib/kernel/kernelApi', () => ({ getTeamRoster }));
vi.mock('@/lib/reportError', () => ({ recordedFailure: (_what: string, fallback: unknown) => () => fallback }));

import { invalidateClientCache } from '@/infrastructure/http/readThrough';
import { getStoredTenant, setEmbedAuth } from '@/lib/auth';
import { invalidateTeamRoster, readTeamRoster, useTeamRoster } from './useTeamRoster';

const token = (tid: number) => `h.${btoa(JSON.stringify({ tid }))}.s`;
const hand = (tid: number | null) => act(async () => { setEmbedAuth(tid === null ? null : token(tid)); });
const team = (name: string) => [{ kind: 'agent', id: name, name }];
/** Every request made, by the workspace it was made for; each is answered by the test. */
let asked: { workspace: string; answer: (name: string) => Promise<void>; fail: () => Promise<void> }[];
const workspaces = () => asked.map(({ workspace }) => workspace);
const names = (reading: ReturnType<typeof useTeamRoster>) => reading.members.map(({ name }) => name);

beforeEach(() => {
  asked = [];
  getTeamRoster.mockReset();
  getTeamRoster.mockImplementation(() => new Promise((resolve, reject) => {
    asked.push({
      workspace: getStoredTenant()?.id ?? 'guest',
      answer: (name) => act(async () => resolve(team(name))),
      fail: () => act(async () => reject(new Error('offline'))),
    });
  }));
});
afterEach(async () => { cleanup(); await hand(null); invalidateClientCache('team-roster'); });

describe('useTeamRoster', () => {
  it('regression: moved to another workspace it shows nobody at once, then that workspace\'s team', async () => {
    await hand(7);
    const renders: string[][] = [];
    const { result } = renderHook(() => { const reading = useTeamRoster(); renders.push(names(reading)); return reading; });
    await asked[0]!.answer('Ada');
    expect(names(result.current)).toEqual(['Ada']);
    renders.length = 0;
    await hand(8);
    expect(renders.flat()).toEqual([]);
    expect(result.current).toEqual({ members: [], loading: true, failed: false });
    await asked[1]!.answer('Bo');
    expect(result.current).toMatchObject({ members: team('Bo'), loading: false });
    expect(workspaces()).toEqual(['7', '8']);
  });

  it('regression: an answer for the workspace before, arriving after the switch, is not shown in the new one', async () => {
    await hand(7);
    const { result } = renderHook(() => useTeamRoster());
    await hand(8);
    await asked[0]!.answer('Ada');
    expect(result.current).toEqual({ members: [], loading: true, failed: false });
    await asked[1]!.answer('Bo');
    expect(names(result.current)).toEqual(['Bo']);
    // Nor is it held for the way back: the team may have changed since.
    await hand(7);
    expect(names(result.current)).toEqual([]);
    await asked[2]!.answer('Cy');
    expect(names(result.current)).toEqual(['Cy']);
    expect(workspaces()).toEqual(['7', '8', '7']);
  });

  it('regression: signed out between two workspaces it shows the guest\'s seats, and no workspace\'s team is held as the guest\'s', async () => {
    await hand(7);
    const { result } = renderHook(() => useTeamRoster());
    await asked[0]!.answer('Ada');
    await hand(null);
    expect(names(result.current)).toEqual([]);
    await asked[1]!.answer('Locked seat');
    expect(names(result.current)).toEqual(['Locked seat']);
    await hand(8);
    expect(names(result.current)).toEqual([]);
    await asked[2]!.answer('Bo');
    expect(names(result.current)).toEqual(['Bo']);
    expect(workspaces()).toEqual(['7', 'guest', '8']);
  });

  it('regression: a team that could not be read is another workspace\'s failure, not this one\'s', async () => {
    await hand(7);
    const { result } = renderHook(() => useTeamRoster());
    await asked[0]!.fail();
    expect(result.current).toEqual({ members: [], loading: false, failed: true });
    await hand(8);
    expect(result.current).toEqual({ members: [], loading: true, failed: false });
  });

  it('asks once for every surface that shows it, and for nobody while not asked to read', async () => {
    await hand(7);
    const idle = renderHook(() => useTeamRoster(false));
    expect(idle.result.current).toEqual({ members: [], loading: false, failed: false });
    expect(asked).toHaveLength(0);
    const one = renderHook(() => useTeamRoster()), two = renderHook(() => useTeamRoster());
    expect(asked).toHaveLength(1);
    await asked[0]!.answer('Ada');
    expect([names(one.result.current), names(two.result.current)]).toEqual([['Ada'], ['Ada']]);
    expect(one.result.current.members).toBe(two.result.current.members);
  });
});

describe('the team outside a component', () => {
  it('regression: is the one of the workspace the browser is in now', async () => {
    await hand(7);
    const first = readTeamRoster();
    await asked[0]!.answer('Ada');
    expect(await first).toEqual(team('Ada'));
    await hand(8);
    const second = readTeamRoster();
    await asked[1]!.answer('Bo');
    expect(await second).toEqual(team('Bo'));
  });

  it('regression: a change to the team reads the current workspace again, and whoever shows it follows', async () => {
    await hand(7);
    const { result } = renderHook(() => useTeamRoster());
    await asked[0]!.answer('Ada');
    await hand(8);
    await asked[1]!.answer('Bo');
    act(() => invalidateTeamRoster());
    await waitFor(() => expect(workspaces()).toEqual(['7', '8', '8']));
    expect(names(result.current)).toEqual(['Bo']);
    await asked[2]!.answer('Cy');
    expect(names(result.current)).toEqual(['Cy']);
  });
});
