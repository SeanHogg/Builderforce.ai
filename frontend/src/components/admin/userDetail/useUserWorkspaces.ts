import { useEffect, useState } from 'react';
import { adminApi, type UserWorkspace } from '@/lib/adminApi';
import { useErrorText } from '@/i18n/useErrorMessage';

export interface UserWorkspacesState {
  /** The user's OWN active workspaces — never the platform's workspace list. */
  workspaces: UserWorkspace[];
  /** True until the first answer (or failure) for this user arrives. */
  loading: boolean;
  /** The localized failure, or '' — the caller shows it in its error alert. */
  error: string;
}

/**
 * The workspaces one user is an active member of (GET /api/admin/users/:id/workspaces).
 *
 * The admin user detail scopes its workspace tabs to these, because a workspace the
 * user does not belong to answers 404 "not a member of this tenant".
 */
export function useUserWorkspaces(userId: string): UserWorkspacesState {
  const errorText = useErrorText();
  const [state, setState] = useState<UserWorkspacesState>({ workspaces: [], loading: true, error: '' });

  useEffect(() => {
    let cancelled = false;
    setState({ workspaces: [], loading: true, error: '' });
    adminApi
      .userWorkspaces(userId)
      .then((workspaces) => {
        if (!cancelled) setState({ workspaces, loading: false, error: '' });
      })
      .catch((e: unknown) => {
        if (!cancelled) setState({ workspaces: [], loading: false, error: errorText(e) });
      });
    return () => {
      cancelled = true;
    };
    // errorText is a formatter; re-fetching when its identity changes would loop.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  return state;
}
