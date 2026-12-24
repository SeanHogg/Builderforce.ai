import { BarChart, type BarDatum } from '@/components/charts/BarChart';
import { DonutChart } from '@/components/charts/DonutChart';
import { colorAt } from '@/components/charts/chartColors';
import { WidgetMuted } from '@/components/widgets/widgetBody';
import { useInsightFormat } from '@/components/insights/format';
import { useTranslations } from 'next-intl';

/** Rank once per item. Preserve source order on ties and color by final rank. */
export function topBars<T>(items: T[], value: (t: T) => number, label: (t: T) => string, key: (t: T) => string, color?: (t: T, i: number) => string, n = 8): BarDatum[] {
  return items.map(item => ({ item, score: value(item) }))
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, n)
    .map(({ item, score }, i) => ({ key: key(item), label: label(item), value: score, color: color ? color(item, i) : colorAt(i) }));
}

type Source<T> = { data?: T | null; error?: string | null };

export function rankedCard<T>(useSource: () => Source<T>, options: {
  bars: (data: T) => BarDatum[]; empty: string; title: string;
  unit?: 'int' | 'usd'; loading?: 'loading' | 'emp.loading';
}) {
  const { bars, empty, title, unit = 'int', loading = 'loading' } = options;
  return function RankedBars() {
    const source = useSource();
    const format = useInsightFormat()[unit];
    const t = useTranslations('components');
    if (source.error || !source.data) return <WidgetMuted>{source.error || t(loading)}</WidgetMuted>;
    const data = bars(source.data);
    return data.length ? <BarChart data={data} formatValue={(v) => format(v)} ariaLabel={t(title)} /> : <WidgetMuted>{t(empty)}</WidgetMuted>;
  };
}

export function GroupedDonut<T>({ source, group, empty, center, titleKey, label, ordered }: {
  source: Source<T[]>; group: (row: T) => string; empty: string; center: string; titleKey: string;
  label?: (key: string) => string; ordered?: boolean;
}) {
  const { int } = useInsightFormat();
  const t = useTranslations('components');
  const { data, error } = source;
  if (error || !data?.length) return <WidgetMuted>{error || t(data ? empty : 'loading')}</WidgetMuted>;
  const counts = new Map<string, number>();
  for (const row of data) {
    const key = group(row);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const entries = [...counts];
  if (!ordered) entries.sort((a, b) => b[1] - a[1]);
  const segments = entries.map(([key, value], i) => ({ key, value, label: label ? label(key) : key, color: colorAt(i) }));
  return <DonutChart segments={segments} centerValue={int(data.length)} centerLabel={t(center)} formatValue={(v) => int(v)} ariaLabel={t(titleKey)} />;
}
