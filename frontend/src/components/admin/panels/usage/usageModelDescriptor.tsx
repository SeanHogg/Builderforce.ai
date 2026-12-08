import type { useTranslations } from 'next-intl';
import type { LlmUsageStats } from '@/lib/adminApi';
import type { CollectionColumn, CollectionDescriptor } from '@/components/collection/descriptor';

type T = ReturnType<typeof useTranslations>;
export type ModelRow = LlmUsageStats['byModel'][number];

const vendorStyle = { textTransform: 'uppercase', fontSize: 'var(--font-size-eyebrow)', color: 'var(--text-muted)' } as const;
const byVendor = (a: ModelRow, b: ModelRow) => a.vendor.localeCompare(b.vendor) || b.requests - a.requests;

/** What the collection's search box matches a model row on. */
export const modelSearchText = (m: ModelRow): string => `${m.model} ${m.vendor}`;

/** The "Total" line under the by-model table: label/value pairs in column order (the old `<tfoot>` row). */
export function usageModelTotals(t: T, usage: LlmUsageStats): Array<[string, number]> {
  const { totals, byModel } = usage;
  return [
    [t('usage.requests'), totals.requests],
    [t('usage.retries'), byModel.reduce((s, m) => s + m.retries, 0)],
    [t('usage.streamed'), byModel.reduce((s, m) => s + m.streamed_requests, 0)],
    [t('usage.promptTokens'), totals.promptTokens],
    [t('usage.completionTokens'), totals.completionTokens],
    [t('usage.totalTokens'), totals.totalTokens],
  ];
}

/**
 * The Usage by-model table as a descriptor for the ONE shared `<Collection>` (read-only,
 * in-memory: `entity: null`). Vendor-first ordering keeps vendor groups together.
 */
export function usageModelDescriptor(t: T, fmtNum: (n: number) => string): CollectionDescriptor<ModelRow> {
  const num = (key: string, header: string, pick: (m: ModelRow) => number): CollectionColumn<ModelRow> => ({
    key,
    header,
    align: 'end',
    compare: (a, b) => pick(a) - pick(b),
    cell: (m) => fmtNum(pick(m)),
  });
  return {
    entity: null,
    surfaceKey: 'admin.usage.byModel',
    rowId: (m) => m.model,
    label: (m) => m.model,
    defaultView: 'table',
    defaultSort: { key: 'vendor', dir: 'asc' },
    emptyKey: 'empty',
    columns: [
      { key: 'vendor', header: t('usage.vendor'), compare: byVendor, cell: (m) => <span style={vendorStyle}>{m.vendor}</span> },
      { key: 'model', header: t('usage.model'), compare: (a, b) => a.model.localeCompare(b.model), cell: (m) => m.model },
      num('requests', t('usage.requests'), (m) => m.requests),
      num('retries', t('usage.retries'), (m) => m.retries),
      num('streamed', t('usage.streamed'), (m) => m.streamed_requests),
      num('promptTokens', t('usage.promptTokens'), (m) => m.prompt_tokens),
      num('completionTokens', t('usage.completionTokens'), (m) => m.completion_tokens),
      num('totalTokens', t('usage.totalTokens'), (m) => m.total_tokens),
    ],
    card: (m) => (
      <div style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 }}>
        <span style={vendorStyle}>{m.vendor}</span>
        <span>{m.model}</span>
        <span>{t('usage.requests')}: {fmtNum(m.requests)} · {t('usage.totalTokens')}: {fmtNum(m.total_tokens)}</span>
      </div>
    ),
  };
}
