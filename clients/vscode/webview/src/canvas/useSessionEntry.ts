import { useMemo } from 'react';
import { readBoardEntry } from '@/lib/canvas/boardEntry';
import type { InitData } from '../bridge/vscodeBridge';

type Opened = Pick<NonNullable<InitData['session']>, 'focusId' | 'focusRequest' | 'query'>;

/** What the address a session was opened by asks of its board, as the web's own route reads it. */
export function useSessionEntry({ focusId, focusRequest, query }: Opened) {
  return useMemo(() => {
    const entry = readBoardEntry(new URLSearchParams(query), null);
    return {
      surface: entry.surface, prompt: entry.prompt,
      asked: {
        initialFocusId: focusId, focusRequest, initialShareOpen: entry.shareOpen, initialPresent: entry.present,
        initialStarter: entry.starter, initialReading: entry.reading, initialModelComparisonIds: entry.modelComparisonIds,
      },
    };
  }, [focusId, focusRequest, query]);
}
