// No 'use client' directive: rendered only inside the `CreationCanvas` and World page client boundaries.
import { useCallback, useLayoutEffect, useRef, useState, type ReactElement, type ReactNode } from 'react';
import { AgentWorldSurface, WorldProjectSitesContext, type AgentWorldSurfaceProps, type WorldNotice, type WorldProjectSitesSink } from '@builderforce/knowledge-graph-view';
import { useOpenPlaceView } from '@/lib/canvas/placeOverWorld';
import { useLatestRef } from '../hooks/useLatestRef';
import { useCarriedNodes, useCarriedView } from '../hostWorld/carriedNodes';
import type { WorldStage } from './worldStage';

export interface WorldShellProps extends AgentWorldSurfaceProps {
  /** Where the World's sites go; null ⇒ its own project menu has them. */
  sitesSink: WorldProjectSitesSink | null;
}

/** The World as the web app draws it: the shared shell, its sites given to the page's own header. */
export function WorldShell({ sitesSink, ...world }: WorldShellProps) {
  return <WorldProjectSitesContext.Provider value={sitesSink}><AgentWorldSurface {...world} /></WorldProjectSitesContext.Provider>;
}

/** The shell's ONE World, with the page that is open over it in its left panel. */
function StageShell(props: WorldShellProps) {
  return <WorldShell {...props} place={useOpenPlaceView()} />;
}

const NO_HEADER: AgentWorldSurfaceProps['header'] = { tools: null };

/**
 * The World between two sessions: the ground, the towns, every session where it is and the camera over the one that was left. Nothing
 * of that session's own is in it: no objects, people, agents, panel, prompt, or a way to change any of them.
 */
function heldWorld({ copy, stageLabels, site, siteName, sessions, towns, stages, spot, replayHistory, replay, initialTab, initiallyOpen }: WorldShellProps, stage: ReactNode): WorldShellProps {
  return { sitesSink: null, stage, copy, stageLabels, site, siteName, sessions, towns, stages, spot, replayHistory, replay, initialTab, initiallyOpen, header: NO_HEADER, interactive: false };
}

const reviewName = ({ id }: WorldNotice) => `review:${id}`;

/**
 * The World of the page or board on show, drawn on the shell's ONE stage (`worldStage.tsx`) instead of here, so the 3D stage goes on
 * when another is shown. Only its place stands here. What in it is the board's own (the composer, an opened object, the details) is
 * drawn from here into the World's panels, as for a host that draws the World itself (`HostedWorldSurface`), and keeps the board's state.
 * `resting`: the 3D stage without anything of the board's, for when the board goes.
 */
export function StagedWorld({ on, world, resting }: { on: WorldStage; world: WorldShellProps; resting: ReactNode }): ReactElement {
  const [owner] = useState(() => ({}));
  const place = useRef<HTMLDivElement>(null);
  const { prompt, session, tabPanels, placePanels, notices } = world;
  // The World stands in the board's own element, so what is carried into it has the board's colours already.
  const { places: at, portals } = useCarriedNodes<string>({
    prompt,
    sessionDetails: session?.details,
    sessionTools: session?.tools,
    sessionShare: session?.share,
    agents: tabPanels?.agents,
    sessions: tabPanels?.sessions,
    room: placePanels?.room,
    ...Object.fromEntries((notices ?? []).flatMap((notice) => (notice.review ? [[reviewName(notice), notice.review.body] as const] : []))),
  }, null);
  const view = useCarriedView(world.objectView, null);
  const drawn = (
    <StageShell
      {...world}
      prompt={at.prompt}
      {...(session && { session: { ...session, details: at.sessionDetails, tools: at.sessionTools, share: at.sessionShare } })}
      tabPanels={{ ...tabPanels, agents: at.agents, ...(at.sessions && { sessions: at.sessions }) }}
      placePanels={{ ...placePanels, room: at.room }}
      notices={(notices ?? []).map((notice) => (notice.review ? { ...notice, review: { ...notice.review, body: at[reviewName(notice)] ?? notice.review.body } } : notice))}
      objectView={view.view}
    />
  );
  const last = useLatestRef({ world, resting });
  const held = useCallback(() => <StageShell {...heldWorld(last.current.world, last.current.resting)} />, [last]);
  // Layout effects: the World is where it belongs, and is the right session's, before anything is painted.
  useLayoutEffect(() => { on.show(owner, drawn); });
  useLayoutEffect(() => () => on.leave(owner, held()), [held, on, owner]);
  useLayoutEffect(() => (place.current ? on.place(place.current) : undefined), [on]);
  return <>
    <div ref={place} style={PLACE} data-testid="world-place" />
    {portals}{view.portals}
  </>;
}

/** As the World's own shell: it fills a column, and a plain box as high as that is. */
const PLACE = { position: 'relative', display: 'flex', flexDirection: 'column', flex: '1 1 auto', minWidth: 0, minHeight: 0, width: '100%', height: '100%' } as const;
