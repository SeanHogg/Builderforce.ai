import { useTranslations } from 'next-intl';
import { useManagerGate } from '@/lib/useDeveloperGate';
import { ConnectionRoleNotice } from './ConnectionRoleNotice';
import { ReorderableList } from './ReorderableList';
import { cardStyle, sectionTitle } from './providerKeysStyles';

/**
 * BYO PRECEDENCE — the ordered list (most-preferred first) the auto-select cloud pin
 * leads its connected flagships by. Shown only when 2+ providers are connected (order
 * is moot with one). Reordering persists the whole list via `setPriority`, so a manager
 * at their Anthropic quota can put **Meta first** and have cloud agents route there.
 */
export function PrecedencePanel({
  order,
  labels,
  onReorder,
}: {
  order: string[];
  labels: Record<string, string>;
  onReorder: (next: string[]) => void;
}) {
  const t = useTranslations('providerKeys');
  const gate = useManagerGate('integrations.manage');
  return (
    <div style={{ ...cardStyle, marginBottom: 20 }}>
      <ConnectionRoleNotice />
      <div style={sectionTitle}>{t('precedence.title')}</div>
      <p style={{ fontSize: 'var(--font-size-small)', color: 'var(--text-muted)', margin: '0 0 12px' }}>{t('precedence.subtitle')}</p>
      {order.length === 0 && <div style={{ fontSize: 'var(--font-size-small)', color: 'var(--text-muted)' }}>{t('status.notConnected')}</div>}
      <ReorderableList keys={order} labels={labels} onReorder={onReorder} disabled={!gate.allowed} />
    </div>
  );
}
