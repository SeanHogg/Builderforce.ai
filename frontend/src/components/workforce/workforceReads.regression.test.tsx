// @vitest-environment jsdom
/** What the Workforce hooks ask for, when they ask again, and what they do with a read that fails. */
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  auth: { authReady: true, tenant: null as { id: string; role: string } | null, tenantToken: 'token' },
  assignable: vi.fn(), myAgents: vi.fn(), list: vi.fn(), invitations: vi.fn(), recorded: vi.fn(),
}));

vi.mock('@/lib/AuthContext', () => ({ useAuth: () => mocks.auth, useOptionalAuth: () => mocks.auth }));
vi.mock('@/lib/auth/members', () => ({ membersApi: { list: mocks.list, listInvitations: mocks.invitations } }));
vi.mock('@/lib/builderforceApi', () => ({ kanbanApi: { assignable: mocks.assignable } }));
vi.mock('@/lib/api', () => ({ listMyAgents: mocks.myAgents, listPurchasedAgents: async () => [] }));
vi.mock('@/lib/freelance/engagements', () => ({ listEngagements: async () => [] }));
vi.mock('@/lib/reportError', () => ({
  recordedFailure: (what: string, fallback: unknown) => (caught: unknown) => { mocks.recorded(what, caught); return fallback; },
}));

import { useAssignableWorkforce } from './RoleAssigneePicker';
import { useWorkspacePeople } from './useWorkspacePeople';

const pools = (name: string) => ({ agents: [{ ref: name, name }], humans: [], hires: [] });

/** A new tenant object and token each time, as every session renewal produces. */
function signInAs(id: string, role: string, tenantToken = 'token'): void {
  mocks.auth = { authReady: true, tenant: { id, role }, tenantToken };
}

beforeEach(() => {
  mocks.assignable.mockReset().mockResolvedValue(pools('first'));
  mocks.myAgents.mockReset().mockResolvedValue([]);
  mocks.list.mockReset().mockResolvedValue([]);
  mocks.invitations.mockReset().mockResolvedValue([]);
  mocks.recorded.mockReset();
  signInAs('14', 'contributor');
});

describe('the assignable workforce', () => {
  it('regression: asks again after a role change and after a workspace change, once each', async () => {
    const { result, rerender } = renderHook(() => useAssignableWorkforce());
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(mocks.assignable).toHaveBeenCalledTimes(1);

    signInAs('14', 'manager');
    rerender();
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(mocks.assignable).toHaveBeenCalledTimes(2);

    mocks.assignable.mockResolvedValue(pools('second'));
    signInAs('15', 'manager');
    rerender();
    await waitFor(() => expect(result.current.agents).toEqual([{ ref: 'second', name: 'second' }]));
    expect(mocks.assignable).toHaveBeenCalledTimes(3);
  });

  it('does not ask again when a renewal replaces only the token', async () => {
    const { result, rerender } = renderHook(() => useAssignableWorkforce());
    await waitFor(() => expect(result.current.loading).toBe(false));
    signInAs('14', 'contributor', 'renewed-token');
    rerender();
    await act(async () => undefined);
    expect(mocks.assignable).toHaveBeenCalledTimes(1);
  });

  it('waits for the stored session, and for the caller to need the lists', async () => {
    mocks.auth = { ...mocks.auth, authReady: false, tenant: null };
    const { result, rerender } = renderHook(({ enabled }) => useAssignableWorkforce(enabled), { initialProps: { enabled: true } });
    expect(mocks.assignable).not.toHaveBeenCalled();
    signInAs('14', 'manager');
    rerender({ enabled: false });
    expect(result.current.loading).toBe(false);
    expect(mocks.assignable).not.toHaveBeenCalled();
    rerender({ enabled: true });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(mocks.assignable).toHaveBeenCalledTimes(1);
  });

  it('regression: a late answer for the workspace just left does not replace the current one', async () => {
    let answerFirst: (value: ReturnType<typeof pools>) => void = () => undefined;
    mocks.assignable.mockReturnValueOnce(new Promise((resolve) => { answerFirst = resolve; }));
    const { result, rerender } = renderHook(() => useAssignableWorkforce());
    mocks.assignable.mockResolvedValue(pools('second'));
    signInAs('15', 'contributor');
    rerender();
    await waitFor(() => expect(result.current.agents).toEqual([{ ref: 'second', name: 'second' }]));
    await act(async () => { answerFirst(pools('first')); });
    expect(result.current.agents).toEqual([{ ref: 'second', name: 'second' }]);
  });

  it('regression: a read that fails after the workspace was left does not go on to the fallback lists', async () => {
    let failFirst: (error: Error) => void = () => undefined;
    mocks.assignable.mockReturnValueOnce(new Promise((_resolve, reject) => { failFirst = reject; }));
    const { result, rerender } = renderHook(() => useAssignableWorkforce());
    signInAs('15', 'contributor');
    rerender();
    await waitFor(() => expect(result.current.loading).toBe(false));
    await act(async () => { failFirst(new Error('left')); });
    expect(mocks.myAgents).not.toHaveBeenCalled();
  });
});

describe('the workspace people', () => {
  it('regression: a failed invitations read is recorded, and shows none beside the members', async () => {
    signInAs('14', 'manager');
    const failure = new Error('invitations unavailable');
    mocks.list.mockResolvedValue([{ id: 'u1' }]);
    mocks.invitations.mockRejectedValue(failure);
    const onError = vi.fn();
    const { result } = renderHook(() => useWorkspacePeople(onError));
    await act(() => result.current.loadPeople());
    expect(mocks.recorded).toHaveBeenCalledWith('Reading the pending invitations', failure);
    expect(result.current).toMatchObject({ members: [{ id: 'u1' }], pendingInvites: [], loadingPeople: false });
    expect(onError).not.toHaveBeenCalled();
  });

  it('regression: a failed read keeps the list within a workspace, and never shows the last workspace\'s people', async () => {
    signInAs('14', 'manager');
    mocks.list.mockResolvedValueOnce([{ id: 'u1' }]);
    mocks.invitations.mockResolvedValueOnce([{ id: 'i1' }]);
    const onError = vi.fn();
    const { result, rerender } = renderHook(() => useWorkspacePeople(onError));
    await act(() => result.current.loadPeople());

    mocks.list.mockRejectedValue(new Error('roster unavailable'));
    // The same workspace under a renewed session: a new tenant object and token.
    signInAs('14', 'manager', 'renewed-token');
    rerender();
    await act(() => result.current.loadPeople());
    expect(result.current).toMatchObject({ members: [{ id: 'u1' }], pendingInvites: [{ id: 'i1' }], loadingPeople: false });
    expect(onError).toHaveBeenCalledTimes(1);

    signInAs('15', 'manager');
    rerender();
    await act(() => result.current.loadPeople());
    expect(result.current).toMatchObject({ members: [], pendingInvites: [], loadingPeople: false });
    expect(onError).toHaveBeenCalledTimes(2);
  });

  /** A roster read that answers when told to. */
  function heldRoster() {
    let answer: (members: Array<{ id: string }>) => void = () => undefined;
    let fail: (error: Error) => void = () => undefined;
    mocks.list.mockReturnValueOnce(new Promise((resolve, reject) => { answer = resolve; fail = reject; }));
    return { answer: (members: Array<{ id: string }>) => answer(members), fail: (error: Error) => fail(error) };
  }

  it('regression: a slow answer from the workspace just left does not show its people in this one', async () => {
    signInAs('14', 'manager');
    const held = heldRoster();
    const { result, rerender } = renderHook(() => useWorkspacePeople(vi.fn()));
    let first: Promise<void> = Promise.resolve();
    act(() => { first = result.current.loadPeople(); });

    signInAs('15', 'manager');
    mocks.list.mockResolvedValue([{ id: 'second' }]);
    rerender();
    await act(() => result.current.loadPeople());
    await act(async () => { held.answer([{ id: 'first' }]); await first; });
    expect(result.current).toMatchObject({ members: [{ id: 'second' }], loadingPeople: false });
  });

  it('regression: a workspace where they are no manager shows nobody, whatever the last one still answers', async () => {
    signInAs('14', 'manager');
    const onError = vi.fn();
    const { result, rerender } = renderHook(() => useWorkspacePeople(onError));
    const answered = heldRoster();
    let first: Promise<void> = Promise.resolve();
    act(() => { first = result.current.loadPeople(); });
    const refused = heldRoster();
    let second: Promise<void> = Promise.resolve();
    act(() => { second = result.current.loadPeople(); });

    signInAs('15', 'contributor');
    rerender();
    await act(() => result.current.loadPeople());
    await act(async () => { answered.answer([{ id: 'first' }]); refused.fail(new Error('left')); await first; await second; });
    expect(result.current).toMatchObject({ members: [], pendingInvites: [], loadingPeople: false });
    expect(onError).not.toHaveBeenCalled();
  });
});
