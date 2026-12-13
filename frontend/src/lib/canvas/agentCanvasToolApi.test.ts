import { beforeEach, describe, expect, it, vi } from 'vitest';

const apiRequest = vi.hoisted(() => vi.fn());
vi.mock('@/lib/apiClient', () => ({ apiRequest }));

import { callAgentCanvasToolApi } from './agentCanvasToolApi';
import { workforceCanvasPort } from './agentCanvasTools';

const agent = { id: 'content', tools: ['canvas.objects.add'] };
const args = { kind: 'note', title: 'Hi' };

describe('callAgentCanvasToolApi', () => {
  beforeEach(() => apiRequest.mockReset());

  it('posts the tool, arguments, agent and grants to the board\'s agent-canvas-tool route', async () => {
    apiRequest.mockResolvedValue({ ok: true, result: { ok: true } });
    const out = await callAgentCanvasToolApi({ sessionId: 's/1', agent: { id: agent.id }, tool: 'canvas.objects.add', args });
    expect(out).toEqual({ ok: true, result: { ok: true } });
    const [path, options] = apiRequest.mock.calls[0]!;
    expect(path).toBe('/api/creation-sessions/s%2F1/agent-canvas-tool');
    // Only the agent's id is sent: grants and autonomy come from the stored manifest.
    expect(JSON.parse(options.body)).toEqual({ tool: 'canvas.objects.add', arguments: args, agent: { id: 'content' } });
  });

  it('returns a refusal as data and a transport failure as unavailable', async () => {
    apiRequest.mockResolvedValueOnce({ ok: false, code: 'not_granted', reason: 'no grant' });
    expect(await callAgentCanvasToolApi({ sessionId: 's', agent: { id: 'content' }, tool: 'canvas.objects.add', args })).toEqual({ ok: false, code: 'not_granted', reason: 'no grant' });
    apiRequest.mockRejectedValueOnce(new Error('offline'));
    expect(await callAgentCanvasToolApi({ sessionId: 's', agent: { id: 'content' }, tool: 'canvas.objects.add', args })).toMatchObject({ ok: false, code: 'unavailable' });
  });
});

describe('workforceCanvasPort without an open canvas', () => {
  beforeEach(() => apiRequest.mockReset());

  it('regression: an agent canvas tool reaches the board through the API when no tab holds the canvas', async () => {
    apiRequest.mockResolvedValue({ ok: true, result: { ok: true, object: { id: 'o1' } } });
    const port = workforceCanvasPort(() => true, () => 'board-1');
    expect(await port.call(agent, 'canvas_objects_add', args)).toEqual({ ok: true, result: { ok: true, object: { id: 'o1' } } });
    expect(apiRequest.mock.calls[0]![0]).toBe('/api/creation-sessions/board-1/agent-canvas-tool');
    // The key, not the model's function name, goes to the API.
    expect(JSON.parse(apiRequest.mock.calls[0]![1].body).tool).toBe('canvas.objects.add');
  });

  it('gates locally first: an ungranted tool or pending grants never reach the API', async () => {
    const port = workforceCanvasPort(() => false, () => 'board-1');
    expect(await port.call(agent, 'canvas_objects_add', args)).toMatchObject({ ok: false, code: 'grants_pending' });
    expect(await workforceCanvasPort(() => true, () => 'board-1').call({ id: 'r', tools: [] }, 'canvas_objects_add', args)).toMatchObject({ ok: false, code: 'not_granted' });
    expect(apiRequest).not.toHaveBeenCalled();
  });

  it('with no board to name it stays unavailable, and an API-only code reads as unavailable', async () => {
    expect(await workforceCanvasPort(() => true).call(agent, 'canvas_objects_add', args)).toMatchObject({ ok: false, code: 'unavailable' });
    apiRequest.mockResolvedValue({ ok: false, code: 'not_found', reason: 'gone' });
    expect(await workforceCanvasPort(() => true, () => 'b').call(agent, 'canvas_objects_add', args)).toEqual({ ok: false, code: 'unavailable', reason: 'gone' });
  });

  it('advertises granted tools with the contract\'s real argument schema', () => {
    const [schema] = workforceCanvasPort(() => true).schemas(agent);
    expect(schema?.function.name).toBe('canvas_objects_add');
    expect((schema?.function.parameters as { required?: string[] }).required).toEqual(['kind']);
  });
});
