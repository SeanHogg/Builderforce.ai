/**
 * The tab's binding of the workforce registry: what THIS tab adds to a run's services port (its canvas port).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

const callApi = vi.hoisted(() => vi.fn(async (..._args: unknown[]) => ({ ok: true as const, result: { id: 'o1' } })));
vi.mock('@/lib/canvas/agentCanvasToolApi', () => ({ callAgentCanvasToolApi: callApi }));

import { publishActiveBoardSessionId } from '@/lib/canvas/activeBoardSessionId';
import { tabWorkforceExtension } from './tabWorkforces';
import type { WorkforceHostServices } from '@/lib/runTarget/runTarget';

const port = { manifest: { name: 'app' } } as unknown as WorkforceHostServices;
const agent = { id: 'writer', tools: ['canvas.objects.add'] };

afterEach(() => {
  publishActiveBoardSessionId(null);
  callApi.mockClear();
});

describe('tabWorkforceExtension', () => {
  it('regression: the browser workforce canvas port carries the board session id (no tab holds the canvas ⇒ the API is called for that board)', async () => {
    publishActiveBoardSessionId('board-7');
    const { canvas } = tabWorkforceExtension(port, () => undefined) as { canvas: { call(agent: unknown, name: string, args: Record<string, unknown>): Promise<{ ok: boolean }> } };
    const outcome = await canvas.call(agent, 'canvas_objects_add', { kind: 'note' });
    expect(outcome.ok).toBe(true);
    expect(callApi).toHaveBeenCalledWith(expect.objectContaining({ sessionId: 'board-7', tool: 'canvas.objects.add' }));
  });

  it('with no board open and no canvas connected the call is refused as unavailable, never sent', async () => {
    const { canvas } = tabWorkforceExtension(port, () => undefined) as { canvas: { call(agent: unknown, name: string, args: Record<string, unknown>): Promise<{ ok: boolean; code?: string }> } };
    expect(await canvas.call(agent, 'canvas_objects_add', {})).toMatchObject({ ok: false, code: 'unavailable' });
    expect(callApi).not.toHaveBeenCalled();
  });
});
