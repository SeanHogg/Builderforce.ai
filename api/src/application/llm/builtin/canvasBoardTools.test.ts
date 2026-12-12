import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CANVAS_AGENT_TOOL_KEYS } from '@builderforce/creation-canvas-contract';

const run = vi.hoisted(() => vi.fn());
vi.mock('../../canvas/runAgentCanvasTool', () => ({ runAgentCanvasTool: run }));

import { CANVAS_BOARD_TOOLS } from './canvasBoardTools';
import { listBuiltinTools } from '../builtinMcpService';

const ctx = { db: {}, tenantId: 7, userId: 'u1', env: {} } as never;
const tool = (key: string) => CANVAS_BOARD_TOOLS.find((entry) => entry.tool === key)!;

describe('canvas.* built-in tools', () => {
  beforeEach(() => run.mockReset());

  it('regression: the MCP server lists and serves canvas tools', async () => {
    const listed = listBuiltinTools().filter((entry) => entry.tool.startsWith('canvas.')).map((entry) => entry.tool);
    expect(listed).toEqual([...CANVAS_AGENT_TOOL_KEYS]);

    run.mockResolvedValue({ status: 'ok', revision: 9, written: true, result: { ok: true, object: { id: 'o1' } } });
    const out = await tool('canvas.objects.add').run(ctx, { sessionId: 's1', kind: 'note', title: 'Hi' });
    expect(run).toHaveBeenCalledWith({}, {}, { tenantId: 7, sessionId: 's1', userId: 'u1', tool: 'canvas.objects.add', args: { kind: 'note', title: 'Hi' } });
    expect(out).toMatchObject({ ok: true, revision: 9 });
  });

  it('names the board per call: sessionId is required in every schema, and writes are flagged as mutating', () => {
    for (const entry of CANVAS_BOARD_TOOLS) {
      expect((entry.parameters.required as string[])).toContain('sessionId');
      expect(Object.keys(entry.parameters.properties as object)).toContain('sessionId');
    }
    expect(tool('canvas.board.read').mutates).toBe(false);
    expect(tool('canvas.objects.add').mutates).toBe(true);
  });

  it('returns a refusal as data and rejects a call with no board', async () => {
    run.mockResolvedValue({ status: 'refused', code: 'not_found', reason: 'gone' });
    expect(await tool('canvas.board.read').run(ctx, { sessionId: 's1' })).toEqual({ ok: false, code: 'not_found', reason: 'gone' });
    expect(await tool('canvas.board.read').run(ctx, {})).toMatchObject({ ok: false, code: 'invalid_arguments' });
  });
});
