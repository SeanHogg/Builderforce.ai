// @vitest-environment jsdom
/**
 * ONE World: the web canvas, and a host that draws the World itself (the editor), given the same board, both put the same
 * capabilities in the World, or tell the person the same reason. A capability added to the contract fails here until both supply it.
 */
import { useMemo, useState, type ReactElement, type ReactNode } from 'react';
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { emptyReplayLog, initialWorld } from '@builderforce/agent-world';
import { defaultCanvasRoomDesign } from '@builderforce/creation-canvas-contract';
import {
  AGENT_WORLD_COPY_EN, WORLD_CAPABILITIES, hostedWorldContract, worldHostProps,
  type AgentWorldSurfaceProps, type BoardWorld, type HostRoom, type InteriorSource, type WorldCapabilities, type WorldEditing, type WorldGround,
} from '@builderforce/knowledge-graph-view';
import { CanvasBoardBridgeProvider, type CanvasBoardBridge } from '../canvasBoardBridge';
import type { CanvasWorldSurfaceProps } from '../CanvasWorldSurface';
import { everyWorldPlaceIds } from '../testing/everyWorldPlaceIds';
import { hostWorldPorts } from '../testing/hostWorldPorts';

const seen = vi.hoisted(() => ({ props: undefined as unknown }));
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams() }));
vi.mock('@/components/navigation/useNewCanvas', () => ({ useNewCanvas: () => ({ newCanvas: vi.fn() }) }));
vi.mock('@/lib/worldReplayApi', () => ({ worldReplayApi: { read: () => new Promise(() => undefined) } }));
vi.mock('@builderforce/knowledge-graph-view', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@builderforce/knowledge-graph-view')>()),
  KnowledgeGraphView: () => null,
  AgentWorldSurface: (props: unknown) => { seen.props = props; return null; },
}));
vi.mock('@builderforce/knowledge-browser', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@builderforce/knowledge-browser')>()),
  createKnowledgeSource: () => ({ dispose: vi.fn() }),
}));
vi.mock('./WorldSessionControls', () => ({ WorldSessionControls: () => <p>controls</p> }));
/** What stands round the canvas in both hosts: the person's sessions while a board is open, and the towns always. */
const onGround = vi.hoisted(() => ({ list: [], towns: [{ id: 'make', name: 'Make', hue: 'areaMake', places: [], lead: { id: 'cto', name: 'CTO', area: 'make', is: (ref: string) => ref === 'cto' } }] }));
vi.mock('@/lib/canvas/WorldSessionsContext', async () => {
  const { useMemo: kept } = await import('react');
  return {
    WorldSessionsProvider: ({ children }: { children: ReactNode }) => children,
    useWorldSessions: (entered: string | null) => kept(() => (entered === null ? null : { list: onGround.list, entered, taken: [], enter: () => undefined, setArea: () => undefined }), [entered]),
  };
});
vi.mock('../worldBoard/worldAreas', () => ({ WorldAreasProvider: ({ children }: { children: ReactNode }) => children, useWorldAreas: () => ({ towns: onGround.towns }) }));
vi.mock('@/lib/team/useTeamRoster', async () => (await import('@/test/emptyTeamRoster')).emptyTeamRosterMock());

import { CanvasWorldSurface } from '../CanvasWorldSurface';
import { HostedWorldGround } from './HostedWorldGround';
import { HostedWorldSurface, type HostedWorldSurfaceProps } from './HostedWorldSurface';
import { HostWorldProvider } from './hostWorldContext';
import { useWholeWorldPlaces } from '../worldBoard/useWholeWorldPlaces';
import { WholeWorldBar } from '../worldBoard/WholeWorldBar';
import { WorldViewsSlotProvider } from '../worldBoard/worldViewsSlot';
import { leaveBuild, startBuild } from '../worldBuild/worldBuildStore';
import { creationSessionsApi } from '@/lib/builderforceApi';
import { openWorldLayout, readLayoutAgain, worldLayoutState } from '@/lib/canvas/worldLayoutStore';

type Shown = Partial<Pick<AgentWorldSurfaceProps, 'editing' | 'people' | 'interior' | 'room' | 'recorded' | 'placePanels' | 'tabPanels' | 'controls' | 'sessions' | 'towns' | 'build' | 'absent' | 'places' | 'onPlace'>>;
/** Where each capability arrives in the World. */
const IN_WORLD: Record<keyof WorldCapabilities, (props: Shown) => unknown> = {
  editing: ({ editing }) => editing, people: ({ people }) => people, interior: ({ interior }) => interior, room: ({ room }) => room,
  roomTab: ({ placePanels }) => placePanels?.room, recorded: ({ recorded }) => recorded, sessionAgents: ({ tabPanels }) => tabPanels?.agents,
  controls: ({ controls }) => controls, sessions: ({ sessions }) => sessions, towns: ({ towns }) => towns,
  build: ({ build }) => build,
};
/** What is said to be missing at one place: each reason with its words. */
function toldAt(place: ReactNode): (string | null | undefined)[][] {
  render(<>{place}</>);
  const lines = [...screen.getByTestId('agent-world-not-offered').children].map((line) => [(line as HTMLElement).dataset.reason, line.textContent]);
  cleanup();
  return lines;
}

const room = { design: defaultCanvasRoomDesign(), onChange: vi.fn(), readModel: async () => new ArrayBuffer(0), modelProblem: () => null } as HostRoom;
const board = { sessionId: 's1', title: 'One', persistence: 'local', settled: true, objects: [], agentNodes: [], edits: null, viewer: null, notice: vi.fn() } as unknown as CanvasBoardBridge;
const world = initialWorld();
const log = emptyReplayLog();
const given: HostedWorldSurfaceProps = {
  projectId: 7, sessionId: 's1', canRun: false, occupants: [{ userId: 'ann', displayName: 'Ann' }],
  editing: { editable: true, selected: [] } as unknown as WorldEditing, interior: { locale: 'en' } as unknown as InteriorSource,
  room, roomDesigner: <p>room</p>,
};

/** A host as the editor is one: it draws what the board publishes, and adds nothing of its own. */
function Editor({ hosted }: { hosted: HostedWorldSurfaceProps | null }) {
  const [published, publish] = useState<BoardWorld | null>(null);
  const [ground, setGround] = useState<WorldGround | null>(null);
  const ports = useMemo(() => hostWorldPorts({ publish, setGround }), []);
  const shown = worldHostProps(hostedWorldContract(published, { phase: 'none' }, {}, ground), { copy: AGENT_WORLD_COPY_EN });
  const standing = published ?? ground?.whole;
  seen.props = { ...shown, ...(standing && { places: standing.places, onPlace: standing.onPlace }) };
  // As `HostedWorldBoard` is: what the board publishes does not draw the board again. With no session there is no board.
  const under = useMemo(() => <HostedWorldGround ports={ports} sessionId={hosted?.sessionId} readable>
    {hosted && <HostWorldProvider ports={ports} world={world} log={log}><HostedWorldSurface {...hosted} /></HostWorldProvider>}
  </HostedWorldGround>, [ports, hosted]);
  return <>
    {under}
    <aside data-testid="agents">{shown.tabPanels?.agents}</aside>
    <aside data-testid="room">{shown.placePanels?.room}</aside>
    <header data-testid="header">{shown.controls}</header>
    {/* As the stage draws it: where no board is, the ground's own bar. */}
    <div className="aw-shell"><div className="aw-stage" />{!published && ground?.bar?.tools}</div>
  </>;
}

/** The web's World with no session entered, as `WholeWorld` draws it, and the bar over it. */
const WebBar = () => <div data-canvas-shell=""><div className="aw-stage" /><WorldViewsSlotProvider><WholeWorldBar openTab={vi.fn()} /></WorldViewsSlotProvider></div>;
function WebWhole() {
  return <CanvasWorldSurface projectId={null} library={<p>sessions</p>} {...useWholeWorldPlaces()} />;
}

const BARE: CanvasWorldSurfaceProps = { projectId: null };
/** Both hosts with the same board: the web canvas takes of it what `HostedWorldSurface` does. */
const HOSTS = {
  web: (props: HostedWorldSurfaceProps | null): ReactElement => <CanvasWorldSurface {...(props ? { ...props, editing: given.editing as WorldEditing } : BARE)} />,
  editor: (props: HostedWorldSurfaceProps | null): ReactElement => <Editor hosted={props} />,
};
const shownBy = async (host: keyof typeof HOSTS, props: HostedWorldSurfaceProps | null): Promise<Shown> => {
  const tree = HOSTS[host](props);
  await act(async () => { render(props ? <CanvasBoardBridgeProvider value={board}>{tree}</CanvasBoardBridgeProvider> : tree); });
  return seen.props as Shown;
};

beforeEach(() => { seen.props = undefined; });
afterEach(() => { cleanup(); leaveBuild(); openWorldLayout(null); });

/** Somebody is signed in to a workspace whose ground they may change: what the sessions' provider, a stand-in here, opens and reads. */
async function inWorkspace(whose = 'ann:t'): Promise<void> {
  const read = vi.spyOn(creationSessionsApi, 'worldLayout').mockResolvedValue({ layout: worldLayoutState().layout, canEdit: true });
  openWorldLayout(whose);
  await readLayoutAgain(whose);
  read.mockRestore();
}

describe('regression: Build is the same in every host', () => {
  /** With a session's board, and the whole World with none. */
  const WORLDS: Record<string, () => ReactElement | Promise<ReactElement>> = {
    'the web, in a session': () => HOSTS.web(given),
    'the web, over the whole World': () => <CanvasWorldSurface projectId={null} library={<p>sessions</p>} />,
    'the editor, in a session': () => HOSTS.editor(given),
    // The Build button is this World's own, and ends Build for who may not change the ground.
    'the editor, with no board': async () => { await inWorkspace(); return HOSTS.editor(null); },
  };
  const draw = async (tree: ReactElement) => { await act(async () => { render(<CanvasBoardBridgeProvider value={board}>{tree}</CanvasBoardBridgeProvider>); }); };
  const build = () => (seen.props as Shown).build;

  it.each(Object.keys(WORLDS))('regression: %s has the ground as it is laid out, and the tool while Build is on', async (name) => {
    await draw(await WORLDS[name]!());
    expect(build()!.layout).toBe(worldLayoutState().layout);
    expect(build()!.tool).toBeNull();
    act(() => startBuild('landscape'));
    expect(build()!.tool).toMatchObject({ mode: 'landscape', paint: null, picked: null, carry: null });
    act(() => build()!.tool!.leave());
    expect(build()!.tool).toBeNull();
  });

  it('regression: a World that is not the page\'s own is not built on', async () => {
    await draw(<CanvasWorldSurface {...BARE} />);
    act(() => startBuild());
    expect(build()!.tool).toBeNull();
  });

  it('regression: where no board is every host has the same bar, with Build in it and not in the header, and signed out it says why it cannot be used', async () => {
    const row = () => [...screen.getByTestId('world-object-bar').querySelectorAll('[data-iconbar-item]')].map((item) => item.getAttribute('data-iconbar-item'));
    await act(async () => { render(<WebBar />); });
    const web = row();
    expect(web).toContain('build');
    cleanup();
    await draw(HOSTS.editor(null));
    expect(row()).toEqual(web);
    expect(screen.getByTestId('header')).toBeEmptyDOMElement();
    const button = screen.getByTestId('world-build');
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(button.title).not.toBe('');
    act(() => button.click());
    expect(build()!.tool).toBeNull();
  });
});

describe('regression: one World in every host', () => {
  it.each(['web', 'editor'] as const)('regression: %s offers every capability of the contract', async (host) => {
    const props = await shownBy(host, given);
    for (const name of WORLD_CAPABILITIES) {
      expect(IN_WORLD[name], `${name}: say where it arrives in the World`).toBeTypeOf('function');
      // The web page has the session's controls in its own header.
      if (name === 'controls' && host === 'web') expect(props.controls).toBeUndefined();
      else expect(IN_WORLD[name](props), name).toBeTruthy();
    }
    expect(props.absent).toBeUndefined();
  });

  it('regression: with no session both hosts leave out the same things, and tell the same reason in the same places', async () => {
    const told = async (host: keyof typeof HOSTS) => {
      const { placePanels, absent, ...props } = await shownBy(host, null);
      cleanup();
      const reasons = [placePanels?.room, absent?.more, absent?.timeline].map(toldAt);
      return { reasons, towns: props.towns, missing: (['editing', 'people', 'interior', 'room', 'recorded', 'controls', 'sessions'] as const).filter((name) => !props[name]) };
    };
    const web = await told('web');
    expect(web.reasons.flat().map(([reason]) => reason)).toEqual(['noSession', 'noSession', 'noSession']);
    expect(web.missing).toHaveLength(7);
    // The towns are the product's own places: they stand without a session too, in every host.
    expect(web.towns).toBe(onGround.towns);
    const editor = await told('editor');
    expect(editor.towns).toBe(onGround.towns);
    // The whole World's Build button is in its bar in every host, so the header has none.
    expect(editor.missing).toEqual(web.missing);
    expect(editor.reasons.flat().map(([reason]) => reason)).toEqual(['noSession', 'noSession', 'noSession']);
  });

  it('regression: with no board open the same places stand in both, each to be pressed; the editor has its chat beside the World', async () => {
    await act(async () => { render(<WebWhole />); });
    const web = (seen.props as Shown).places!;
    expect(web.map(({ id, landmark }) => [id, landmark])).toEqual(everyWorldPlaceIds('room'));
    cleanup();
    const editor = await shownBy('editor', null);
    expect(editor.places).toEqual(web.filter(({ id }) => id !== 'canvas:chat'));
    expect(editor.onPlace).toBeTypeOf('function');
  });

  it.each(['web', 'editor'] as const)('regression: %s gives the World the leads of its towns, with no board and with one', async (host) => {
    for (const props of [null, given]) {
      const { towns } = await shownBy(host, props);
      expect(towns?.map(({ lead }) => lead?.name)).toEqual(['CTO']);
      cleanup();
    }
  });

  it('regression: the same people stand in both, and the session\'s agents are drawn in the host\'s own panel', async () => {
    const web = await shownBy('web', given);
    cleanup();
    const editor = await shownBy('editor', given);
    expect(editor.people).toEqual(web.people);
    expect(screen.getByTestId('agents').textContent).not.toBe('');
  });

  it('regression: the office is the same one in both: the session\'s room, with the canvas\'s own Room design tab', async () => {
    const web = await shownBy('web', given);
    expect(web.room).toBe(room);
    cleanup();
    const editor = await shownBy('editor', given);
    expect(editor.room).toBe(room);
    expect(screen.getByTestId('room').textContent).toBe('room');
  });

  it('regression: where the page has no header of its own, the session\'s controls stand in the World\'s', async () => {
    await shownBy('editor', given);
    expect(screen.getByTestId('header').textContent).toBe('controls');
  });
});
