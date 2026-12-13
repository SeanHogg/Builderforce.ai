/**
 * What the web app hands the ONE code surface (`@builderforce/code-editor`): its Monaco loader (the app's own bundle, never
 * a CDN) and its localized words. Every web code view mounts the surface with these, so the loader and the catalog keys are
 * spelled once.
 */
import { useMemo } from 'react';
import { useTranslations } from 'next-intl';
import type { CodeSurfaceLabels, MonacoLoader } from '@builderforce/code-editor';
import { loadMonacoReact } from './bundledMonaco';

/** The surface's Monaco loader on the web: a separate chunk, loaded on first use. */
export const loadMonaco: MonacoLoader = () => loadMonacoReact();

export function useCodeSurfaceLabels(): CodeSurfaceLabels {
  const t = useTranslations('codeEditor');
  return useMemo(() => ({ loading: t('loading'), loadFailed: t('loadFailed'), retry: t('retry') }), [t]);
}
