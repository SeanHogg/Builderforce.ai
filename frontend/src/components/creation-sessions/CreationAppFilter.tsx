// No `'use client'`: imported only by client components, so it is already on the client side of the boundary.

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { CanvasAppFilterBar } from '@/components/creation-canvas/library/CanvasAppFilterBar';
import { APP_STAGE_PARAM, appFilterFromParam, withAppFilter, type CanvasAppFilter } from '@/components/creation-canvas/library/canvasAppFilter';
import { CANVAS_APPS_FILTER, CANVAS_LIBRARY_FILTER_PARAM } from '@/lib/canvas/canvasHost';

/**
 * The library's app filter: "Apps only" (the `?filter=build` narrowing every "your apps" link
 * already uses) and, once on, the All / Making / Live stage filter over those apps. Both live in
 * the URL, so a link can open the library on live apps and the back button undoes a click.
 */
export function CreationAppFilter() {
  const t = useTranslations('canvasLibrary');
  const router = useRouter();
  const pathname = usePathname() || '';
  const params = useSearchParams();
  const appsOnly = params.get(CANVAS_LIBRARY_FILTER_PARAM) === CANVAS_APPS_FILTER;
  const stage = appFilterFromParam(params.get(APP_STAGE_PARAM));

  const go = (apps: boolean, next: CanvasAppFilter) => {
    const query = withAppFilter(new URLSearchParams(params.toString()), apps, next).toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  };

  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 'var(--space-2, 8px) var(--space-3, 12px)', minWidth: 0 }}>
      <button type="button" className="btn btn-secondary" aria-pressed={appsOnly} onClick={() => go(!appsOnly, stage)}>
        {t('appsOnly')}
      </button>
      {appsOnly && <CanvasAppFilterBar value={stage} onChange={(next) => go(true, next)} />}
    </div>
  );
}
