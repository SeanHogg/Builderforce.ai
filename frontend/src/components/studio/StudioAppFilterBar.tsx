// No `'use client'`: imported only by client components, so it is already on the client side of the boundary.

import { useTranslations } from 'next-intl';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { STUDIO_APP_FILTERS, type StudioAppFilter } from './studioAppFilter';

const LABEL_KEY = { all: 'filterAll', making: 'filterMaking', live: 'filterLive' } as const satisfies Record<StudioAppFilter, string>;

/** The All / Making / Live segmented filter above the apps grid. */
export function StudioAppFilterBar({ value, onChange }: { value: StudioAppFilter; onChange: (next: StudioAppFilter) => void }) {
  const t = useTranslations('studio.home');
  return (
    <SegmentedControl
      ariaLabel={t('filterLabel')}
      value={value}
      onChange={onChange}
      options={STUDIO_APP_FILTERS.map((filter) => ({ value: filter, label: t(LABEL_KEY[filter]) }))}
    />
  );
}
