// @vitest-environment jsdom
import { render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ role: 'contributor', listUsers: vi.fn() }));

vi.mock('next-intl', () => {
  const t = (key: string) => key;
  return { useTranslations: () => t };
});
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams() }));
vi.mock('@/lib/auth', () => ({ getStoredTenant: () => ({ id: 14 }), getStoredUser: () => ({ id: 'me' }) }));
vi.mock('@/lib/builderforceApi', () => ({ securityApi: { listUsers: mocks.listUsers } }));
vi.mock('@/i18n/useErrorMessage', () => ({ useErrorMessage: () => (error: Error) => error.message }));
vi.mock('@/lib/rbac', () => ({ useIsWorkspaceAdmin: () => mocks.role === 'manager' }));
vi.mock('@/components/RoleGate', () => ({ RoleGate: ({ capability }: { capability: string }) => <div data-testid="role-gate">{capability}</div> }));
vi.mock('@/components/PageContainer', () => ({ default: ({ children }: { children: React.ReactNode }) => <main>{children}</main> }));
vi.mock('@/components/shell/DestinationIndex', () => ({ DestinationIndex: () => null }));
vi.mock('@/components/AgentAssignmentPanel', () => ({ AgentAssignmentPanel: () => null }));
vi.mock('@/components/security/SessionList', () => ({ SessionList: () => null }));
vi.mock('@/components/security/AccountSecurityPanel', () => ({ default: () => null }));
vi.mock('@/components/security/SetPasswordPanel', () => ({ default: () => null }));
vi.mock('@/components/security/SecurityTicketAccessCard', () => ({ SecurityTicketAccessCard: () => null }));
vi.mock('@/components/security/SecurityAuditPanel', () => ({ SecurityAuditPanel: () => null }));
vi.mock('@/components/security/WorkspaceAuditLogPanel', () => ({ WorkspaceAuditLogPanel: () => null }));
vi.mock('@/components/security/WebSecurityScanPanel', () => ({ WebSecurityScanPanel: () => null }));
vi.mock('@/components/security/PolicyPacksPanel', () => ({ default: () => null }));
vi.mock('@/components/security/IdentityProvidersPanel', () => ({ default: () => null }));
vi.mock('@/components/security/LegalAgreementsPanel', () => ({ default: () => null }));

import SecurityClient from './SecurityClient';

beforeEach(() => { mocks.listUsers.mockReset().mockResolvedValue([]); });

describe('the Members tab of the security page', () => {
  it('regression: someone below manager sees which role can, and no member request is sent', async () => {
    mocks.role = 'contributor';
    render(<SecurityClient />);
    expect((await screen.findByTestId('role-gate')).textContent).toBe('members.manageRoles');
    expect(mocks.listUsers).not.toHaveBeenCalled();
  });

  it('a manager still loads the members', async () => {
    mocks.role = 'manager';
    render(<SecurityClient />);
    await waitFor(() => expect(mocks.listUsers).toHaveBeenCalledWith(14));
    expect(screen.queryByTestId('role-gate')).toBeNull();
  });

  it('regression: Refresh is offered only to someone whose members it can reload', async () => {
    mocks.role = 'contributor';
    const { unmount } = render(<SecurityClient />);
    await screen.findByTestId('role-gate');
    expect(screen.queryByRole('button', { name: 'refresh' })).toBeNull();
    unmount();

    mocks.role = 'manager';
    render(<SecurityClient />);
    expect(await screen.findByRole('button', { name: 'refresh' })).toBeTruthy();
  });
});
