// No `'use client'`: imported only by client components, so it is already on the client side of the boundary.

import { useTranslations } from 'next-intl';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { CANVAS_APP_FILTERS, type CanvasAppFilter } from './canvasAppFilter';

const LABEL_KEY = { all: 'filterAll', making: 'filterMaking', live: 'filterLive' } as const satisfies Record<CanvasAppFilter, string>;
const ICON = { all: 'apps', making: 'tools', live: 'globe' } as const satisfies Record<CanvasAppFilter, string>;

/** The All / Making / Live filter over a list of apps: icons, the chosen one with its text. */
export function CanvasAppFilterBar({ value, onChange }: { value: CanvasAppFilter; onChange: (next: CanvasAppFilter) => void }) {
  const t = useTranslations('canvasLibrary.home');
  return (
    <SegmentedControl
      ariaLabel={t('filterLabel')}
      value={value}
      onChange={onChange}
      options={CANVAS_APP_FILTERS.map((filter) => ({ value: filter, label: t(LABEL_KEY[filter]), icon: ICON[filter] }))}
    />
  );
}
