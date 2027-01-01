import { useMemo } from 'react';
import type { AgentWorldSurfaceProps } from '@builderforce/knowledge-graph-view';
import { useFormat } from '@/i18n/useFormat';
import { useWorldRewind, type WorldRewind, type WorldRewindInput } from '@/lib/brain/useWorldRewind';
import { serverSessionOf, useCanvasBoardBridge } from './canvasBoardBridge';

export interface WorldReplayInput extends Pick<WorldRewindInput, 'log' | 'roster' | 'bindings' | 'placeOf'> {
  projectId: number | null;
}

/**
 * The World's past, for its shell: this page's own runs, and what was recorded for the board's project, or for the board alone
 * when it has none. A draft on this device has no records: its World rewinds its own runs and offers no dates.
 */
export function useWorldReplay({ projectId, ...input }: WorldReplayInput): Pick<WorldRewind, 'rewind'> & Pick<AgentWorldSurfaceProps, 'recorded'> {
  const board = useCanvasBoardBridge();
  const sessionId = serverSessionOf(board);
  const target = projectId !== null ? { kind: 'project' as const, projectId } : sessionId ? { kind: 'session' as const, sessionId } : null;
  const { rewind, recorded } = useWorldRewind({ target, ...input });
  const format = useFormat();
  return useMemo(() => ({ rewind, ...(recorded ? { recorded: { ...recorded, formatDay: format.date, formatMoment: format.dateTime } } : {}) }), [rewind, recorded, format]);
}
