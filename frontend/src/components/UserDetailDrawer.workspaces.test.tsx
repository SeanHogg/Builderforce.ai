import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import UserDetailDrawer from './UserDetailDrawer';
import { adminApi, type AdminUser, type EffectivePermissions, type UserWorkspace } from '@/lib/adminApi';

/**
 * The drawer's workspace tabs are scoped to the user's OWN workspaces. They used to
 * default to the first workspace on the whole platform, which the API answers with
 * 404 "User is not an active member of this tenant" for anyone outside it.
 *
 * Copy is the passthrough key under the global next-intl mock (src/test/setup.ts).
 */

vi.mock('@/components/ConfirmProvider', () => ({ useConfirm: () => vi.fn(async () => true) }));

const subject: AdminUser = {
  id: 'user-1',
  email: 'ada@example.com',
  username: 'ada',
  displayName: 'Ada Lovelace',
  isSuperadmin: false,
  createdAt: '2026-01-02T03:04:05.000Z',
  accountType: 'standard',
  tenantCount: 1,
};

const ownWorkspace: UserWorkspace = { tenantId: 42, name: 'Analytical', slug: 'analytical', role: 'developer', joinedAt: null };

const perms: EffectivePermissions = {
  userId: 'user-1',
  tenantId: 42,
  role: 'developer',
  permissions: ['tasks.read'],
  rolePermissions: ['tasks.read'],
  modulePermissions: [],
  userGrants: [],
  userRevocations: [],
};

function renderDrawer() {
  render(<UserDetailDrawer user={subject} onClose={vi.fn()} onStartImpersonate={vi.fn()} />);
}

describe('UserDetailDrawer workspaces', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('regression: permissions load for the user\'s own first workspace, not a platform workspace', async () => {
    const workspacesSpy = vi.spyOn(adminApi, 'userWorkspaces').mockResolvedValue([ownWorkspace]);
    const tenantsSpy = vi.spyOn(adminApi, 'tenants');
    const permsSpy = vi.spyOn(adminApi, 'effectivePermissions').mockResolvedValue(perms);
    renderDrawer();
    await screen.findByRole('dialog');
    expect(workspacesSpy).toHaveBeenCalledWith('user-1');
    fireEvent.click(screen.getByRole('tab', { name: 'admin.users.drawer.tabPermissions' }));
    await waitFor(() => expect(permsSpy).toHaveBeenCalledWith('user-1', 42));
    expect(permsSpy).toHaveBeenCalledTimes(1);
    expect(tenantsSpy).not.toHaveBeenCalled();
    expect(await screen.findByText('tasks.read')).toBeTruthy();
    // The picker is set to the user's own workspace.
    expect(screen.getByRole('combobox').textContent).toContain('Analytical (analytical)');
  });

  it('regression: a tab clicked as soon as the workspaces render loads the first workspace exactly once', async () => {
    // The list resolves outside act(), so its render can commit before the drawer's
    // passive effects run. The click must not depend on that effect having copied the
    // first workspace into state.
    let resolveWorkspaces: (w: UserWorkspace[]) => void = () => {};
    vi.spyOn(adminApi, 'userWorkspaces').mockReturnValue(
      new Promise<UserWorkspace[]>((resolve) => {
        resolveWorkspaces = resolve;
      }),
    );
    const permsSpy = vi.spyOn(adminApi, 'effectivePermissions').mockResolvedValue(perms);
    renderDrawer();
    await screen.findByRole('dialog');
    resolveWorkspaces([ownWorkspace]);
    await new Promise((r) => setTimeout(r, 0));
    fireEvent.click(screen.getByRole('tab', { name: 'admin.users.drawer.tabPermissions' }));
    await waitFor(() => expect(permsSpy).toHaveBeenCalledWith('user-1', 42));
    expect(await screen.findByText('tasks.read')).toBeTruthy();
    expect(permsSpy).toHaveBeenCalledTimes(1);
  });

  it('regression: choosing the placeholder clears the workspace instead of falling back to the first one', async () => {
    vi.spyOn(adminApi, 'userWorkspaces').mockResolvedValue([ownWorkspace]);
    const permsSpy = vi.spyOn(adminApi, 'effectivePermissions').mockResolvedValue(perms);
    renderDrawer();
    await screen.findByRole('dialog');
    fireEvent.click(screen.getByRole('tab', { name: 'admin.users.drawer.tabPermissions' }));
    await waitFor(() => expect(permsSpy).toHaveBeenCalledWith('user-1', 42));
    fireEvent.click(await screen.findByRole('combobox'));
    fireEvent.click(await screen.findByRole('option', { name: 'admin.users.drawer.selectWorkspacePlaceholder' }));
    expect(await screen.findByText('admin.users.drawer.selectWorkspaceAbove')).toBeTruthy();
    expect(permsSpy).toHaveBeenCalledTimes(1);
  });

  it('regression: a user with no workspaces makes no workspace-scoped call and shows the empty state', async () => {
    vi.spyOn(adminApi, 'userWorkspaces').mockResolvedValue([]);
    const permsSpy = vi.spyOn(adminApi, 'effectivePermissions');
    const securitySpy = vi.spyOn(adminApi, 'securityDetails');
    renderDrawer();
    await screen.findByRole('dialog');

    fireEvent.click(screen.getByRole('tab', { name: 'admin.users.drawer.tabPermissions' }));
    expect(await screen.findByText('admin.emulate.noWorkspaces')).toBeTruthy();
    fireEvent.click(screen.getByRole('tab', { name: 'admin.users.drawer.tabSecurity' }));
    expect(await screen.findByText('admin.emulate.noWorkspaces')).toBeTruthy();

    expect(permsSpy).not.toHaveBeenCalled();
    expect(securitySpy).not.toHaveBeenCalled();
    expect(screen.queryByRole('combobox')).toBeNull();
  });

  it('regression: a failure loading the user\'s workspaces is reported, not swallowed', async () => {
    vi.spyOn(adminApi, 'userWorkspaces').mockRejectedValue(new Error('boom'));
    const permsSpy = vi.spyOn(adminApi, 'effectivePermissions');
    renderDrawer();
    await screen.findByRole('dialog');
    expect(await screen.findByRole('alert')).toBeTruthy();
    // regression: the failure is not misreported as "this user has no workspaces".
    fireEvent.click(screen.getByRole('tab', { name: 'admin.users.drawer.tabPermissions' }));
    expect(screen.getByRole('alert')).toBeTruthy();
    expect(screen.queryByText('admin.emulate.noWorkspaces')).toBeNull();
    expect(permsSpy).not.toHaveBeenCalled();
  });
});
