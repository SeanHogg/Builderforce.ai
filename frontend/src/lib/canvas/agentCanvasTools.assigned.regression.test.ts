import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BrainAction } from '@seanhogg/builderforce-brain-embedded';

/** An agent assigned to the session works through the API even while its board is open in this tab. */

const list = vi.hoisted(() => vi.fn());
vi.mock('@/lib/sessionAgentsApi', () => ({ sessionAgentsApi: { list } }));
const callApi = vi.hoisted(() => vi.fn());
vi.mock('@/lib/canvas/agentCanvasToolApi', () => ({ callAgentCanvasToolApi: callApi }));

import { connectAgentCanvasHost, workforceCanvasPort } from './agentCanvasTools';

const agent = { id: 'content', tools: ['canvas.objects.update'] };
const args = { objectId: '11111111-1111-4111-8111-111111111111', fields: { title: 'Changed' } };
const run = vi.fn(async () => ({ ok: true }));
const actions: BrainAction[] = [{ name: 'canvas_update_object', description: '', parameters: { type: 'object', properties: {} }, run } as unknown as BrainAction];
const assigned = (agentRef: string) => [{ agentRef }];
const denied = { ok: false, code: 'unavailable', reason: 'It may only read that object. Nothing changed.' };

let disconnect: () => void;
let session: string | null;

beforeEach(() => {
  session = 'session-1';
  list.mockReset();
  run.mockClear();
  callApi.mockReset().mockResolvedValue(denied);
  disconnect = connectAgentCanvasHost({ host: { run }, actions: () => actions, sessionId: () => session });
});
afterEach(() => disconnect());

const call = () => workforceCanvasPort(() => true).call(agent, 'canvas_objects_update', args);

describe('an assigned agent and the open board', () => {
  it.each(['manifest:content', 'content'])('regression: a denied edit by an agent assigned as %s never reaches the open board', async (ref) => {
    list.mockResolvedValue(assigned(ref));
    expect(await call()).toEqual(denied);
    expect(callApi).toHaveBeenCalledWith({ sessionId: 'session-1', agent: { id: 'content' }, tool: 'canvas.objects.update', args });
    expect(run).not.toHaveBeenCalled();
  });

  it('regression: an assignment saved after an earlier call applies to the next one', async () => {
    list.mockResolvedValueOnce([]).mockResolvedValueOnce(assigned('manifest:content'));
    await call();
    expect(run).toHaveBeenCalledOnce();
    await call();
    expect(run).toHaveBeenCalledOnce();
    expect(callApi).toHaveBeenCalledOnce();
  });

  it('regression: assignments that cannot be read leave the decision to the API', async () => {
    list.mockRejectedValue(new Error('offline'));
    expect(await call()).toEqual(denied);
    expect(run).not.toHaveBeenCalled();
  });

  it('a board that closes while the assignment is read is not written to', async () => {
    list.mockImplementation(async () => { disconnect(); return []; });
    await call();
    expect(run).not.toHaveBeenCalled();
    expect(callApi).toHaveBeenCalledOnce();
  });

  it('an agent nobody assigned keeps working on the open board', async () => {
    list.mockResolvedValue(assigned('manifest:someone-else'));
    expect(await call()).toMatchObject({ ok: true });
    expect(callApi).not.toHaveBeenCalled();
  });

  it('a draft on this device has no assignments to read', async () => {
    session = null;
    expect(await call()).toMatchObject({ ok: true });
    expect(list).not.toHaveBeenCalled();
  });

  it('once known to be assigned, the agent is offered the schemas the API checks', async () => {
    list.mockResolvedValue(assigned('manifest:content'));
    const port = workforceCanvasPort(() => true);
    await call();
    const [schema] = port.schemas(agent);
    expect(schema?.function.name).toBe('canvas_objects_update');
    expect(schema?.function.parameters).not.toBe(actions[0]!.parameters);
  });
});
