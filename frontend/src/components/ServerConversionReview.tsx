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
  /**
   * A rule route's guards, as detection found them in front of it (short source text).
   * Empty: none — the route is public once live, and it says so. Absent (an agent proposal,
   * or an older API): nothing is claimed either way.
   */
  guards?: readonly string[];
}

/** What guards a route, or the warning that nothing does. */
function GuardsLine({ guards }: { guards: readonly string[] }) {
  const t = useTranslations('ide');
  if (guards.length === 0) {
    return <div role="note" style={{ ...reviewSmallStyle, color: 'var(--error)' }} data-testid="server-conversion-unguarded">{t('publish.server.unguarded')}</div>;
  }
  return <div style={reviewSmallStyle} data-testid="server-conversion-guards">{t('publish.server.guardedBy', { guards: guards.join(', ') })}</div>;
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
          {item.guards ? <GuardsLine guards={item.guards} /> : null}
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
