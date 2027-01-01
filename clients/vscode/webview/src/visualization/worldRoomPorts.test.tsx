// @vitest-environment jsdom
/** The Room design tab's ways out of the webview: an exported model, a failed upload, and whom a piece can belong to, with the World's own agents. */
import { useState } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, render } from './reactHarness.test-util';
import { roomBindings, standAtBindings, worldPiecePlace } from '@builderforce/agent-world';
import { addRoomFurniture, roomLayoutDesign, type CanvasRoomDesign } from '@builderforce/creation-canvas-contract';
import { ROOM_DESIGNER_LABELS_EN as words } from '@builderforce/knowledge-graph-view/room-designer';

const host = vi.hoisted(() => ({
  posts: [] as Array<{ type: string; payload?: Record<string, unknown> }>,
  answer: async (_type: string): Promise<unknown> => undefined,
}));
vi.mock('../bridge/bridgeTransport', () => {
  const post = (type: string, payload?: Record<string, unknown>) => { host.posts.push({ type, ...(payload && { payload }) }); };
  return { post, request: (type: string, payload?: Record<string, unknown>) => { post(type, payload); return host.answer(type); } };
});
vi.mock('@builderforce/stage3d/palette', () => ({ useRoomPalette: () => ({ floor: '#202020', wall: '#303030', table: '#404040' }) }));

import { useWorldRoom } from './useWorldRoom';
import { VSCODE_ROOM_PORTS, WorldRoomTab } from './WorldRoomTab';

const { design: office, furniture: desk } = addRoomFurniture(roomLayoutDesign('standup'), { kind: 'desk' });
const ACCOUNT = { choices: { person: [{ id: 'u1', name: 'Ada' }], agent: [{ id: 'w1', name: 'Scout' }], meeting: [], session: [] }, incomplete: false };
type Agents = Parameters<typeof WorldRoomTab>[0]['agents'];

/** What the host answers to the bindings request; the room itself is always the office. */
const answerBindings = (answer: () => Promise<unknown>) => {
  host.answer = (type) => (type === 'agentWorld.room.bindings' ? answer() : Promise.resolve({ design: type === 'agentWorld.room.read' ? office : null }));
};

/** The tab on the office with its new desk picked, and the agents in the World then. */
async function openTab(initial: Agents) {
  const now = { setAgents: (_agents: Agents): void => undefined, pick: (_id: string): void => undefined };
  function Tab() {
    const world = useWorldRoom((kind) => kind);
    const [agents, setAgents] = useState(initial);
    Object.assign(now, { setAgents, pick: world.selection.select });
    return <WorldRoomTab world={world} labels={words} agents={agents} places={[]} />;
  }
  const { unmount } = render(<Tab />);
  await act(async () => {});
  await act(async () => { now.pick(desk.id); });
  return { unmount, join: (agents: Agents) => act(() => now.setAgents(agents)) };
}
const group = (label: string) => [...document.querySelectorAll<HTMLOptionElement>(`optgroup[label="${label}"] option`)];
const offered = (label: string) => group(label).map((option) => option.textContent);

beforeEach(() => { host.posts = []; answerBindings(async () => ACCOUNT); });
afterEach(cleanup);

it('an exported model reaches the host whole, under its name', async () => {
  const bytes = Uint8Array.from({ length: 300 }, (_, at) => at % 256);
  VSCODE_ROOM_PORTS.saveFile!(bytes.buffer, 'upstairs.glb');
  await vi.waitFor(() => expect(host.posts).toHaveLength(1));
  const { type, payload } = host.posts[0]!;
  expect([type, payload!.fileName]).toEqual(['agentWorld.room.export', 'upstairs.glb']);
  expect([...atob(payload!.base64 as string)].map((char) => char.charCodeAt(0))).toEqual([...bytes]);
});

it('an upload the host never answered is a failed upload, not a crash', async () => {
  const warned = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  host.answer = async () => { throw new Error('host timed out'); };
  try {
    await expect(VSCODE_ROOM_PORTS.upload(new File(['solid x'], 'chair.stl'))).resolves.toBeNull();
  } finally { warned.mockRestore(); }
});

it('offers the agents in the World first, each once under the name it has there, and no sub-agent', async () => {
  answerBindings(async () => ({ ...ACCOUNT, choices: { ...ACCOUNT.choices, agent: [{ id: 'chat:7', name: 'An old title' }, { id: 'w1', name: 'Scout' }] } }));
  await openTab([{ id: 'chat:7', name: 'Fix the login' }, { id: 'child:-2', name: 'Helper' }, { id: 'acp:claude-code', role: 'Claude Code' }]);
  expect(offered(words.bindingKind.agent)).toEqual(['Fix the login', 'Claude Code', 'Scout']);
  expect(offered(words.bindingKind.person)).toEqual(['Ada']);
});

it('an agent that joins while the lists load is offered too', async () => {
  let answer: (reply: unknown) => void = () => undefined;
  answerBindings(() => new Promise((resolve) => { answer = resolve; }));
  const tab = await openTab([]);
  tab.join([{ id: 'chat:7', name: 'Fix the login' }]);
  await act(async () => { answer(ACCOUNT); });
  expect(offered(words.bindingKind.agent)).toEqual(['Fix the login', 'Scout']);
});

it('a desk given to an agent of the World is stored so that this agent stands at it', async () => {
  const tab = await openTab([{ id: 'chat:7', name: 'Fix the login' }]);
  const option = group(words.bindingKind.agent)[0]!;
  const select = option.closest('select')!;
  act(() => { select.value = option.value; select.dispatchEvent(new Event('change', { bubbles: true })); });
  // Closing the World writes what is still waiting to be written.
  tab.unmount();
  const stored = host.posts.find(({ type }) => type === 'agentWorld.room.write')!.payload!.design as CanvasRoomDesign;
  const world = { agents: [{ id: 'chat:7' }, { id: 'chat:8' }] } as Parameters<typeof standAtBindings>[0];
  expect(standAtBindings(world, roomBindings(stored)).agents.map(({ focus }) => focus)).toEqual([worldPiecePlace(desk.id), undefined]);
});

it.each([
  ['one list is missing', async () => ({ ...ACCOUNT, incomplete: true }), ['Scout']],
  ['the host cannot answer', async () => { throw new Error('offline'); }, []],
] as const)('says so when %s', async (_when, answer, agents) => {
  const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  try {
    answerBindings(answer);
    await openTab([]);
    expect(offered(words.bindingKind.agent)).toEqual(agents);
    expect([...document.querySelectorAll('[role="alert"]')].map((alert) => alert.textContent)).toEqual([words.bindingsFailed]);
  } finally { logged.mockRestore(); }
});
