import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { Select } from '@/components/Select';
import { SlideOutPanel } from '@/components/SlideOutPanel';
import {
  adminApi,
  type AdminUser,
  type AdminSecurityDetails,
  type EffectivePermissions,
  type ImpersonationSession,
} from '@/lib/adminApi';
import { useConfirm } from '@/components/ConfirmProvider';
import { useToast } from '@/components/ToastProvider';
import { InlineConfirmButton } from '@/components/InlineConfirmButton';
import { useFormat } from '@/i18n/useFormat';
import { useErrorText } from '@/i18n/useErrorMessage';
import {
  AdminAccessSection,
  MutedNote,
  PermissionsSection,
  ProfileSection,
  SecuritySection,
  SessionsSection,
  USER_DETAIL_TABS,
  isTenantScopedTab,
  type UserDetailTab,
} from '@/components/UserDetailSections';
import { UsageLimitsControl } from '@/components/admin/userDetail/UsageLimitsControl';
import { useUserWorkspaces } from '@/components/admin/userDetail/useUserWorkspaces';

interface Props {
  user: AdminUser;
  onClose: () => void;
  onStartImpersonate: (user: AdminUser) => void;
}

/**
 * Admin ▸ Users ▸ one user — a detail view, so it is a `SlideOutPanel` (§0.7),
 * not a hand-rolled overlay. This file owns the panel, the fetching and the
 * actions that change the user; `UserDetailSections` renders each tab.
 */
export default function UserDetailDrawer({ user, onClose, onStartImpersonate }: Props) {
  const errorText = useErrorText();
  const fmt = useFormat();
  const t = useTranslations('admin');
  const confirm = useConfirm();
  const toast = useToast();
  const [tab, setTab] = useState<UserDetailTab>('profile');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // Workspace tabs are scoped to the user's OWN workspaces: any other workspace
  // answers 404 "not a member of this tenant".
  const workspaces = useUserWorkspaces(user.id);
  // `undefined` until the admin picks a workspace (then their pick; null is the
  // placeholder). Until then the selection is the user's first workspace, derived
  // during render so every handler sees it as soon as the list renders.
  const [pickedTenantId, setPickedTenantId] = useState<number | null | undefined>(undefined);
  const firstTenantId = workspaces.workspaces[0]?.tenantId ?? null;
  const selectedTenantId = pickedTenantId === undefined ? firstTenantId : pickedTenantId;
  const [secDetails, setSecDetails] = useState<AdminSecurityDetails | null>(null);
  const [effectivePerms, setEffectivePerms] = useState<EffectivePermissions | null>(null);
  const [adminAccess, setAdminAccess] = useState<ImpersonationSession[]>([]);

  const [forceLogoutBusy, setForceLogoutBusy] = useState(false);
  const [resetPwBusy, setResetPwBusy] = useState(false);
  const [statusBusy, setStatusBusy] = useState(false);

  /**
   * Switch to a tab and fetch what it shows. The workspace is a parameter rather
   * than read from state so a workspace change loads the workspace just picked,
   * not the one this callback closed over.
   */
  const loadTab = useCallback(
    async (next: UserDetailTab, tenantId: number | null = selectedTenantId) => {
      setTab(next);
      setErrorMsg('');
      if (next === 'profile') return;
      if (isTenantScopedTab(next) && !tenantId) return;
      setLoading(true);
      try {
        if (next === 'access') {
          const r = await adminApi.userAdminAccess(user.id);
          setAdminAccess(r.sessions);
        } else if (tenantId) {
          if (next === 'permissions') {
            setEffectivePerms(await adminApi.effectivePermissions(user.id, tenantId));
          } else {
            setSecDetails(await adminApi.securityDetails(tenantId, user.id));
          }
        }
      } catch (e) {
        setErrorMsg(errorText(e));
      } finally {
        setLoading(false);
      }
    },
    [user.id, selectedTenantId, errorText],
  );

  // When their workspaces arrive, forget any earlier pick and load the workspace tab
  // already open (it could not fetch without a workspace). Keyed on the list alone so
  // a later manual pick is never overridden. The default itself is derived above, not
  // set here: a tab clicked after the list renders but before this effect runs must
  // already see the user's first workspace.
  useEffect(() => {
    setPickedTenantId(undefined);
    if (firstTenantId && isTenantScopedTab(tab)) void loadTab(tab, firstTenantId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workspaces.workspaces]);

  async function doForceLogout() {
    if (!(await confirm(t('users.drawer.confirmForceLogout', { email: user.email })))) return;
    setForceLogoutBusy(true);
    setErrorMsg('');
    try {
      await adminApi.forceLogout(user.id);
      toast.success(t('users.drawer.forceLogoutDone'));
    } catch (e) {
      setErrorMsg(errorText(e));
    } finally {
      setForceLogoutBusy(false);
    }
  }

  // Sends a sign-in link; the password is NOT changed and nobody is locked out, so
  // the deliberate second click is the inline two-step on the button, not a modal.
  async function doResetPassword() {
    setResetPwBusy(true);
    setErrorMsg('');
    try {
      await adminApi.resetPassword(user.id);
      toast.success(t('users.drawer.resetPasswordDone'));
    } catch (e) {
      setErrorMsg(errorText(e));
    } finally {
      setResetPwBusy(false);
    }
  }

  async function doSuspend(suspend: boolean) {
    const question = suspend
      ? t('users.drawer.confirmSuspend', { email: user.email })
      : t('users.drawer.confirmUnsuspend', { email: user.email });
    if (!(await confirm(question))) return;
    setStatusBusy(true);
    setErrorMsg('');
    try {
      await adminApi.setUserStatus(user.id, suspend);
      toast.success(suspend ? t('users.drawer.suspendDone') : t('users.drawer.unsuspendDone'));
    } catch (e) {
      setErrorMsg(errorText(e));
    } finally {
      setStatusBusy(false);
    }
  }

  async function doRevokeAllSessions(tenantId: number) {
    setLoading(true);
    setErrorMsg('');
    try {
      await adminApi.securityRevokeAllSessions(tenantId, user.id);
      setSecDetails(await adminApi.securityDetails(tenantId, user.id));
    } catch (e) {
      setErrorMsg(errorText(e));
    } finally {
      setLoading(false);
    }
  }

  const TAB_LABELS: Record<UserDetailTab, string> = {
    profile: t('users.drawer.tabProfile'),
    permissions: t('users.drawer.tabPermissions'),
    sessions: t('users.drawer.tabSessions'),
    security: t('users.drawer.tabSecurity'),
    access: t('users.drawer.tabAccess'),
  };

  const profileActions = (
    <>
      <button type="button" className="admin-tab" disabled={forceLogoutBusy} onClick={doForceLogout}>
        {forceLogoutBusy ? t('users.drawer.forceLogoutBusy') : t('users.drawer.forceLogout')}
      </button>
      <InlineConfirmButton
        className="admin-tab"
        disabled={resetPwBusy}
        onConfirm={doResetPassword}
        hint={t('users.drawer.confirmResetPassword', { email: user.email })}
      >
        {resetPwBusy ? t('users.drawer.resetPasswordBusy') : t('users.drawer.resetPassword')}
      </InlineConfirmButton>
      <button
        type="button"
        className="admin-tab"
        style={{ color: 'var(--error-text)' }}
        disabled={statusBusy}
        onClick={() => doSuspend(true)}
      >
        {statusBusy ? t('users.drawer.suspendBusy') : t('users.drawer.suspendAccount')}
      </button>
    </>
  );

  const note = (text: string) => (
    <div style={{ padding: 16 }}>
      <MutedNote>{text}</MutedNote>
    </div>
  );

  /**
   * A workspace-scoped tab: wait for the user's workspaces, say so when they have none,
   * ask for a workspace, then say so when it returned nothing.
   */
  function tenantScoped(emptyText: string, section: ReactNode): ReactNode {
    if (workspaces.loading) return note(t('common.loading'));
    // On a failed load the error alert above already explains the missing workspaces.
    if (workspaces.error) return null;
    if (workspaces.workspaces.length === 0) return note(t('emulate.noWorkspaces'));
    if (!selectedTenantId) return note(t('users.drawer.selectWorkspaceAbove'));
    return section ?? note(emptyText);
  }

  function renderBody(): ReactNode {
    if (loading) return note(t('common.loading'));
    switch (tab) {
      case 'profile':
        return (
          <>
            <ProfileSection user={user} fmt={fmt} actions={profileActions} />
            <UsageLimitsControl key={user.id} user={user} />
          </>
        );
      case 'permissions':
        return tenantScoped(
          t('users.drawer.noPermissionData'),
          effectivePerms ? <PermissionsSection perms={effectivePerms} /> : null,
        );
      case 'sessions':
        return tenantScoped(
          t('users.drawer.noSessionData'),
          secDetails ? <SessionsSection details={secDetails} fmt={fmt} /> : null,
        );
      case 'security':
        return tenantScoped(
          t('users.drawer.noDataRefresh'),
          secDetails && selectedTenantId ? (
            <SecuritySection
              details={secDetails}
              fmt={fmt}
              actions={
                <button type="button" className="admin-tab" onClick={() => doRevokeAllSessions(selectedTenantId)}>
                  {t('users.drawer.revokeAllSessions')}
                </button>
              }
            />
          ) : null,
        );
      case 'access':
        return <AdminAccessSection sessions={adminAccess} fmt={fmt} />;
    }
  }

  return (
    <SlideOutPanel
      open
      onClose={onClose}
      title={user.displayName ?? user.username ?? user.email}
      crumb={t('users.drawer.dialogLabel', { email: user.email })}
      width="wide"
      widthStorageKey="admin-user-detail"
      tabs={USER_DETAIL_TABS.map((id) => ({ id, label: TAB_LABELS[id] }))}
      activeTabId={tab}
      onTabChange={(id) => {
        const next = USER_DETAIL_TABS.find((candidate) => candidate === id);
        if (next) void loadTab(next);
      }}
      headerActions={
        user.isSuperadmin ? undefined : (
          <button
            type="button"
            className="admin-tab active"
            onClick={() => {
              onClose();
              onStartImpersonate(user);
            }}
          >
            {t('users.emulate')}
          </button>
        )
      }
    >
      {isTenantScopedTab(tab) && workspaces.workspaces.length > 0 && (
        <div style={{ padding: '8px 16px', borderBottom: '1px solid var(--border)' }}>
          <Select
            className="admin-select"
            value={selectedTenantId ?? ''}
            aria-label={t('users.drawer.selectWorkspacePlaceholder')}
            onChange={(e) => {
              const tid = Number(e.target.value) || null;
              setPickedTenantId(tid);
              if (tid) void loadTab(tab, tid);
            }}
            style={{ width: '100%' }}
          >
            <option value="">{t('users.drawer.selectWorkspacePlaceholder')}</option>
            {workspaces.workspaces.map((ws) => (
              <option key={ws.tenantId} value={ws.tenantId}>
                {ws.name} ({ws.slug})
              </option>
            ))}
          </Select>
        </div>
      )}

      {(errorMsg || workspaces.error) && (
        <div className="alert alert-error" role="alert" style={{ margin: '8px 16px 0' }}>
          {errorMsg || workspaces.error}
        </div>
      )}

      {renderBody()}
    </SlideOutPanel>
  );
}
