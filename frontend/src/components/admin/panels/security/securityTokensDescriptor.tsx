import type { useTranslations } from 'next-intl';
import type { AdminSecurityDetails } from '@/lib/adminApi';
import type { CollectionDescriptor } from '@/components/collection/descriptor';
import { RevokeButton } from './SecurityCard';
import { API_ORDER } from './securitySessionsDescriptor';

type T = ReturnType<typeof useTranslations>;
export type TokenRow = AdminSecurityDetails['tokens'][number];

const monoStyle = { fontFamily: 'var(--font-mono)', fontSize: 'var(--font-size-eyebrow)' } as const;

/** The truncated JTI shown in the table (the full id never fits). */
export const shortJti = (tok: TokenRow): string => `${tok.jti.slice(0, 12)}…`;

/** What the collection's search box matches a token on: its full JTI. */
export const tokenSearchText = (tok: TokenRow): string => tok.jti;

/**
 * The Security panel's active-JWT-tokens table as a descriptor for the ONE shared `<Collection>`
 * (read-only, in-memory: `entity: null`). `onRevoke` is the per-row revoke action.
 */
export function securityTokensDescriptor(
  t: T,
  fmtDateTime: (iso: string) => string,
  onRevoke: (token: TokenRow) => void,
): CollectionDescriptor<TokenRow> {
  const revoke = (tok: TokenRow) => <RevokeButton onClick={() => onRevoke(tok)} />;
  const expires = (tok: TokenRow) => <span className="text-muted">{fmtDateTime(tok.expiresAt)}</span>;
  return {
    entity: null,
    surfaceKey: 'admin.security.tokens',
    rowId: (tok) => tok.jti,
    label: (tok) => shortJti(tok),
    defaultView: 'table',
    // No column carries this key, so first paint keeps the API's order (last seen, newest first).
    defaultSort: { key: API_ORDER, dir: 'asc' },
    emptyKey: 'empty',
    columns: [
      { key: 'jti', header: t('security.colJti'), compare: (a, b) => a.jti.localeCompare(b.jti), cell: (tok) => <span style={monoStyle}>{shortJti(tok)}</span> },
      { key: 'type', header: t('security.colType'), compare: (a, b) => a.tokenType.localeCompare(b.tokenType), cell: (tok) => tok.tokenType },
      {
        key: 'tenant',
        header: t('security.colTenant'),
        compare: (a, b) => String(a.tenantId ?? '').localeCompare(String(b.tenantId ?? '')),
        cell: (tok) => <span className="text-muted">{tok.tenantId ?? '—'}</span>,
      },
      { key: 'expires', header: t('security.colExpires'), compare: (a, b) => a.expiresAt.localeCompare(b.expiresAt), cell: expires },
      { key: 'active', header: t('security.colActive'), cell: (tok) => (tok.isActive ? '✓' : '—') },
      { key: 'actions', header: '', cell: revoke },
    ],
    card: (tok) => (
      <div style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 }}>
        <span style={monoStyle}>{shortJti(tok)}</span>
        <span>{tok.tokenType}</span>
        {expires(tok)}
        <span>{revoke(tok)}</span>
      </div>
    ),
  };
}
