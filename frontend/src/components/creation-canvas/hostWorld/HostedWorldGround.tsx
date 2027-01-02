import { useEffect, useMemo, type ReactNode } from 'react';
import type { HostWorldPorts, WorldGround } from '@builderforce/knowledge-graph-view';
import { WorldSessionsProvider, useWorldSessions } from '@/lib/canvas/WorldSessionsContext';
import { leftTown, townVisited, useTownVisit, useWorldSpot, visitFromWorld } from '@/lib/canvas/worldTown';
import { useLayoutState } from '@/lib/canvas/useWorldLayout';
import { WorldAreasProvider, useWorldAreas } from '../worldBoard/worldAreas';
import { useWorldBuild } from '../worldBuild/useWorldBuild';
import { WholeWorldBuild } from '../worldBuild/WholeWorldBuild';
import { useCarriedNodes } from './carriedNodes';
import { useSessionGone } from './useSessionGone';

const NO_TOWNS: WorldGround['towns'] = [];
/** A host's page has one World, its own. */
const stageOfHost = () => document.querySelector('.aw-shell .aw-stage');

interface Props {
  ports: Pick<HostWorldPorts, 'setGround' | 'onGone'>;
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
  const { setGround, onGone } = ports;
  const read = useWorldSessions(sessionId ?? null);
  useSessionGone(read, sessionId, onGone);
  const { towns = NO_TOWNS, stages, onStage } = useWorldAreas();
  const visit = useTownVisit(true);
  const spot = useWorldSpot(true);
  const sessions = readable ? read : null;
  // With a board drawn, the board's World is the one that is built on (`HostedWorldSurface`), and its bar has the button.
  const whole = sessionId === undefined, build = useWorldBuild(sessions, whole);
  // In no workspace the ground is this device's own, and signing in is how to arrange the one everybody shares.
  const signedIn = Boolean(useLayoutState().whose);
  const { places, portals } = useCarriedNodes({ build: whole ? <WholeWorldBuild signedIn={signedIn} stageOf={stageOfHost} /> : null }), controls = places.build;
  const ground = useMemo<WorldGround>(() => ({
    sessions, towns, build, ...(controls && { controls }),
    flight: { ...(stages && { stages }), ...(onStage && { onStage }), ...(visit && { visit }), spot, onVisited: townVisited, onVisit: visitFromWorld, onLeftTown: leftTown },
  }), [sessions, towns, build, controls, stages, onStage, visit, spot]);
  useEffect(() => { setGround(ground); }, [ground, setGround]);
  useEffect(() => () => setGround(null), [setGround]);
  return portals;
}
