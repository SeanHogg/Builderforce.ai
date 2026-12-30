// @vitest-environment jsdom
/**
 * `GET /api/tenants/:id/security/users` is a manager's read (requireRole(MANAGER)). A contributor's
 * dashboard asked for it anyway and was refused with a 403, every poll.
 */
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => {
  const auth = { isAuthenticated: true, hasTenant: true, tenant: { id: 14, role: 'contributor' }, tenantToken: 'token' };
  return { auth, list: vi.fn(), invitations: vi.fn(),hosts: vi.fn(), assignable: vi.fn() };
});

vi.mock('@/lib/AuthContext', () => ({ useAuth: () => mocks.auth, useOptionalAuth: () => mocks.auth }));
vi.mock('@/lib/auth/members', () => ({ membersApi: { list: mocks.list, listInvitations: mocks.invitations } }));
vi.mock('@/lib/dashboardReads', () => ({ readAgentHosts: mocks.hosts }));
vi.mock('@/lib/builderforceApi', () => ({
  vscodeConnections: { list: async () => [] },
  isVscodeConnectionOnline: () => false,
  kanbanApi: { assignable: mocks.assignable },
}));
vi.mock('@/lib/liveRunsApi', () => {
  const empty = { active: [], runningCloudRefs: [], activity: [], taskRuns: [], receivedAt: 0 };
  return { EMPTY_LIVE_RUNS: empty, createLiveRunsReader: () => ({ read: async () => empty }) };
});
vi.mock('@/lib/api', () => ({ listMyAgents: async () => [], listPurchasedAgents: async () => [] }));
vi.mock('@/lib/freelance/engagements', () => ({ listEngagements: async () => [] }));
vi.mock('next-intl', () => ({ useTranslations: () => (key: string) => key }));

import { useAssignableWorkforce } from '@/components/workforce/RoleAssigneePicker';
import { useWorkspacePeople } from '@/components/workforce/useWorkspacePeople';
import { useWorkforcePresence } from './useWorkforcePresence';

const MEMBER = { id: 'u1', email: 'a@example.com', username: 'ada', displayName: 'Ada', activeSessions: 1 };

function signInAs(role: string): void {
  mocks.auth = { ...mocks.auth, tenant: { id: 14, role } };
}

beforeEach(() => {
  mocks.list.mockReset().mockResolvedValue([MEMBER]);
  mocks.invitations.mockReset().mockResolvedValue([]);
  mocks.hosts.mockReset().mockResolvedValue([]);
  mocks.assignable.mockReset().mockRejectedValue(new Error('unavailable'));
});

describe('the member roster is only asked for by someone who may read it', () => {
  it('regression: a contributor\'s presence roster sends no member request', async () => {
    signInAs('contributor');
    const { result } = renderHook(() => useWorkforcePresence({ live: false }));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(mocks.hosts).toHaveBeenCalled();
    expect(mocks.list).not.toHaveBeenCalled();
    expect(result.current.people).toEqual([]);
  });

  it('a manager still sees members with a live session', async () => {
    signInAs('manager');
    const { result } = renderHook(() => useWorkforcePresence({ live: false }));
    await waitFor(() => expect(result.current.people.map((person) => person.name)).toEqual(['Ada']));
    expect(mocks.list).toHaveBeenCalledWith('14');
  });

  it('regression: the assignee picker\'s fallback asks for members only as a manager', async () => {
    signInAs('contributor');
    const contributor = renderHook(() => useAssignableWorkforce());
    await waitFor(() => expect(contributor.result.current.loading).toBe(false));
    expect(mocks.list).not.toHaveBeenCalled();
    contributor.unmount();

    signInAs('manager');
    const manager = renderHook(() => useAssignableWorkforce());
    await waitFor(() => expect(manager.result.current.humans).toEqual([{ ref: 'u1', name: 'Ada' }]));
  });

  it('regression: the Workforce directory loads people only for a manager', async () => {
    const onError = vi.fn();
    signInAs('contributor');
    const contributor = renderHook(() => useWorkspacePeople(onError));
    await act(() => contributor.result.current.loadPeople());
    expect(contributor.result.current).toMatchObject({ members: [], pendingInvites: [], loadingPeople: false });
    expect(mocks.list).not.toHaveBeenCalled();
    expect(mocks.invitations).not.toHaveBeenCalled();
    contributor.unmount();

    signInAs('manager');
    const manager = renderHook(() => useWorkspacePeople(onError));
    await act(() => manager.result.current.loadPeople());
    expect(manager.result.current).toMatchObject({ members: [MEMBER], loadingPeople: false });
    expect(onError).not.toHaveBeenCalled();
  });
});
