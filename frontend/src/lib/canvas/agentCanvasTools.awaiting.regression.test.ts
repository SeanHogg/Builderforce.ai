/** @vitest-environment jsdom */
import { createElement, Fragment } from 'react';
import { act, render, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BrainAction } from '@seanhogg/builderforce-brain-embedded';

/**
 * A saved session the server does not hold (still opening or being saved, refused, or not readable) was handed to this bridge as a
 * draft, so an assigned agent's call ran in the tab and its saved access was never checked.
 */

const list = vi.hoisted(() => vi.fn());
vi.mock('@/lib/sessionAgentsApi', () => ({ sessionAgentsApi: { list } }));
const callApi = vi.hoisted(() => vi.fn());
vi.mock('@/lib/canvas/agentCanvasToolApi', () => ({ callAgentCanvasToolApi: callApi }));

import { connectAgentCanvasHost, useAgentCanvasToolHost, workforceCanvasPort } from './agentCanvasTools';
import type { AwaitingServer } from './awaitingServer';
import { BoardOnScreenProvider } from './BoardOnScreenContext';

const agent = { id: 'content', tools: ['canvas.objects.update'] };
const args = { objectId: '11111111-1111-4111-8111-111111111111', fields: { title: 'Changed' } };
const run = vi.fn(async () => ({ ok: true }));
const actions: BrainAction[] = [{ name: 'canvas_update_object', description: '', parameters: { type: 'object', properties: {} }, run } as unknown as BrainAction];
const call = (accepted = true) => workforceCanvasPort(() => accepted).call(agent, 'canvas_objects_update', args);
const nothingHappened = () => { for (const spy of [run, callApi, list]) expect(spy).not.toHaveBeenCalled(); };

let disconnect = (): void => undefined;
let awaiting: AwaitingServer | null;

beforeEach(() => {
  awaiting = 'saving';
  run.mockClear();
  list.mockReset().mockResolvedValue([{ agentRef: 'manifest:content' }]);
  callApi.mockReset().mockResolvedValue({ ok: true, result: 'through the API' });
});
afterEach(() => disconnect());

describe('an agent of a saved session the server does not hold', () => {
  beforeEach(() => {
    disconnect = connectAgentCanvasHost({ host: { run }, actions: () => actions, sessionId: () => 'session-1', awaitingServer: () => awaiting });
  });

  it.each([
    ['opening', /still opening/], ['saving', /still being saved/], ['refused', /could not be saved/],
    ['unreadable', /deleted or is no longer shared/], ['unreachable', /could not be loaded/], ['unopened', /could not be opened on this device/],
  ] as const)('regression: while it is %s the call is answered unavailable with the reason, and nothing runs', async (why, reason) => {
    awaiting = why;
    expect(await call()).toEqual({ ok: false, code: 'unavailable', reason: expect.stringMatching(reason) });
    nothingHappened();
  });

  it('a call its grants do not allow is still refused for that', async () => {
    const answer = await call(false);
    expect(answer).toMatchObject({ ok: false });
    expect(answer).not.toMatchObject({ code: 'unavailable' });
    nothingHappened();
  });

  it('once the server holds it, the saved access decides', async () => {
    awaiting = null;
    expect(await call()).toEqual({ ok: true, result: 'through the API' });
    expect(run).not.toHaveBeenCalled();
  });
});

describe('the open canvas', () => {
  const stage = { list: () => [], take: vi.fn(() => []) };
  const canvas = (sessionId: string | null, awaitingServer: AwaitingServer | null) => ({
    sessionId, awaitingServer, canvasActions: actions, stage, proposedChanges: [],
    setProposedChanges: vi.fn(), setAcceptedProposalIds: vi.fn(), setAutoApplyPending: vi.fn(),
  });

  it('regression: a session not ready yet stages and applies nothing, and works once it is', async () => {
    const first = canvas('session-1', 'saving');
    const page = renderHook((deps: ReturnType<typeof canvas>) => useAgentCanvasToolHost(deps), { initialProps: first });
    await act(async () => { expect(await call()).toMatchObject({ ok: false, code: 'unavailable' }); });
    nothingHappened();
    expect(stage.take).not.toHaveBeenCalled();
    expect(first.setProposedChanges).not.toHaveBeenCalled();
    page.rerender(canvas('session-1', null));
    expect(await call()).toEqual({ ok: true, result: 'through the API' });
    page.unmount();
  });

  it('only a draft goes to the tab without asking', async () => {
    const page = renderHook(() => useAgentCanvasToolHost(canvas(null, null)));
    expect(await call()).toMatchObject({ ok: true });
    expect(run).toHaveBeenCalledOnce();
    expect(list).not.toHaveBeenCalled();
    page.unmount();
  });

  it('regression: with kept boards mounted, a call goes to the board on screen: A, then B, then A again', async () => {
    const ran: string[] = [];
    const board = (name: string) => ({
      ...canvas(null, null),
      canvasActions: [{ ...actions[0]!, run: async () => { ran.push(name); return { ok: true }; } } as BrainAction],
    });
    const boards = { A: board('A'), B: board('B') };
    const Board = ({ name }: { name: 'A' | 'B' }) => { useAgentCanvasToolHost(boards[name]); return null; };
    const stageOf = (shown: 'A' | 'B' | null, mounted: ReadonlyArray<'A' | 'B'>) => createElement(Fragment, null, mounted.map((name) =>
      createElement(BoardOnScreenProvider, { key: name, onScreen: name === shown, children: createElement(Board, { name }) })));
    const page = render(stageOf('A', ['A']));
    await call();
    page.rerender(stageOf('B', ['A', 'B']));
    await call();
    page.rerender(stageOf('A', ['A', 'B']));
    await call();
    // Behind a page that covers the boards, and once the hidden one is closed, it is still the board left on screen last.
    page.rerender(stageOf(null, ['A', 'B']));
    await call();
    page.rerender(stageOf(null, ['A']));
    await call();
    expect(ran).toEqual(['A', 'B', 'A', 'A', 'A']);
    page.unmount();
    expect(await call()).toMatchObject({ ok: false, code: 'unavailable' });
  });

  it('regression: a connected board behind a page that covers it stays connected when its stage is replaced', async () => {
    const Board = ({ on }: { on: typeof stage }) => { useAgentCanvasToolHost({ ...canvas(null, null), stage: on }); return null; };
    const shown = (onScreen: boolean, on: typeof stage) => createElement(BoardOnScreenProvider, { onScreen, children: createElement(Board, { on }) });
    const page = render(shown(true, stage));
    page.rerender(shown(false, stage));
    const replaced = { list: vi.fn(() => []), take: vi.fn(() => []) };
    page.rerender(shown(false, replaced));
    expect(await call()).toMatchObject({ ok: true });
    expect(replaced.list).toHaveBeenCalled();
    page.unmount();
    expect(await call()).toMatchObject({ ok: false, code: 'unavailable' });
  });
});
