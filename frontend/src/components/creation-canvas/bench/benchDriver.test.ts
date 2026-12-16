// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { resetBrainRunStore } from '@seanhogg/builderforce-brain-embedded';
import { CONFORMANCE_ANSWER } from '@builderforce/agent-run';
import { scriptedBenchModel } from '@builderforce/pipeline-bench/scripted-model';
import { BENCH_READ_ONLY_PROMPT } from '@builderforce/pipeline-bench/driver-kit';

// The browser-bound edges the canvas turn reaches (the gateway configs, the MCP catalog read, the on-device tasks and the outcome
// door), as the canvas's own request tests stub them; the turn itself (request, `startRun`, the run) is real.
vi.mock('@/lib/canvasToolCatalog', () => ({ loadCanvasToolCatalog: async (_p: unknown, actions: unknown[]) => ({ actions, wireToolNames: [] }) }));
vi.mock('@/lib/brain/runtime', () => ({ brainConfig: {} }));
vi.mock('@/lib/brain/guestRuntime', () => ({ guestBrainConfig: {} }));
vi.mock('@/lib/brain/onDeviceTasks', () => ({ browserOnDeviceTasks: () => undefined }));
vi.mock('@/lib/brain/webRunOutcome', () => ({ reportWebRunOutcome: async () => undefined }));

import { canvasBenchDriver } from './benchDriver';

/** The read-only prompt as the canvas answers it: its own whole-board reader, then prose. */
const readBoardThenAnswer = () => scriptedBenchModel([
  { content: '', toolCalls: [{ id: 'c1', name: 'canvas_read_snapshot', arguments: '{}' }] },
  { content: CONFORMANCE_ANSWER },
]);

afterEach(() => resetBrainRunStore());

describe('the canvas bench driver', () => {
  it('runs the read-only prompt through runCreationCanvasAi on the guest board\'s production vocabulary and reads the run cell spans', async () => {
    const run = await canvasBenchDriver.start(BENCH_READ_ONLY_PROMPT, readBoardThenAnswer(), new AbortController().signal);
    expect(run.surface).toBe('canvas');
    expect(run.error).toBeUndefined();
    expect(run.workflow.length).toBeGreaterThan(0);
    expect(run.toolCalls.map((c) => c.name)).toEqual(['canvas_read_snapshot']);
    expect(run.outcomeText).toContain(CONFORMANCE_ANSWER);
  });
});
