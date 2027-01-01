// @vitest-environment jsdom
/** The Room design tab in a World its host draws: the same tab, with the host's file dialogs and the agents of the host's World. */
import { useState } from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { emptyReplayLog, foldProtocol, initialWorld } from '@builderforce/agent-world';
import { defaultCanvasRoomDesign } from '@builderforce/creation-canvas-contract';
import type { RoomBindingLists } from '@builderforce/knowledge-graph-view/room-designer';
import { roomDesignObjectsOf } from '@/lib/canvas/roomDesigns';
import { downloadJson } from '@/lib/download';
import { RoomDesignProvider, type RoomDesignState } from '../room/useRoomDesign';
import { WorldRoomDesignTab } from '../room/WorldRoomDesignTab';
import { hostWorldPorts } from '../testing/hostWorldPorts';
import { HostWorldProvider } from './hostWorldContext';
import { withHostAgents } from './withHostAgents';

vi.mock('@/lib/useTheme', () => ({ useTheme: () => ({ theme: 'dark' }) }));
vi.mock('@builderforce/stage3d/palette', () => ({ useRoomPalette: () => ({ floor: '#665544', wall: '#ffffff', table: '#998877' }) }));
vi.mock('../chrome/canvasSessionContext', () => ({ useCanvasSessionFacts: () => ({ canEdit: true }) }));
vi.mock('../canvasActionsContext', () => ({ useCanvasActionGroup: () => ({ openPublishPanel: vi.fn() }) }));
// The tests' shared sign-in has a workspace. Here nobody is signed in, so no list of a workspace is asked for.
vi.mock('@/lib/viewerSession', () => ({ useViewerSession: () => ({ hasTenant: false }) }));
vi.mock('@/lib/canvasMediaStore', () => ({ uploadCanvasFile: vi.fn(), readCanvasMediaBytes: vi.fn() }));
vi.mock('@/lib/download', () => ({ downloadJson: vi.fn(), downloadBlob: vi.fn() }));

afterEach(cleanup);

it('regression: a download goes through the host\'s own dialog, not through the page', () => {
  const design = defaultCanvasRoomDesign();
  const rooms = roomDesignObjectsOf([{ id: 'room-1', data: { kind: 'room', title: 'HQ', roomDesign: design } }]);
  const room: RoomDesignState = { design, rooms, active: rooms[0]!, editable: true, change: vi.fn(), applyPreset: vi.fn(), choose: vi.fn() };
  const ports = hostWorldPorts();
  const world = foldProtocol(initialWorld(), { type: 'agent.joined', agentId: 'chat:7', role: 'chat', source: 'chat' }, { seq: 0, ts: 0 });
  render(<HostWorldProvider ports={ports} world={world} log={emptyReplayLog()}><RoomDesignProvider value={room}><WorldRoomDesignTab /></RoomDesignProvider></HostWorldProvider>);
  fireEvent.click(screen.getByRole('button', { name: /\.download$/ }));
  expect(ports.office.files.download).toHaveBeenCalledWith(design, 'hq.room.json');
  expect(downloadJson).not.toHaveBeenCalled();
});

it('regression: signed out, a desk can still belong to an agent of the host\'s own World', async () => {
  function Tab() {
    const [design, change] = useState(defaultCanvasRoomDesign);
    const rooms = roomDesignObjectsOf([{ id: 'room-1', data: { kind: 'room', title: 'HQ', roomDesign: design } }]);
    return <RoomDesignProvider value={{ design, rooms, active: rooms[0]!, editable: true, change, applyPreset: vi.fn(), choose: vi.fn() }}><WorldRoomDesignTab /></RoomDesignProvider>;
  }
  const world = foldProtocol(initialWorld(), { type: 'agent.joined', agentId: 'chat:7', role: 'chat', name: 'Fix the login', source: 'chat' }, { seq: 0, ts: 0 });
  render(<HostWorldProvider ports={hostWorldPorts()} world={world} log={emptyReplayLog()}><Tab /></HostWorldProvider>);
  fireEvent.click(screen.getByTestId('room-add-desk'));
  // The click asked for the lists, and with no workspace nothing of them is fetched: they are in by the next task. By text, for a
  // query by role works out the name of every element of the tab, which on a busy machine takes longer than a wait allows.
  await act(async () => { await new Promise((done) => setTimeout(done, 0)); });
  expect(screen.getByText('Fix the login', { selector: 'option' })).toBeTruthy();
  expect(screen.queryByRole('alert')).toBeNull();
});

it('regression: the agents in the World are offered first, each once under the name it has there, and none that is gone with its task', () => {
  const lists: RoomBindingLists = { choices: { person: [{ id: 'u1', name: 'Ada' }], agent: [{ id: 'chat:7', name: 'An old title' }, { id: 'w1', name: 'Scout' }], meeting: [], session: [] }, incomplete: true };
  const agents = [{ id: 'chat:7', name: 'Fix the login', role: 'chat' }, { id: 'child:-2', name: 'Helper', role: 'agent' }, { id: 'acp:claude-code', role: 'Claude Code' }];
  const offered = withHostAgents(lists, agents, (id) => !id.startsWith('child:'));
  expect(offered.choices.agent).toEqual([{ id: 'chat:7', name: 'Fix the login' }, { id: 'acp:claude-code', name: 'Claude Code' }, { id: 'w1', name: 'Scout' }]);
  expect(offered.choices.person).toEqual(lists.choices.person);
  expect(offered.incomplete).toBe(true);
});
