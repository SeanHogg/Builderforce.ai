import { beforeEach, describe, expect, it, vi } from 'vitest';

// The page's ONE authenticated transport, as the workforce's FetchJson: it answers `{ status, body }`.
const fetchJson = vi.hoisted(() => vi.fn());
vi.mock('@/lib/workforce/platformMemory', () => ({ platformFetchJson: fetchJson }));

import { callAgentCanvasToolApi } from './agentCanvasToolApi';
import { workforceCanvasPort } from './agentCanvasTools';

const agent = { id: 'content', tools: ['canvas.objects.add'] };
const args = { kind: 'note', title: 'Hi' };
const answer = (body: unknown, status = 200) => ({ status, body });

describe('callAgentCanvasToolApi', () => {
  beforeEach(() => fetchJson.mockReset());

  it('posts the board, tool, arguments and agent to the workforce canvas-tool route', async () => {
    fetchJson.mockResolvedValue(answer({ ok: true, result: { ok: true } }));
    const out = await callAgentCanvasToolApi({ sessionId: 's/1', agent: { id: agent.id }, tool: 'canvas.objects.add', args });
    expect(out).toEqual({ ok: true, result: { ok: true } });
    const [path, options] = fetchJson.mock.calls[0]!;
    expect(path).toBe('/api/workforce/canvas-tool');
    // Only the agent's id is sent: grants and autonomy come from the stored manifest.
    expect(JSON.parse(options.body)).toEqual({ sessionId: 's/1', tool: 'canvas.objects.add', arguments: args, agent: { id: 'content' } });
  });

  it('returns a refusal as data and a transport failure as unavailable', async () => {
    fetchJson.mockResolvedValueOnce(answer({ ok: false, code: 'not_granted', reason: 'no grant' }));
    expect(await callAgentCanvasToolApi({ sessionId: 's', agent: { id: 'content' }, tool: 'canvas.objects.add', args })).toEqual({ ok: false, code: 'not_granted', reason: 'no grant' });
    fetchJson.mockRejectedValueOnce(new Error('offline'));
    expect(await callAgentCanvasToolApi({ sessionId: 's', agent: { id: 'content' }, tool: 'canvas.objects.add', args })).toMatchObject({ ok: false, code: 'unavailable' });
  });
});

describe('workforceCanvasPort without an open canvas', () => {
  beforeEach(() => fetchJson.mockReset());

  it('regression: an agent canvas tool reaches the board through the API when no tab holds the canvas', async () => {
    fetchJson.mockResolvedValue(answer({ ok: true, result: { ok: true, object: { id: 'o1' } } }));
    const port = workforceCanvasPort(() => true, () => 'board-1');
    expect(await port.call(agent, 'canvas_objects_add', args)).toEqual({ ok: true, result: { ok: true, object: { id: 'o1' } } });
    expect(fetchJson.mock.calls[0]![0]).toBe('/api/workforce/canvas-tool');
    const sent = JSON.parse(fetchJson.mock.calls[0]![1].body);
    expect(sent.sessionId).toBe('board-1');
    // The key, not the model's function name, goes to the API.
    expect(sent.tool).toBe('canvas.objects.add');
  });

  it('gates locally first: an ungranted tool or pending grants never reach the API', async () => {
    const port = workforceCanvasPort(() => false, () => 'board-1');
    expect(await port.call(agent, 'canvas_objects_add', args)).toMatchObject({ ok: false, code: 'grants_pending' });
    expect(await workforceCanvasPort(() => true, () => 'board-1').call({ id: 'r', tools: [] }, 'canvas_objects_add', args)).toMatchObject({ ok: false, code: 'not_granted' });
    expect(fetchJson).not.toHaveBeenCalled();
  });

  it('with no board to name it stays unavailable, and an API-only code reads as unavailable', async () => {
    expect(await workforceCanvasPort(() => true).call(agent, 'canvas_objects_add', args)).toMatchObject({ ok: false, code: 'unavailable' });
    fetchJson.mockResolvedValue(answer({ ok: false, code: 'not_found', reason: 'gone' }));
    expect(await workforceCanvasPort(() => true, () => 'b').call(agent, 'canvas_objects_add', args)).toEqual({ ok: false, code: 'unavailable', reason: 'gone' });
  });

  it('advertises granted tools with the contract\'s real argument schema', () => {
    const [schema] = workforceCanvasPort(() => true).schemas(agent);
    expect(schema?.function.name).toBe('canvas_objects_add');
    expect((schema?.function.parameters as { required?: string[] }).required).toEqual(['kind']);
  });
});
