import { useCallback, useRef, useState } from 'react';
import { useNewestRun } from '@/hooks/useNewestRun';
import { useAuth } from '@/lib/AuthContext';
import { membersApi, type PendingInvitation, type TenantMember } from '@/lib/auth/members';
import { useIsWorkspaceAdmin } from '@/lib/rbac';
import { recordedFailure } from '@/lib/reportError';

/**
 * The workspace's people for the Workforce directory: human members and pending invitations, under one
 * loading flag because they render in the same section of the grid.
 *
 * Both are a manager's read, so nobody else asks for them: the list is empty and nothing is sent.
 * `onError` receives a failed roster read; a failed invitations read is recorded and shows none.
 */
export function useWorkspacePeople(onError: (error: unknown) => void) {
  const { tenant, tenantToken } = useAuth();
  const isAdmin = useIsWorkspaceAdmin();
  const [members, setMembers] = useState<TenantMember[]>([]);
  const [pendingInvites, setPendingInvites] = useState<PendingInvitation[]>([]);
  const [loadingPeople, setLoadingPeople] = useState(true);

  // The newest load wins: a slow answer from the workspace just left must not show its people in this one.
  const beginRun = useNewestRun();
  /** Whose people the lists hold: a failed read keeps them within one workspace, never across two. */
  const listedTenantId = useRef<string | null>(null);

  const loadPeople = useCallback(async () => {
    const superseded = beginRun();
    const tenantId = tenant ? String(tenant.id) : null;
    if (listedTenantId.current !== tenantId) {
      listedTenantId.current = tenantId;
      setMembers([]);
      setPendingInvites([]);
    }
    if (!tenant || !tenantToken || !isAdmin) {
      setMembers([]);
      setPendingInvites([]);
      setLoadingPeople(false);
      return;
    }
    setLoadingPeople(true);
    try {
      const [memberList, inviteList] = await Promise.all([
        membersApi.list(String(tenant.id)),
        membersApi.listInvitations(String(tenant.id))
          .catch(recordedFailure('Reading the pending invitations', [] as PendingInvitation[])),
      ]);
      if (superseded()) return;
      setMembers(memberList);
      setPendingInvites(inviteList);
    } catch (error) {
      if (!superseded()) onError(error);
    } finally {
      if (!superseded()) setLoadingPeople(false);
    }
  }, [beginRun, tenant, tenantToken, isAdmin, onError]);

  return { members, setMembers, pendingInvites, setPendingInvites, loadingPeople, loadPeople };
}
