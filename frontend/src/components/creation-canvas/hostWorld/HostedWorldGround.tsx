import { useEffect, useMemo, type ReactNode } from 'react';
import type { HostWorldPorts, WorldGround } from '@builderforce/knowledge-graph-view';
import { WorldSessionsProvider, useWorldSessions } from '@/lib/canvas/WorldSessionsContext';
import { leftTown, townVisited, useTownVisit, useWorldSpot, visitFromWorld } from '@/lib/canvas/worldTown';
import { WorldAreasProvider, useWorldAreas } from '../worldBoard/worldAreas';

const NO_TOWNS: WorldGround['towns'] = [];

interface Props {
  ports: Pick<HostWorldPorts, 'setGround'>;
  /** The session whose board is drawn here; undefined ⇒ none is, and the whole World is looked at. */
  sessionId: string | undefined;
  /** Whether the person's sessions can be read now. False ⇒ the World says why there is no board instead of showing none. */
  readable: boolean;
}

/**
 * THE GROUND OF A WORLD ITS HOST DRAWS: the same sessions and towns as on the web, from the same lists, round the board of the session
 * that is entered. It stands without a board too, so the host has them signed out and while a board is on its way.
 */
export function HostedWorldGround({ children, ...props }: Props & { children: ReactNode }) {
  const { sessionId } = props;
  const here = useMemo(() => (sessionId === undefined ? [] : [sessionId]), [sessionId]);
  return (
    <WorldSessionsProvider here={here} showing={sessionId ?? 'world'}>
      {/* Anew for each session: a host's page never changes its address, which is what tells "New session" that it was followed. */}
      <WorldAreasProvider key={sessionId ?? ''}><Ground {...props} /></WorldAreasProvider>
      {children}
    </WorldSessionsProvider>
  );
}

function Ground({ ports, sessionId, readable }: Props) {
  const { setGround } = ports;
  const read = useWorldSessions(sessionId ?? null);
  const { towns = NO_TOWNS, stages, onStage } = useWorldAreas();
  const visit = useTownVisit(true);
  const spot = useWorldSpot(true);
  const sessions = readable ? read : null;
  const ground = useMemo<WorldGround>(() => ({
    sessions, towns,
    flight: { ...(stages && { stages }), ...(onStage && { onStage }), ...(visit && { visit }), spot, onVisited: townVisited, onVisit: visitFromWorld, onLeftTown: leftTown },
  }), [sessions, towns, stages, onStage, visit, spot]);
  useEffect(() => { setGround(ground); }, [ground, setGround]);
  useEffect(() => () => setGround(null), [setGround]);
  return null;
}
