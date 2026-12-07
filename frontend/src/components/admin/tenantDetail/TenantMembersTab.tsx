/** Members (with roles, from the existing admin members call) and teams with their members. */
import { useTranslations } from 'next-intl';
import { useFormat } from '@/i18n/useFormat';
import { adminApi, type TenantMember } from '@/lib/adminApi';
import { AdminError, AdminLoading, useAdminData } from '../adminShared';
import { adminTenantDetailApi, type TenantTeams } from '@/lib/adminTenantDetailApi';
import { roleKey, teamMemberKindKey } from './tenantDetailLabels';
import type { CollectionDescriptor } from '@/components/collection/descriptor';
import { LocalCollection } from '@/components/pm/LocalCollection';

export default function TenantMembersTab({ tenantId }: { tenantId: number }) {
  const t = useTranslations('admin.tenantDetail.members');
  const label = useTranslations('admin.tenantDetail');
  const fmt = useFormat();
  const members = useAdminData<TenantMember[]>(() => adminApi.tenantMembers(tenantId), [tenantId]);
  const teams = useAdminData<TenantTeams>(() => adminTenantDetailApi.teams(tenantId), [tenantId]);

  const name = (member: TenantMember) => (
    <span>{member.displayName ?? member.username ?? ''}{!member.isActive && <span className="badge" style={{ marginInlineStart: 6 }}>{t('inactive')}</span>}</span>
  );
  const memberDescriptor: CollectionDescriptor<TenantMember> = {
    entity: null,
    surfaceKey: 'admin.tenantDetail.members',
    rowId: (member) => String(member.id),
    label: (member) => member.displayName ?? member.username ?? member.email,
    defaultView: 'table',
    defaultSort: { key: 'name', dir: 'asc' },
    emptyKey: 'empty',
    columns: [
      { key: 'name', header: t('name'), compare: (a, b) => (a.displayName ?? a.username ?? '').localeCompare(b.displayName ?? b.username ?? ''), cell: name },
      { key: 'email', header: t('email'), compare: (a, b) => a.email.localeCompare(b.email), cell: (member) => member.email },
      { key: 'role', header: t('roleHeader'), compare: (a, b) => a.role.localeCompare(b.role), cell: (member) => label(roleKey(member.role)) },
      { key: 'joined', header: t('joined'), compare: (a, b) => String(a.joinedAt).localeCompare(String(b.joinedAt)), cell: (member) => fmt.date(member.joinedAt) },
    ],
    card: (member) => (
      <div data-testid={`member-${member.id}`} style={{ display: 'grid', gap: 4 }}>
        {name(member)}
        <div className="text-muted">{member.email}</div>
        <div>{label(roleKey(member.role))} · {fmt.date(member.joinedAt)}</div>
      </div>
    ),
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <section aria-label={t('membersHeading')}>
        <div className="health-label">{t('membersHeading')}</div>
        {members.loading && !members.data ? <AdminLoading /> : members.error ? <AdminError message={members.error} />
          : !members.data?.length ? <p className="ui-text-body">{t('noMembers')}</p> : (
            <LocalCollection descriptor={memberDescriptor} rows={members.data} searchText={(member) => `${member.displayName ?? member.username ?? ''} ${member.email}`} />
          )}
      </section>
      <section aria-label={t('teamsHeading')}>
        <div className="health-label">{t('teamsHeading')}</div>
        {teams.loading && !teams.data ? <AdminLoading /> : teams.error ? <AdminError message={teams.error} />
          : !teams.data?.teams.length ? <p className="ui-text-body">{t('noTeams')}</p> : teams.data.teams.map((team) => (
            <div key={team.id} className="health-card" style={{ padding: 12, marginTop: 8 }} data-testid={`team-${team.id}`}>
              <div className="ui-text-body" style={{ fontWeight: 600 }}>
                {team.name}{team.archivedAt && <span className="badge" style={{ marginInlineStart: 6 }}>{t('archived')}</span>}
              </div>
              {team.description && <div className="text-muted ui-text-small">{team.description}</div>}
              {team.members.length === 0 ? <p className="text-muted ui-text-small">{t('noTeamMembers')}</p> : (
                <ul className="ui-text-small" style={{ margin: '4px 0 0', paddingInlineStart: 20 }}>
                  {team.members.map((member) => (
                    <li key={member.id}>{member.name} <span className="text-muted">({label(teamMemberKindKey(member.kind))})</span></li>
                  ))}
                </ul>
              )}
            </div>
          ))}
      </section>
    </div>
  );
}
