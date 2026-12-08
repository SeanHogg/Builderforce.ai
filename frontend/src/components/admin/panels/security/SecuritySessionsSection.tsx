import React from 'react';
import { useTranslations } from 'next-intl';
import { adminApi, type AdminSecurityDetails } from '@/lib/adminApi';
import { useAdminFormat } from '../../adminShared';
import { RevokeButton, SecurityCard } from './SecurityCard';
import type { SecurityRun, SecurityTarget } from './securityAction';

/** Active sessions table with per-session and revoke-all actions. */
export function SecuritySessionsSection({
  sessions,
  target,
  run,
}: {
  sessions: AdminSecurityDetails['sessions'];
  target: SecurityTarget;
  run: SecurityRun;
}) {
  const { fmtDateTime } = useAdminFormat();
  const t = useTranslations('admin');
  return (
    <SecurityCard
      title={t('security.sessionsHeading')}
      action={
        <button
          type="button"
          className="btn-ghost"
          onClick={() => run(() => adminApi.securityRevokeAllSessions(target.tenantId, target.userId))}
        >
          {t('security.revokeAllSessions')}
        </button>
      }
    >
      <div className="table-wrap">
        <table className="data-table" style={{ fontSize: 13 }}>
          <thead>
            <tr>
              <th>{t('security.colName')}</th>
              <th>{t('security.colUserAgent')}</th>
              <th>{t('security.colIp')}</th>
              <th>{t('security.colTokens')}</th>
              <th>{t('security.colLastSeen')}</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {sessions.filter((s) => s.isActive).map((s) => (
              <tr key={s.id}>
                <td>{s.sessionName ?? '—'}</td>
                <td className="text-muted" style={{ maxWidth: 180, overflow: 'hidden', textOverflow: 'ellipsis' }} title={s.userAgent ?? undefined}>{s.userAgent ?? '—'}</td>
                <td className="text-muted">{s.ipAddress ?? '—'}</td>
                <td>{s.activeTokens}</td>
                <td className="text-muted">{s.lastSeenAt ? fmtDateTime(s.lastSeenAt) : '—'}</td>
                <td>
                  <RevokeButton onClick={() => run(() => adminApi.securityRevokeSession(target.tenantId, target.userId, s.id))} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </SecurityCard>
  );
}
