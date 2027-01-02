/*
 * No `'use client'`: a hook, imported only by the World page's `WholeWorld`.
 */
import { useCallback, useMemo } from 'react';
import { groundPlaceAbsence, useAnsweredPlace, type AgentWorldSurfaceProps } from '@builderforce/knowledge-graph-view';
import { useWorldSessions } from '@/lib/canvas/WorldSessionsContext';
import { useAgentWorldCopy } from '@/lib/knowledge/useAgentWorldCopy';
import { useWholeWorldPlaces } from './useWholeWorldPlaces';

/**
 * The whole World's places (`useWholeWorldPlaces`), each press answered (`useAnsweredPlace`): a place opens in a session, and while the
 * sessions are not read, or cannot be and this device has none of its own, a panel titled with the place says so, as in the editor.
 */
export function useAnsweredPlaces(): Pick<AgentWorldSurfaceProps, 'places' | 'onPlace' | 'objectView'> {
  const { places, onPlace } = useWholeWorldPlaces();
  const sessions = useWorldSessions(null), copy = useAgentWorldCopy();
  const failed = sessions?.unreadable === true && sessions.list.length === 0;
  const absence = groundPlaceAbsence({ phase: failed ? 'failed' : 'none' }, { sessions: failed ? null : sessions });
  const { press, objectView } = useAnsweredPlace(absence, copy);
  const open = useCallback((id: string) => press(places?.find((row) => row.id === id), () => onPlace?.(id)), [onPlace, places, press]);
  return useMemo(() => ({ places, onPlace: open, ...(objectView && { objectView }) }), [objectView, open, places]);
}
