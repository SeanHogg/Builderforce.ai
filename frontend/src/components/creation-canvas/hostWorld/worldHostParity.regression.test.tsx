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
  type AgentWorldSurfaceProps, type BoardWorld, type HostRoom, type InteriorSource, type WorldCapabilities, type WorldEditing,
} from '@builderforce/knowledge-graph-view';
import { CanvasBoardBridgeProvider, type CanvasBoardBridge } from '../canvasBoardBridge';
import type { CanvasWorldSurfaceProps } from '../CanvasWorldSurface';
import { hostWorldPorts } from '../testing/hostWorldPorts';

const seen = vi.hoisted(() => ({ props: undefined as unknown }));
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams() }));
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
/** What the page round the web canvas gives its World: the person's sessions while a board is open, and the towns always. */
const onGround = vi.hoisted(() => ({ list: [], towns: [] }));
vi.mock('@/lib/canvas/WorldSessionsContext', () => ({
  useWorldSessions: (entered: string | null) => (entered === null ? null : { list: onGround.list, entered, taken: [], enter: () => undefined, setArea: () => undefined }),
}));
vi.mock('../worldBoard/worldAreas', () => ({ useWorldAreas: () => ({ towns: onGround.towns }) }));
vi.mock('@/lib/team/useTeamRoster', async () => (await import('@/test/emptyTeamRoster')).emptyTeamRosterMock());

import { CanvasWorldSurface } from '../CanvasWorldSurface';
import { HostedWorldSurface, type HostedWorldSurfaceProps } from './HostedWorldSurface';
import { HostWorldProvider } from './hostWorldContext';

type Shown = Partial<Pick<AgentWorldSurfaceProps, 'editing' | 'people' | 'interior' | 'room' | 'recorded' | 'placePanels' | 'tabPanels' | 'controls' | 'sessions' | 'towns' | 'absent'>>;
/** Where each capability arrives in the World. */
const IN_WORLD: Record<keyof WorldCapabilities, (props: Shown) => unknown> = {
  editing: ({ editing }) => editing, people: ({ people }) => people, interior: ({ interior }) => interior, room: ({ room }) => room,
  roomTab: ({ placePanels }) => placePanels?.room, recorded: ({ recorded }) => recorded, sessionAgents: ({ tabPanels }) => tabPanels?.agents,
  controls: ({ controls }) => controls, sessions: ({ sessions }) => sessions, towns: ({ towns }) => towns,
};
/** What the editor does not offer, and says is on the web: it keeps a list of sessions of its own, and has no pages to stand in towns. */
const ON_THE_WEB: readonly (keyof WorldCapabilities)[] = ['sessions', 'towns'];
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
  const ports = useMemo(() => hostWorldPorts({ publish }), []);
  const shown = worldHostProps(hostedWorldContract(published, { phase: 'none' }), { copy: AGENT_WORLD_COPY_EN });
  seen.props = shown;
  // As `HostedWorldBoard` is: what the board publishes does not draw the board again. With no session there is no board.
  const under = useMemo(() => hosted && <HostWorldProvider ports={ports} world={world} log={log}><HostedWorldSurface {...hosted} /></HostWorldProvider>, [ports, hosted]);
  return <>
    {under}
    <aside data-testid="agents">{shown.tabPanels?.agents}</aside>
    <aside data-testid="room">{shown.placePanels?.room}</aside>
    <header data-testid="header">{shown.controls}</header>
  </>;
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
afterEach(cleanup);

describe('regression: one World in every host', () => {
  it.each(['web', 'editor'] as const)('regression: %s offers every capability of the contract', async (host) => {
    const props = await shownBy(host, given);
    for (const name of WORLD_CAPABILITIES) {
      expect(IN_WORLD[name], `${name}: say where it arrives in the World`).toBeTypeOf('function');
      // The web page has the session's controls in its own header.
      if (name === 'controls' && host === 'web') expect(props.controls).toBeUndefined();
      else if (ON_THE_WEB.includes(name) && host === 'editor') expect(IN_WORLD[name](props), name).toBeUndefined();
      else expect(IN_WORLD[name](props), name).toBeTruthy();
    }
    if (host === 'web') { expect(props.absent).toBeUndefined(); return; }
    const { more, ...elsewhere } = props.absent!;
    expect(elsewhere).toEqual({});
    cleanup();
    const told = toldAt(more);
    expect(told.map(([reason]) => reason)).toEqual(['onWeb']);
    for (const words of [AGENT_WORLD_COPY_EN.offerSessions, AGENT_WORLD_COPY_EN.offerTowns]) expect(told[0]![1]).toContain(words);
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
    // The towns are the web app's own pages: they stand there without a session too, and never in the editor.
    expect(web.towns).toBe(onGround.towns);
    expect((await told('editor')).towns).toBeUndefined();
    expect((await told('editor')).missing).toEqual(web.missing);
    expect((await told('editor')).reasons.flat().map(([reason]) => reason)).toEqual(['noSession', 'noSession', 'noSession']);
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
