// @vitest-environment jsdom
/** A board whose host draws the World: it hands its World over, and what the host shows of it stays the canvas's. */
import { createContext, useContext } from 'react';
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RUN_COMMAND_TOOL } from '@builderforce/agent-tools';
import { appendReplay, emptyReplayLog, foldProtocol, initialWorld, rewindReplay, type ProtocolEvent, type WorldState } from '@builderforce/agent-world';
import { defaultCanvasRoomDesign } from '@builderforce/creation-canvas-contract';
import { notOffered, type BoardWorld, type HostRoom, type HostWorldPorts, type InteriorSource } from '@builderforce/knowledge-graph-view';
import { TERMINAL_PLACE_ID, objectPlaceId } from '@/lib/canvas/worldPlaceIds';
import { hostWorldPorts } from '../testing/hostWorldPorts';
import { useCarriedNodes } from './carriedNodes';
import { HostedWorldSurface, type HostedWorldSurfaceProps } from './HostedWorldSurface';
import { HostWorldProvider, type HostWorldNow } from './hostWorldContext';
import { worldOfBoth } from './worldOfBoth';

vi.mock('@/lib/team/useTeamRoster', async () => (await import('@/test/emptyTeamRoster')).emptyTeamRosterMock());

afterEach(cleanup);

const joined = (state: WorldState, agentId: string, name: string) =>
  foldProtocol(state, { type: 'agent.joined', agentId, role: name, name, source: 'chat' }, { seq: 0, ts: 0 });
const asked = (state: WorldState, agentId: string, askId: string) =>
  foldProtocol(state, { type: 'agent.waiting', kind: 'approval', agentId, askId, question: askId, options: [] }, { seq: 0, ts: 0 });

const world = joined(initialWorld(), 'chat:1', 'Mine');
/** A board always gives these. */
const given: HostedWorldSurfaceProps = {
  projectId: null, room: { design: defaultCanvasRoomDesign(), onChange: vi.fn(), readModel: async () => new ArrayBuffer(0) } as unknown as HostRoom, roomDesigner: <p>room</p>,
  editing: notOffered('viewOnly'), interior: { locale: 'en' } as unknown as InteriorSource,
};
const mount = (props: Partial<HostedWorldSurfaceProps>, { world: shown = world, log = emptyReplayLog() }: Partial<HostWorldNow> = {}) => {
  const publish = vi.fn<HostWorldPorts['publish']>();
  const ports = hostWorldPorts({ publish });
  const tree = (more: Partial<HostedWorldSurfaceProps>) =>
    <HostWorldProvider ports={ports} world={shown} log={log}><HostedWorldSurface {...given} {...props} {...more} /></HostWorldProvider>;
  const view = render(tree({}));
  return { publish, last: () => publish.mock.lastCall?.[0] as BoardWorld, again: (more: Partial<HostedWorldSurfaceProps>) => view.rerender(tree(more)), unmount: view.unmount };
};

it('regression: the host is given the World with its own agents in it, and is told when the board goes', () => {
  const places = [{ id: 'object:note', title: 'Note' }];
  const { last, publish, unmount } = mount({ places });
  expect(last().places).toBe(places);
  expect(last().worldState.agents.map(({ id }) => id)).toEqual(['chat:1']);
  unmount();
  expect(publish).toHaveBeenLastCalledWith(null);
});

it('regression: the host is given the session\'s tools for the foot of its World, drawn from the canvas', () => {
  const { last } = mount({ session: { name: 'Sales', tools: <button type="button">undo</button> } });
  expect(last().session?.name).toBe('Sales');
  act(() => { render(<section data-testid="foot">{last().session?.tools}</section>); });
  expect(screen.getByTestId('foot').textContent).toBe('undo');
});

it('regression: the host is told where the session\'s bar keeps the World\'s views', () => {
  const views = { mount: document.createElement('div'), open: vi.fn() };
  expect(mount({ session: { name: 'Sales', views } }).last().session?.views).toBe(views);
});

it('regression: a new handler alone is no new publication, and the host still reaches the newest one', () => {
  const first = vi.fn(), second = vi.fn();
  const { last, publish, again } = mount({ onPlace: first });
  const count = publish.mock.calls.length;
  again({ onPlace: second });
  expect(publish).toHaveBeenCalledTimes(count);
  last().onPlace('object:note');
  expect(second).toHaveBeenCalledWith('object:note');
  expect(first).not.toHaveBeenCalled();
});

describe('a call of the host\'s runs', () => {
  const events: ProtocolEvent[] = [
    { v: 1, seq: 1, ts: 1_000, type: 'agent.joined', agentId: 'chat:1', role: 'Mine', name: 'Mine', source: 'chat' },
    { v: 1, seq: 2, ts: 1_500, type: 'agent.status', agentId: 'chat:1', state: 'executing' },
    { v: 1, seq: 3, ts: 2_000, type: 'agent.tool', agentId: 'chat:1', tool: 'update_object', phase: 'end', objects: ['plan'] },
    { v: 1, seq: 4, ts: 3_000, type: 'agent.tool', agentId: 'chat:1', tool: RUN_COMMAND_TOOL, phase: 'end' },
  ];
  const log = events.reduce((all, event) => appendReplay(all, event, 100), emptyReplayLog());
  const toolPlaces = { appNodeIds: [], objectIds: ['plan'], terminal: true };
  const focusOf = (state: { agents: readonly { id: string; focus?: string }[] }) => state.agents.find(({ id }) => id === 'chat:1')?.focus;

  it('regression: walks the agent to the object it names, and a shell command to the Terminal', () => {
    expect(focusOf(mount({ toolPlaces }, { world: rewindReplay(log, 2_000), log }).last().worldState)).toBe(objectPlaceId('plan'));
    cleanup();
    expect(focusOf(mount({ toolPlaces }, { world: rewindReplay(log, 3_000), log }).last().worldState)).toBe(TERMINAL_PLACE_ID);
  });

  it('regression: does so in the past too', () => {
    const { last } = mount({ toolPlaces }, { world: rewindReplay(log, 3_000), log });
    expect(focusOf(last().rewind(2_000))).toBe(objectPlaceId('plan'));
  });

  it('regression: a call on something that does not stand on this board moves nobody', () => {
    expect(focusOf(mount({ toolPlaces: { appNodeIds: [], terminal: false } }, { world: rewindReplay(log, 2_000), log }).last().worldState)).toBeUndefined();
  });

  it('regression: an agent with a desk in the office stands there while it has nothing to work at, now and in the past', () => {
    const desk = { id: 'desk-1', kind: 'desk', position: [0, 0, 0], yaw: 0, scale: [1, 1, 1], binding: { kind: 'agent', id: 'chat:1' } };
    const room = { ...given.room, design: { ...given.room.design, furniture: [desk] } } as unknown as HostRoom;
    expect(focusOf(mount({ toolPlaces, room }, { world: rewindReplay(log, 1_000), log }).last().worldState)).toBe('piece:desk-1');
    cleanup();
    const { last } = mount({ toolPlaces, room }, { world: rewindReplay(log, 2_000), log });
    expect(focusOf(last().worldState)).toBe(objectPlaceId('plan'));
    expect(focusOf(last().rewind(1_000))).toBe('piece:desk-1');
  });
});

it('outside a host that draws the World it hands nothing over and draws nothing', () => {
  const { container } = render(<HostedWorldSurface {...given} />);
  expect(container.innerHTML).toBe('');
});

it('regression: a node shown in the host\'s tree keeps the canvas\'s context', () => {
  const Theme = createContext('none');
  const Reader = () => <p data-testid="reader">{useContext(Theme)}</p>;
  let place: ReturnType<typeof useCarriedNodes<'body'>>['places']['body'];
  const Canvas = () => { const { places, portals } = useCarriedNodes({ body: <Reader /> }); place = places.body; return <>{portals}</>; };
  render(<Theme.Provider value="canvas"><Canvas /></Theme.Provider>);
  act(() => { render(<section data-testid="host">{place}</section>); });
  expect(screen.getByTestId('host').textContent).toBe('canvas');
});

it('a node carried within the canvas\'s own element is given no colours again', () => {
  const classOf = (palette?: string | null) => {
    let place: ReturnType<typeof useCarriedNodes<'body'>>['places']['body'];
    const Canvas = () => { place = useCarriedNodes({ body: <p /> }, palette).places.body; return null; };
    render(<Canvas />);
    return (place!.props as { className?: string }).className;
  };
  expect(classOf(null)).toBeUndefined();
  expect(classOf('palette')).toBe('palette');
});

it('regression: what both Worlds have is the host\'s; the other\'s agents and asks are added once', () => {
  const host = asked(world, 'chat:1', 'a');
  const other = asked(joined(joined(initialWorld(), 'chat:1', 'Theirs'), 'builder', 'Builder'), 'builder', 'b');
  const both = worldOfBoth(host, other);
  expect(both.agents.map(({ id, name }) => [id, name])).toEqual([['chat:1', 'Mine'], ['builder', 'Builder']]);
  expect(both.asks.map(({ id }) => id)).toEqual(['a', 'b']);
  expect(both.approvals).toHaveLength(2);
  expect(worldOfBoth(host, undefined)).toBe(host);
  expect(worldOfBoth(host, initialWorld())).toBe(host);
});
