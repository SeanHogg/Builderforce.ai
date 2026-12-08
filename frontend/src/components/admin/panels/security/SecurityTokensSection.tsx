import React from 'react';
import { useTranslations } from 'next-intl';
import { adminApi, type AdminSecurityDetails } from '@/lib/adminApi';
import { useAdminFormat } from '../../adminShared';
import { RevokeButton, SecurityCard } from './SecurityCard';
import type { SecurityRun, SecurityTarget } from './securityAction';

/** Active JWT tokens table with a per-token revoke action. */
export function SecurityTokensSection({
  tokens,
  target,
  run,
}: {
  tokens: AdminSecurityDetails['tokens'];
  target: SecurityTarget;
  run: SecurityRun;
}) {
  const { fmtDateTime } = useAdminFormat();
  const t = useTranslations('admin');
  return (
    <SecurityCard title={t('security.jwtTokensHeading')}>
      <div className="table-wrap">
        <table className="data-table" style={{ fontSize: 13 }}>
          <thead>
            <tr>
              <th>{t('security.colJti')}</th>
              <th>{t('security.colType')}</th>
              <th>{t('security.colTenant')}</th>
              <th>{t('security.colExpires')}</th>
              <th>{t('security.colActive')}</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {tokens.filter((tok) => tok.isActive).map((tok) => (
              <tr key={tok.jti}>
                <td style={{ fontFamily: 'var(--font-mono)', fontSize: 11 }}>{tok.jti.slice(0, 12)}…</td>
                <td>{tok.tokenType}</td>
                <td className="text-muted">{tok.tenantId ?? '—'}</td>
                <td className="text-muted">{fmtDateTime(tok.expiresAt)}</td>
                <td>{tok.isActive ? '✓' : '—'}</td>
                <td>
                  <RevokeButton onClick={() => run(() => adminApi.securityRevokeToken(target.tenantId, target.userId, tok.jti))} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </SecurityCard>
  );
}
