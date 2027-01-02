/*
 * No `'use client'`: a hook, imported only from inside the canvas's client boundary.
 */
import { useEffect, useMemo } from 'react';
import { isManaged, layoutRefusalText, type BuildTool, type ChangeLayout, type DecorGround, type WorldBuild, type WorldSessions } from '@builderforce/knowledge-graph-view';
import { useLayoutState } from '@/lib/canvas/useWorldLayout';
import { worldLayoutState } from '@/lib/canvas/worldLayoutStore';
import { useAgentWorldCopy } from '@/lib/knowledge/useAgentWorldCopy';
import { boardMoved, changeLayout, followSessionSteps, followStepsTakenBack, keepHistoryOf, setHistoryPorts } from './buildHistory';
import { emptyHand, leaveBuild, offerMovables, pickPiece, putDownCarried, sayInBuild, useBuildState } from './worldBuildStore';

/** Two people who put something down in the same moment give it two names. */
const newDecoration = (): string => `d-${crypto.randomUUID()}`;

const change: ChangeLayout = (patch, along) => { void changeLayout(patch, along); };
/** What goes along with a session that is moved, in Build or out of it. */
const DECORATIONS: DecorGround = { now: () => worldLayoutState().layout, change };

/**
 * Where the workspace has things on the ground, and Build while it is on: the ONE source of `WorldCapabilities.build`, for every World.
 * `tools`: this World is the one on show and has the bar; any other World shows the ground and is not built on.
 */
export function useWorldBuild(sessions: WorldSessions | null | undefined, tools: boolean): WorldBuild {
  const { layout, canEdit, whose } = useLayoutState();
  const { on, mode, paint, picked, carry } = useBuildState();
  const copy = useAgentWorldCopy();
  const building = tools && on;
  const managed = sessions && isManaged(sessions) ? sessions : null, desk = managed?.manage.desk, entered = sessions?.entered ?? null;

  // The last steps can be taken back after Build is left too, for as long as it is the same ground.
  useEffect(() => { if (tools) keepHistoryOf(`${whose ?? ''}/${entered ?? ''}`); }, [tools, whose, entered]);
  useEffect(() => {
    if (!tools) return undefined;
    setHistoryPorts({ refused: ({ refusal }) => sayInBuild(refusal ? layoutRefusalText(refusal, copy) : copy.sessionFailed) });
    return () => setHistoryPorts({ refused: () => undefined });
  }, [tools, copy]);
  useEffect(() => { if (tools) setHistoryPorts({ sessions: managed }); }, [tools, managed]);
  useEffect(() => (building && desk ? followSessionSteps(desk) : undefined), [building, desk]);
  useEffect(() => (tools && desk ? followStepsTakenBack(desk) : undefined), [tools, desk]);
  useEffect(() => {
    if (!tools || !desk || !canEdit) return undefined;
    desk.decorations = DECORATIONS;
    return () => { desk.decorations = null; };
  }, [tools, desk, canEdit]);
  // The World went with Build still on: nobody comes back to half a step.
  useEffect(() => (tools ? () => { leaveBuild(); setHistoryPorts({ sessions: null }); } : undefined), [tools]);

  const tool = useMemo<BuildTool | null>(() => (building ? {
    mode, paint, picked, carry,
    change,
    add: (piece) => change({ decor: { [newDecoration()]: piece } }),
    pick: pickPiece, offers: offerMovables, carried: putDownCarried, movedObjects: boardMoved, drop: emptyHand, leave: leaveBuild, say: sayInBuild,
  } : null), [building, mode, paint, picked, carry]);
  return useMemo(() => ({ layout, canLayout: canEdit, tool }), [layout, canEdit, tool]);
}
