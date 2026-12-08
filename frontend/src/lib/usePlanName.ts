// No `'use client'`: this module exports a hook, not a component, so a directive marks no boundary.

import { useTranslations } from 'next-intl';

/**
 * The plan-name lookup shared by every surface that names a tier ("Free", "Pro", "Teams").
 * The names live ONCE, in `common.plan.*`; a tier the catalog does not know (a plan added
 * server-side ahead of the copy) falls back to its raw key, title-cased, rather than throwing.
 *
 *   const planName = usePlanName();
 *   planName('pro');          // "Pro"
 *   planName(undefined);      // ''
 */
export function usePlanName(): (plan: string | null | undefined) => string {
  const t = useTranslations('common');
  return (plan) => {
    if (!plan) return '';
    const key = `plan.${plan}` as 'plan.free';
    return t.has(key) ? t(key) : plan.replace(/^./, (ch) => ch.toUpperCase());
  };
}
