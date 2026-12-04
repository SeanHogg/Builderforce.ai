import { useCallback } from 'react';
import { useFormat } from '@/i18n/useFormat';

/**
 * Formats an issue date (`YYYY-MM-DD`). An issue date is a UTC calendar day, so it is
 * rendered in UTC: formatting it in the reader's zone would show the previous day to
 * anyone west of Greenwich.
 */
export function useBriefDate(): (date: string) => string {
  const fmt = useFormat();
  return useCallback((date) => fmt.dateWith(date, { timeZone: 'UTC', dateStyle: 'long' }), [fmt]);
}
