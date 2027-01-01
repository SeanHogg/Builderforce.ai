import { act, renderHook } from '@testing-library/react';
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
    ['unreadable', /deleted or is no longer shared/], ['unreachable', /could not be loaded/],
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
});
