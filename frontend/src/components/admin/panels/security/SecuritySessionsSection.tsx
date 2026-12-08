import React, { useMemo } from 'react';
import { useTranslations } from 'next-intl';
import { adminApi, type AdminSecurityDetails } from '@/lib/adminApi';
import { LocalCollection } from '@/components/pm/LocalCollection';
import { useAdminFormat } from '../../adminShared';
import { SecurityCard } from './SecurityCard';
import { securitySessionsDescriptor, sessionSearchText } from './securitySessionsDescriptor';
import type { SecurityRun, SecurityTarget } from './securityAction';

/** Active sessions collection with per-session and revoke-all actions. */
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
  const active = useMemo(() => sessions.filter((s) => s.isActive), [sessions]);
  const descriptor = useMemo(
    () => securitySessionsDescriptor(t, fmtDateTime, (s) => run(() => adminApi.securityRevokeSession(target.tenantId, target.userId, s.id))),
    [t, fmtDateTime, run, target.tenantId, target.userId],
  );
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
      <LocalCollection descriptor={descriptor} rows={active} searchText={sessionSearchText} />
    </SecurityCard>
  );
}
