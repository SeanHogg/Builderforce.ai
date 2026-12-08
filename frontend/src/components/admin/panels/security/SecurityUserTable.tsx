import React from 'react';
import { useTranslations } from 'next-intl';
import type { AdminSecurityUser } from '@/lib/adminApi';

/** Users of the selected workspace: MFA state, active sessions / tokens and a details toggle. */
export function SecurityUserTable({
  users,
  selectedUserId,
  onSelect,
}: {
  users: AdminSecurityUser[];
  selectedUserId: string | null;
  onSelect: (userId: string | null) => void;
}) {
  const t = useTranslations('admin');
  return (
    <div className="table-wrap">
      <table className="data-table">
        <thead>
          <tr>
            <th>{t('security.colEmail')}</th>
            <th>{t('security.colMfa')}</th>
            <th>{t('security.colSessions')}</th>
            <th>{t('security.colTokens')}</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {users.map((u) => (
            <tr key={u.id}>
              <td>{u.email}</td>
              <td>{u.mfaEnabled ? '✓' : '—'}</td>
              <td>{u.activeSessions}</td>
              <td>{u.activeTokens}</td>
              <td>
                <button
                  type="button"
                  className="btn-ghost"
                  onClick={() => onSelect(selectedUserId === u.id ? null : u.id)}
                >
                  {selectedUserId === u.id ? t('common.hideDetails') : t('common.details')}
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
