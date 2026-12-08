/**
 * Platform Admin ▸ Security panel.
 *
 * Self-fetching tab body extracted from the monolithic admin page. Lets a
 * superadmin pick a workspace + user and manage their MFA, sessions and JWT
 * tokens. The inline banner (via <AdminError/>) doubles as a status line — the
 * "Scan QR…" MFA-setup instruction is shown there too, exactly as the source did
 * with setErrorMsg. The detail sections live in `./security/`.
 */

import React, { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import {
  adminApi,
  type AdminTenant,
  type AdminSecurityUser,
  type AdminSecurityDetails,
} from '@/lib/adminApi';
import { Select } from '@/components/Select';
import { AdminError, useAdminData } from '../adminShared';
import { useErrorText } from '@/i18n/useErrorMessage';
import { runSecurityAction, type SecurityRun } from './security/securityAction';
import { useMfaForm } from './security/useMfaForm';
import { MfaSection } from './security/MfaSection';
import { SecuritySessionsSection } from './security/SecuritySessionsSection';
import { SecuritySummaryCards } from './security/SecuritySummaryCards';
import { SecurityTokensSection } from './security/SecurityTokensSection';
import { SecurityUserTable } from './security/SecurityUserTable';

export default function SecurityPanel() {
  const errorText = useErrorText();
  const t = useTranslations('admin');
  const [securityTenantId, setSecurityTenantId] = useState<number | null>(null);
  const [securityUserId, setSecurityUserId] = useState<string | null>(null);
  const mfaForm = useMfaForm();

  // Action messages (MFA instructions + mutation errors) live here; the three
  // fetch errors come from their own useAdminData and are merged for the banner.
  const [actionMsg, setErrorMsg] = useState('');

  const tenantsQ = useAdminData<AdminTenant[]>(() => adminApi.tenants());
  const tenants = tenantsQ.data ?? [];
  const usersQ = useAdminData<AdminSecurityUser[]>(
    () => (securityTenantId ? adminApi.securityUsers(securityTenantId) : Promise.resolve([])),
    [securityTenantId],
  );
  const securityUsers = usersQ.data ?? [];
  const detailsQ = useAdminData<AdminSecurityDetails | null>(
    () => (securityTenantId && securityUserId
      ? adminApi.securityDetails(securityTenantId, securityUserId)
      : Promise.resolve(null)),
    [securityTenantId, securityUserId],
  );
  // Hide stale details the moment the selection is cleared (before the refetch lands).
  const securityDetails = securityUserId ? detailsQ.data : null;

  const loading = tenantsQ.loading || usersQ.loading || detailsQ.loading;
  const errorMsg = actionMsg || tenantsQ.error || usersQ.error || detailsQ.error;

  // Default / repair the selected workspace whenever the tenant list (re)loads.
  const tenantList = tenantsQ.data;
  useEffect(() => {
    if (!tenantList) return;
    setSecurityTenantId((cur) => {
      if (cur && tenantList.some((x) => x.id === cur)) return cur;
      return tenantList[0]?.id ?? null;
    });
  }, [tenantList]);

  const reload = () => {
    setErrorMsg('');
    tenantsQ.reload();
    usersQ.reload();
    detailsQ.reload();
  };

  const handleSecurityTenantChange = (tid: number | null) => {
    setSecurityTenantId(tid);
    setSecurityUserId(null);
    setErrorMsg('');
  };

  const handleSecurityUserSelect = (uid: string | null) => {
    setSecurityUserId(uid);
  };

  // Every mutation: clear the banner, run, re-select the user, report failures.
  const run: SecurityRun = (action) => runSecurityAction(
    { setMessage: setErrorMsg, errorText, onDone: () => handleSecurityUserSelect(securityUserId) },
    action,
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <AdminError message={errorMsg} />
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <label className="text-muted" style={{ fontSize: 14 }}>{t('security.workspace')}</label>
        <Select
          className="admin-select"
          value={securityTenantId ?? ''}
          onChange={(e) => handleSecurityTenantChange(Number(e.target.value) || null)}
        >
          <option value="">{t('security.selectPlaceholder')}</option>
          {tenants.map((tn) => (
            <option key={tn.id} value={tn.id}>{tn.name}</option>
          ))}
        </Select>
        {securityTenantId && (
          <>
            <label className="text-muted" style={{ fontSize: 14 }}>{t('security.user')}</label>
            <Select
              className="admin-select"
              value={securityUserId ?? ''}
              onChange={(e) => handleSecurityUserSelect(e.target.value || null)}
              style={{ minWidth: 200 }}
            >
              <option value="">{t('security.selectUserPlaceholder')}</option>
              {securityUsers.map((u) => (
                <option key={u.id} value={u.id}>{u.email}</option>
              ))}
            </Select>
          </>
        )}
        <button type="button" className="btn-ghost" onClick={reload} disabled={loading}>↻ {t('common.refresh')}</button>
      </div>
      {securityTenantId && (
        <>
          <SecurityUserTable users={securityUsers} selectedUserId={securityUserId} onSelect={handleSecurityUserSelect} />
          {securityDetails && securityUserId && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <SecuritySummaryCards details={securityDetails} />
              <MfaSection
                mfa={securityDetails.mfa}
                userEmail={securityDetails.user.email}
                target={{ tenantId: securityTenantId, userId: securityUserId }}
                run={run}
                setMessage={setErrorMsg}
                form={mfaForm}
              />
              <SecuritySessionsSection
                sessions={securityDetails.sessions}
                target={{ tenantId: securityTenantId, userId: securityUserId }}
                run={run}
              />
              <SecurityTokensSection
                tokens={securityDetails.tokens}
                target={{ tenantId: securityTenantId, userId: securityUserId }}
                run={run}
              />
            </div>
          )}
        </>
      )}
    </div>
  );
}
