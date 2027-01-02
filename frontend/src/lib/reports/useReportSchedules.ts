import { useCallback, useEffect } from 'react';
import { useSessionState } from '@/lib/useSessionState';
import {
  reportSchedulesApi,
  type CreateReportScheduleInput,
  type ReportSchedule,
  type UpdateReportScheduleInput,
} from './reportSchedulesApi';

/*
 * No `'use client'`: a hook module marks no boundary (the `lib/useTheme.ts`
 * convention) — it runs inside whichever client component calls it.
 */

export interface ReportSchedulesState {
  schedules: ReportSchedule[];
  loading: boolean;
  /** The last read's rejection, raw — `<SectionError>` decides how to show it. */
  error: unknown;
  create: (input: CreateReportScheduleInput) => Promise<ReportSchedule>;
  update: (id: string, patch: UpdateReportScheduleInput) => Promise<ReportSchedule>;
  remove: (id: string) => Promise<void>;
}

type Reading = Pick<ReportSchedulesState, 'schedules' | 'loading' | 'error'>;
const UNREAD: Reading = { schedules: [], loading: true, error: null };
const unread = () => UNREAD;

/**
 * The report schedules a workspace delivers, with the three writes the API
 * takes. A write re-reads the list (the client invalidates its own key), so the
 * panel shows what the server stored — including the `nextRunAt` it computed —
 * rather than an optimistic guess at it.
 */
export function useReportSchedules(): ReportSchedulesState {
  const [{ schedules, loading, error }, setReading] = useSessionState(unread);

  const reload = useCallback(async () => {
    try {
      const next = await reportSchedulesApi.list();
      setReading(() => ({ schedules: next, loading: false, error: null }));
    } catch (cause) {
      setReading((was) => ({ ...was, loading: false, error: cause }));
    }
  }, [setReading]);

  useEffect(() => { void reload(); }, [reload]);

  const create = useCallback(async (input: CreateReportScheduleInput) => {
    const created = await reportSchedulesApi.create(input);
    await reload();
    return created;
  }, [reload]);

  const update = useCallback(async (id: string, patch: UpdateReportScheduleInput) => {
    const updated = await reportSchedulesApi.update(id, patch);
    await reload();
    return updated;
  }, [reload]);

  const remove = useCallback(async (id: string) => {
    await reportSchedulesApi.remove(id);
    await reload();
  }, [reload]);

  return { schedules, loading, error, create, update, remove };
}
