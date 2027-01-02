import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { nextAsk, type HostWorldPorts, type WorldAgentsRequest, type WorldGround } from '@builderforce/knowledge-graph-view';
import { WorldSessionsProvider, useWorldSessions } from '@/lib/canvas/WorldSessionsContext';
import { leftTown, townVisited, useTownVisit, useWorldSpot, visitFromWorld } from '@/lib/canvas/worldTown';
import { useLayoutState } from '@/lib/canvas/useWorldLayout';
import { offerWorldSearch } from '@/lib/canvas/worldAsked';
import { useWholeWorldPlaces } from '../worldBoard/useWholeWorldPlaces';
import { WholeWorldBar } from '../worldBoard/WholeWorldBar';
import { WorldAreasProvider, useWorldAreas } from '../worldBoard/worldAreas';
import { useWorldViewsPlace, WorldViewsSlotProvider } from '../worldBoard/worldViewsSlot';
import { useWorldBuild } from '../worldBuild/useWorldBuild';
import { useCarriedNodes } from './carriedNodes';
import { useSessionGone } from './useSessionGone';

const NO_TOWNS: WorldGround['towns'] = [];

interface Props {
  ports: Pick<HostWorldPorts, 'setGround' | 'onGone'>;
  /** The session whose board is drawn here; undefined ⇒ none is, and the whole World is looked at. */
  sessionId: string | undefined;
  /** Whether the person's sessions can be read now. False ⇒ the World says why there is no board instead of showing none. */
  readable: boolean;
}

/**
 * THE GROUND OF A WORLD ITS HOST DRAWS: the same sessions, towns and places as on the web, from the same lists, round the board of the session
 * that is entered. It stands without a board too, so the host has them signed out and while a board is on its way.
 */
export function HostedWorldGround({ children, ...props }: Props & { children: ReactNode }) {
  const { sessionId } = props;
  const here = useMemo(() => (sessionId === undefined ? [] : [sessionId]), [sessionId]);
  return (
    <WorldSessionsProvider here={here} showing={sessionId ?? 'world'}>
      {/* Anew for each session: a host's page never changes its address, which is what tells "New session" that it was followed. */}
      <WorldAreasProvider key={sessionId ?? ''}><WorldViewsSlotProvider><Ground {...props} /></WorldViewsSlotProvider></WorldAreasProvider>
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
  // With a board drawn, the board's World is the one that is built on (`HostedWorldSurface`), and the session's bar stands there.
  const whole = sessionId === undefined, build = useWorldBuild(sessions, whole);
  // In no workspace the ground is this device's own, and signing in is how to arrange the one everybody shares.
  const signedIn = Boolean(useLayoutState().whose);
  const [agentsRequest, setAsked] = useState<WorldAgentsRequest>();
  const openTab = useCallback((tab?: WorldAgentsRequest['tab']) => setAsked({ tab, nonce: nextAsk() }), []);
  const { places: { bar: tools }, portals } = useCarriedNodes({ bar: whole ? <WholeWorldBar openTab={openTab} hosted={{ signedIn }} /> : null });
  const viewsPlace = useWorldViewsPlace();
  const bar = useMemo<WorldGround['bar']>(() => tools && { tools, viewsPlace, onSearchReady: offerWorldSearch }, [tools, viewsPlace]);
  const everywhere = useWholeWorldPlaces({ sessionId, chatBeside: true });
  const ground = useMemo<WorldGround>(() => ({
    sessions, towns, build, whole: everywhere, ...(bar && { bar }), ...(agentsRequest && { agentsRequest }),
    flight: { ...(stages && { stages }), ...(onStage && { onStage }), ...(visit && { visit }), spot, onVisited: townVisited, onVisit: visitFromWorld, onLeftTown: leftTown },
  }), [sessions, towns, build, everywhere, bar, agentsRequest, stages, onStage, visit, spot]);
  useEffect(() => { setGround(ground); }, [ground, setGround]);
  useEffect(() => () => setGround(null), [setGround]);
  return portals;
}
