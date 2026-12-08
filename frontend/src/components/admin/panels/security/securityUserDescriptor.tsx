import type { useTranslations } from 'next-intl';
import type { AdminSecurityUser } from '@/lib/adminApi';
import type { CollectionDescriptor } from '@/components/collection/descriptor';

import { API_ORDER } from './securitySessionsDescriptor';

type T = ReturnType<typeof useTranslations>;

/** What the collection's search box matches a user on: email plus display name and username. */
export const userSearchText = (u: AdminSecurityUser): string => `${u.email} ${u.displayName ?? ''} ${u.username ?? ''}`;

/**
 * The Security panel's workspace-users table as a descriptor for the ONE shared `<Collection>`
 * (read-only, in-memory: `entity: null`). The last column toggles the user's details.
 */
export function securityUserDescriptor(
  t: T,
  selectedUserId: string | null,
  onSelect: (userId: string | null) => void,
): CollectionDescriptor<AdminSecurityUser> {
  const toggle = (u: AdminSecurityUser) => (
    <button type="button" className="btn-ghost" onClick={() => onSelect(selectedUserId === u.id ? null : u.id)}>
      {selectedUserId === u.id ? t('common.hideDetails') : t('common.details')}
    </button>
  );
  const mfa = (u: AdminSecurityUser) => (u.mfaEnabled ? '✓' : '—');
  return {
    entity: null,
    surfaceKey: 'admin.security.users',
    rowId: (u) => u.id,
    label: (u) => u.email,
    defaultView: 'table',
    // No column carries this key, so first paint keeps the API's order.
    defaultSort: { key: API_ORDER, dir: 'asc' },
    emptyKey: 'empty',
    columns: [
      { key: 'email', header: t('security.colEmail'), compare: (a, b) => a.email.localeCompare(b.email), cell: (u) => u.email },
      { key: 'mfa', header: t('security.colMfa'), compare: (a, b) => Number(a.mfaEnabled) - Number(b.mfaEnabled), cell: mfa },
      { key: 'sessions', header: t('security.colSessions'), compare: (a, b) => a.activeSessions - b.activeSessions, cell: (u) => u.activeSessions },
      { key: 'tokens', header: t('security.colTokens'), compare: (a, b) => a.activeTokens - b.activeTokens, cell: (u) => u.activeTokens },
      { key: 'actions', header: '', cell: toggle },
    ],
    card: (u) => (
      <div style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 }}>
        <span>{u.email}</span>
        <span className="text-muted">{t('security.colMfa')}: {mfa(u)} · {t('security.colSessions')}: {u.activeSessions} · {t('security.colTokens')}: {u.activeTokens}</span>
        <span>{toggle(u)}</span>
      </div>
    ),
  };
}
