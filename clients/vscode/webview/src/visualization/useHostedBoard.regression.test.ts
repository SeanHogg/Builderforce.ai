// @vitest-environment jsdom
/** The editor's World with the session's board in it: one World, whose places, asks and past are of both. */
import { createElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SURFACE_LANDMARKS, type AgentWorldRow, type BoardWorld, type WorldGround } from '@builderforce/knowledge-graph-view';
import { act, cleanup, render, renderHook } from './reactHarness.test-util';

const post = vi.hoisted(() => vi.fn());
vi.mock('../bridge/bridgeTransport', () => ({ post, onHostMessage: () => () => {} }));

import { scopedRewind, useHostedBoard, useWorldOfBoth } from './useHostedBoard';
import { worldPlaceRows } from './worldPlaceRows';

const page = { id: 'canvas:board', title: 'Board' };
const boardOf = (more: Partial<BoardWorld> = {}) => ({
  places: [{ id: 'object:note', title: 'Note' }], privateIds: new Set<string>(), onPlace: vi.fn(), close: vi.fn(), onAnswer: vi.fn(async () => undefined),
  worldState: { agents: [], asks: [] }, rewind: () => ({ agents: [], asks: [] }), objectView: undefined, agentsRequest: undefined, ...more,
}) as unknown as BoardWorld;
const hostOf = () => ({
  pages: [page], places: [page, { id: 'canvas:old', title: 'Old' }], onPlace: vi.fn(), closeObject: vi.fn(), objectView: undefined,
  worldState: { agents: [], asks: [] }, rewind: () => ({ agents: [], asks: [] }), answer: vi.fn(async () => false),
});

beforeEach(() => { post.mockClear(); });
afterEach(cleanup);

describe('the World of both', () => {
  it('regression: the live board\'s objects stand instead of the ones read before it', () => {
    const host = hostOf();
    expect(renderHook(() => useWorldOfBoth(null, host)).result.current.places).toBe(host.places);
    const board = boardOf();
    expect(renderHook(() => useWorldOfBoth(board, host)).result.current.places.map(({ id }) => id)).toEqual(['canvas:board', 'object:note']);
  });

  it('regression: one thing is open at a time, whoever opened it', () => {
    const host = hostOf(), board = boardOf();
    const { result } = renderHook(() => useWorldOfBoth(board, host));
    result.current.onPlace('object:note');
    expect(host.closeObject).toHaveBeenCalledOnce();
    expect(board.onPlace).toHaveBeenCalledWith('object:note');
    expect(host.onPlace).not.toHaveBeenCalled();
    result.current.onPlace('canvas:board');
    expect(board.close).toHaveBeenCalledOnce();
    expect(host.onPlace).toHaveBeenCalledWith('canvas:board');
  });

  it('regression: the editor answers its own asks, and the session gets the others', async () => {
    const host = hostOf(), board = boardOf();
    const { result } = renderHook(() => useWorldOfBoth(board, host));
    const decision = { askId: 'a', approved: true };
    await result.current.onAnswer(decision);
    expect(board.onAnswer).toHaveBeenCalledWith(decision);
    host.answer.mockResolvedValueOnce(true);
    await result.current.onAnswer(decision);
    expect(board.onAnswer).toHaveBeenCalledOnce();
  });
});

describe('the World with no board', () => {
  const groundOf = (sessions: WorldGround['sessions']) => ({
    sessions, towns: [], flight: {}, build: { layout: { things: {}, scenery: {}, decor: {} }, canLayout: false, tool: null },
    whole: { places: everywhere, onPlace: vi.fn() },
  }) satisfies WorldGround;
  const everywhere: AgentWorldRow[] = [{ id: 'canvas:ideas', title: 'Ideas', landmark: SURFACE_LANDMARKS.ideas }, { id: 'canvas:insights', title: 'Insights', landmark: SURFACE_LANDMARKS.insights }, { id: 'dock:files', title: 'Files', landmark: 'files' }];
  const read = { list: [], entered: null } as unknown as WorldGround['sessions'];
  const copy = { absentConnecting: 'Verbinden…', absentUnreachable: 'Nicht erreichbar.' };

  it('regression: a surface or dock the web\'s World has stands here too, on its landmark, with the session\'s objects as they were read', () => {
    const host = { ...hostOf(), pages: worldPlaceRows({}, []), places: worldPlaceRows({}, [{ id: 'canvas:n1', title: 'Shop', kind: 'website', landmark: SURFACE_LANDMARKS.ideas }]) };
    const { places } = renderHook(() => useWorldOfBoth(null, host, { ground: groundOf(read), state: { phase: 'none' }, copy })).result.current;
    const landmarks = new Set(places.map(({ landmark }) => landmark));
    for (const { landmark } of everywhere) expect(landmarks).toContain(landmark);
    const ids = places.map(({ id }) => id);
    // The editor's own task board stands on the landmark that is Ideas on the web.
    expect(ids).toEqual(expect.arrayContaining(['canvas:board', 'dock:files', 'canvas:n1']));
    expect(ids).not.toContain('canvas:ideas');
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('regression: a press on one opens it in a session; the host\'s own pages and objects are the host\'s', () => {
    const host = hostOf(), ground = groundOf(read);
    const { result } = renderHook(() => useWorldOfBoth(null, host, { ground, state: { phase: 'none' }, copy }));
    act(() => result.current.onPlace('dock:files'));
    expect(ground.whole.onPlace).toHaveBeenCalledExactlyOnceWith('dock:files');
    expect(host.closeObject).toHaveBeenCalledOnce();
    expect(host.onPlace).not.toHaveBeenCalled();
    act(() => { result.current.onPlace('canvas:board'); result.current.onPlace('canvas:old'); });
    expect(host.onPlace.mock.calls).toEqual([['canvas:board'], ['canvas:old']]);
    expect(ground.whole.onPlace).toHaveBeenCalledOnce();
  });

  it('regression: one that cannot be opened now says why when it is pressed, until it is closed', () => {
    const state = { phase: 'failed', action: { label: 'Retry', run: vi.fn() } } as const, host = hostOf(), ground = groundOf(null), under = { ground, state, copy };
    const { result } = renderHook(() => useWorldOfBoth(null, host, under));
    expect(result.current.objectView).toBeUndefined();
    act(() => result.current.onPlace('dock:files'));
    expect(ground.whole.onPlace).not.toHaveBeenCalled();
    expect(result.current.objectView).toMatchObject({ title: 'Files' });
    expect(render(createElement('div', null, result.current.objectView!.body)).container.textContent).toBe('Nicht erreichbar.');
    act(() => result.current.objectView!.onClose!());
    expect(result.current.objectView).toBeUndefined();
  });
});

it('regression: a chat\'s World as it was keeps the session\'s agents and leaves out the editor\'s other chats', () => {
  const agents = ['chat:1', 'chat:2', 'child:3', 'builder'].map((id) => ({ id }));
  const past = { agents, asks: [{ agentId: 'chat:2' }, { agentId: 'builder' }] } as unknown as ReturnType<BoardWorld['rewind']>;
  const shown = scopedRewind(past, 1);
  expect(shown.agents.map(({ id }) => id)).toEqual(['chat:1', 'builder']);
  expect(shown.asks.map(({ agentId }) => agentId)).toEqual(['builder']);
  expect(scopedRewind(past, null)).toBe(past);
});

describe('useHostedBoard', () => {
  it('regression: a Brain object opens its conversation outside the World; a board on this device opens the Chats', () => {
    const saved = { id: 's1' }, draft = { id: 'd1', durable: false };
    renderHook(() => useHostedBoard(saved)).result.current.ports.openChat('brain');
    expect(post).toHaveBeenLastCalledWith('agentWorld.openRecord', { canvasOf: 's1', focusId: 'brain' });
    renderHook(() => useHostedBoard(draft)).result.current.ports.openChat('brain');
    expect(post).toHaveBeenLastCalledWith('agentWorld.place', { kind: 'chats' });
  });

  it('regression: the session\'s own chat opens with its session; a deleted session is told to the host', () => {
    renderHook(() => useHostedBoard({ id: 's1' })).result.current.ports.openChat();
    expect(post).toHaveBeenLastCalledWith('agentWorld.openRecord', { canvasOf: 's1', chat: true });
    const { ports } = renderHook(() => useHostedBoard({ id: 'd1', durable: false })).result.current;
    ports.openChat();
    expect(post).toHaveBeenLastCalledWith('agentWorld.place', { kind: 'chats' });
    ports.onGone('d1');
    expect(post).toHaveBeenLastCalledWith('session.gone', { sessionId: 'd1' });
  });

  it('regression: what is asked of Brain in the World goes to the editor\'s chat, sent or as a draft', () => {
    const { ports } = renderHook(() => useHostedBoard({ id: 's1' })).result.current;
    ports.askBrain('Fix it');
    expect(post).toHaveBeenLastCalledWith('agentWorld.ask', { text: 'Fix it', send: true, canvasOf: 's1' });
    ports.askBrain('Use this', true);
    expect(post).toHaveBeenLastCalledWith('agentWorld.ask', { text: 'Use this', send: false, canvasOf: 's1' });
    ports.askBrain();
    expect(post).toHaveBeenLastCalledWith('agentWorld.place', { kind: 'chats' });
    // A draft of this device is no session the host can open.
    renderHook(() => useHostedBoard({ id: 'd1', durable: false })).result.current.ports.askBrain('Fix it');
    expect(post).toHaveBeenLastCalledWith('agentWorld.ask', { text: 'Fix it', send: true });
  });

  it('regression: a draft that names an agent says which one, so it can join the chat', () => {
    const agent = { ref: 'seat:finance', kind: 'builtin' };
    renderHook(() => useHostedBoard({ id: 's1' })).result.current.ports.askBrain('@CFO ', true, agent);
    expect(post).toHaveBeenLastCalledWith('agentWorld.ask', { text: '@CFO ', send: false, canvasOf: 's1', agent });
  });

  it('holds what the board published until it goes', () => {
    const { result } = renderHook(() => useHostedBoard(undefined));
    expect(result.current).toMatchObject({ board: null, box: null, state: { phase: 'none' } });
    const { ports } = result.current, board = boardOf();
    act(() => { ports.publish(board); result.current.onState({ phase: 'ready' }); });
    expect(result.current).toMatchObject({ state: { phase: 'ready' } });
    expect(result.current.board).toBe(board);
    expect(result.current.ports).toBe(ports);
    act(() => ports.publish(null));
    expect(result.current.board).toBeNull();
  });
});
