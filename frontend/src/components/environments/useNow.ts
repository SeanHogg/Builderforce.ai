import { useClock } from '@/lib/useClock';

/** The clock, re-read every `intervalMs` while mounted: the shared `useClock`, named for the Environments console. */
export function useNow(intervalMs: number): number {
  return useClock(intervalMs);
}
