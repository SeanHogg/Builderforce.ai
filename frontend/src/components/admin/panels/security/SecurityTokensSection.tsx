import React, { useMemo } from 'react';
import { useTranslations } from 'next-intl';
import { adminApi, type AdminSecurityDetails } from '@/lib/adminApi';
import { LocalCollection } from '@/components/pm/LocalCollection';
import { useAdminFormat } from '../../adminShared';
import { SecurityCard } from './SecurityCard';
import { securityTokensDescriptor, tokenSearchText } from './securityTokensDescriptor';
import type { SecurityRun, SecurityTarget } from './securityAction';

/** Active JWT tokens collection with a per-token revoke action. */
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
  const active = useMemo(() => tokens.filter((tok) => tok.isActive), [tokens]);
  const descriptor = useMemo(
    () => securityTokensDescriptor(t, fmtDateTime, (tok) => run(() => adminApi.securityRevokeToken(target.tenantId, target.userId, tok.jti))),
    [t, fmtDateTime, run, target.tenantId, target.userId],
  );
  return (
    <SecurityCard title={t('security.jwtTokensHeading')}>
      <LocalCollection descriptor={descriptor} rows={active} searchText={tokenSearchText} />
    </SecurityCard>
  );
}
