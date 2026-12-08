import React, { useMemo } from 'react';
import { useTranslations } from 'next-intl';
import type { AdminSecurityUser } from '@/lib/adminApi';
import { LocalCollection } from '@/components/pm/LocalCollection';
import { securityUserDescriptor, userSearchText } from './securityUserDescriptor';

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
  const descriptor = useMemo(() => securityUserDescriptor(t, selectedUserId, onSelect), [t, selectedUserId, onSelect]);
  return <LocalCollection descriptor={descriptor} rows={users} searchText={userSearchText} />;
}
