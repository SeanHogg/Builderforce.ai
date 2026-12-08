import type { useTranslations } from 'next-intl';
import type { AdminSecurityDetails } from '@/lib/adminApi';
import type { CollectionDescriptor } from '@/components/collection/descriptor';
import { RevokeButton } from './SecurityCard';

type T = ReturnType<typeof useTranslations>;
export type SessionRow = AdminSecurityDetails['sessions'][number];

const clip = {
  display: 'inline-block', maxWidth: 180, overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis', verticalAlign: 'bottom',
} as const;

/** A default-sort key no column owns: the collection then keeps the rows in the order the API sent. */
export const API_ORDER = 'apiOrder';

/** What the collection's search box matches a session on. */
export const sessionSearchText = (s: SessionRow): string => `${s.sessionName ?? ''} ${s.userAgent ?? ''}`;
const mutedText = (v: string | null | undefined) => <span className="text-muted">{v ?? '—'}</span>;

/**
 * The Security panel's active-sessions table as a descriptor for the ONE shared `<Collection>`
 * (read-only, in-memory: `entity: null`). `onRevoke` is the per-row revoke action.
 */
export function securitySessionsDescriptor(
  t: T,
  fmtDateTime: (iso: string) => string,
  onRevoke: (session: SessionRow) => void,
): CollectionDescriptor<SessionRow> {
  const revoke = (s: SessionRow) => <RevokeButton onClick={() => onRevoke(s)} />;
  const lastSeen = (s: SessionRow) => mutedText(s.lastSeenAt ? fmtDateTime(s.lastSeenAt) : null);
  return {
    entity: null,
    surfaceKey: 'admin.security.sessions',
    rowId: (s) => s.id,
    label: (s) => s.sessionName ?? s.id,
    defaultView: 'table',
    // No column carries this key, so first paint keeps the API's order (last seen, newest first).
    defaultSort: { key: API_ORDER, dir: 'asc' },
    emptyKey: 'empty',
    columns: [
      { key: 'name', header: t('security.colName'), compare: (a, b) => (a.sessionName ?? '').localeCompare(b.sessionName ?? ''), cell: (s) => s.sessionName ?? '—' },
      {
        key: 'userAgent',
        header: t('security.colUserAgent'),
        compare: (a, b) => (a.userAgent ?? '').localeCompare(b.userAgent ?? ''),
        cell: (s) => <span className="text-muted" style={clip} title={s.userAgent ?? undefined}>{s.userAgent ?? '—'}</span>,
      },
      { key: 'ip', header: t('security.colIp'), compare: (a, b) => (a.ipAddress ?? '').localeCompare(b.ipAddress ?? ''), cell: (s) => mutedText(s.ipAddress) },
      { key: 'tokens', header: t('security.colTokens'), compare: (a, b) => a.activeTokens - b.activeTokens, cell: (s) => s.activeTokens },
      { key: 'lastSeen', header: t('security.colLastSeen'), compare: (a, b) => (a.lastSeenAt ?? '').localeCompare(b.lastSeenAt ?? ''), cell: lastSeen },
      { key: 'actions', header: '', cell: revoke },
    ],
    card: (s) => (
      <div style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 }}>
        <span>{s.sessionName ?? '—'}</span>
        {mutedText(s.ipAddress)}
        {lastSeen(s)}
        <span>{revoke(s)}</span>
      </div>
    ),
  };
}
