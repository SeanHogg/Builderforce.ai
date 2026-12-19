/**
 * One document a person approves before conversion writes it (HOST-G015): the server
 * code beside the handler JSON it becomes, and an approve checkbox.
 *
 * Used for both kinds of document that need a person: an agent's proposal, and a
 * rule-converted route (every one since round 7: none goes live unreviewed), shown with
 * the guards found in front of it or the warning that it is public once live. The approval carries the hash of exactly the document shown;
 * the API refuses it if the document has changed since.
 */

import { useTranslations } from 'next-intl';
import { RoleGate } from '@/components/RoleGate';

export const reviewSmallStyle = { color: 'var(--text-secondary)', fontSize: 'var(--font-size-small)', overflowWrap: 'anywhere' } as const;
export const reviewCodeStyle = {
  margin: 0, padding: 8, maxHeight: 220, overflow: 'auto', maxWidth: '100%', whiteSpace: 'pre',
  fontFamily: 'var(--font-mono, monospace)', fontSize: 'var(--font-size-small)',
  background: 'var(--surface-interactive)', border: '1px solid var(--border)', borderRadius: 'var(--radius-sm)',
} as const;

export interface ReviewItem {
  name: string;
  method: string;
  path: string;
  snippet: string;
  document: Record<string, unknown>;
  /** Set when this REPLACES a live handler: the translated reason it needs approving again. */
  update?: string;
  /** Guards in the original source. Older APIs may omit this list. */
  guards?: readonly string[];
}

/** Source middleware and the generated handler's verification can differ. */
function GuardsLine({ item }: { item: ReviewItem }) {
  const t = useTranslations('ide');
  const { guards, document: { verify } } = item;
  const verified = typeof verify === 'string' && verify !== 'none';
  const isPublic = verify === 'none' || (!verified && guards?.length === 0);
  return (
    <>
      {guards && guards.length > 0 && (
        <div style={reviewSmallStyle} data-testid="server-conversion-guards">{t('publish.server.guardedBy', { guards: guards.join(', ') })}</div>
      )}
      {isPublic && (
        <div role="note" style={{ ...reviewSmallStyle, color: 'var(--error)' }} data-testid="server-conversion-unguarded">
          {guards?.length ? t('publish.server.publicHandler') : t('publish.server.unguarded')}
        </div>
      )}
      {verified && <div style={reviewSmallStyle}>{t('publish.server.handlerVerification', { verify })}</div>}
    </>
  );
}

interface ConversionReviewProps {
  title: string;
  note?: string;
  items: readonly ReviewItem[];
  approved: ReadonlyMap<string, string>;
  /** Toggle one item's approval; the parent pairs it with the hash it was shown. */
  onToggle: (name: string) => void;
  disabled: boolean;
}

export function ConversionReview({ title, note, items, approved, onToggle, disabled }: ConversionReviewProps) {
  const t = useTranslations('ide');
  if (items.length === 0) return null;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, minWidth: 0 }}>
      <div style={{ fontWeight: 600, fontSize: 'var(--font-size-small)' }}>{title}</div>
      {note ? <div style={reviewSmallStyle}>{note}</div> : null}
      {items.map((item) => (
        <div key={item.name} style={{ display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0 }}>
          <code style={{ overflowWrap: 'anywhere' }}>{`${item.method} ${item.path}`}</code>
          {item.update ? <div style={reviewSmallStyle} data-testid="server-conversion-update">{item.update}</div> : null}
          <GuardsLine item={item} />
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <figure style={{ margin: 0, flex: '1 1 260px', minWidth: 0 }}>
              <figcaption style={reviewSmallStyle}>{t('publish.server.proposalSource')}</figcaption>
              <pre style={reviewCodeStyle}>{item.snippet}</pre>
            </figure>
            <figure style={{ margin: 0, flex: '1 1 260px', minWidth: 0 }}>
              <figcaption style={reviewSmallStyle}>{t('publish.server.proposalHandler')}</figcaption>
              <pre style={reviewCodeStyle}>{JSON.stringify(item.document, null, 2)}</pre>
            </figure>
          </div>
          <RoleGate capability="backend.convertServer">
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, minHeight: 44, fontSize: 'var(--font-size-small)' }}>
              <input type="checkbox" checked={approved.has(item.name)} onChange={() => onToggle(item.name)} disabled={disabled} />
              {t('publish.server.approve')}
            </label>
          </RoleGate>
        </div>
      ))}
    </div>
  );
}
