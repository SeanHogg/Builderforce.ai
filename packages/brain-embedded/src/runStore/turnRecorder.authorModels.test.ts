/**
 * The author-model record, driven through its PRODUCER (`recordTurn`) and read by the shipped-review predicate:
 * every model that wrote files is an author, so a review by one of them is not an independent second opinion.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import type { ReviewVerdict } from '@builderforce/agent-tools/run-guards';
import { recordTurn } from './turnRecorder';
import { getCell } from './runCells';
import { resetBrainRunStore } from './runControl';
import { authorModelsOf } from './shipReviews';
import { shippedChangeReviewed } from './shippedReview';
import { servedModelsOf } from './servedModels';
import type { BrainRunContext } from './brainRunContext';
import type { StreamChatResult } from '../streamChatCompletion';

beforeEach(resetBrainRunStore);

function fakeRun(chatId: number): BrainRunContext {
  return { c: getCell(chatId), chatId, allTools: [], windowFit: {}, lastTurnInterruption: null } as unknown as BrainRunContext;
}

async function turn(run: BrainRunContext, iter: number, model: string, tool: string): Promise<void> {
  const result = { text: '', toolCalls: [{ id: `c${iter}`, name: tool, args: '{}' }], finishReason: 'tool_calls', resolvedModel: model } as StreamChatResult;
  await recordTurn(run, {
    result, iter, llmStart: Date.now(), live: { firstTokenAt: () => undefined },
    role: 'code', resolved: model, requested: model, advertised: [], advertisedNames: new Set(),
  });
}

describe('turnRecorder author models', () => {
  it('regression: every model that wrote files in a run is recorded as an author', async () => {
    const run = fakeRun(80001);
    await turn(run, 1, 'vendor/first-writer', 'canvas_write_build_file');
    await turn(run, 2, 'vendor/reader', 'read_file');
    await turn(run, 3, 'vendor/second-writer', 'canvas_edit_build_file');
    expect(authorModelsOf(run).sort()).toEqual(['vendor/first-writer', 'vendor/second-writer']);
    expect(servedModelsOf(80001)).toContain('vendor/first-writer');
  });

  it('regression: a review by a model that wrote the change is not counted as independent', async () => {
    const run = fakeRun(80002);
    await turn(run, 1, 'vendor/first-writer', 'canvas_write_build_file');
    await turn(run, 2, 'vendor/second-writer', 'canvas_write_build_file');
    const approved = (reviewerModel: string): ReviewVerdict => ({ reviewerModel, verdict: 'approved', diffHash: 'd1', findings: [] });
    Object.assign(run.c, { shippedDiffHashes: ['d1'], gatedPublishDiffHash: null });
    run.c.shipReviews = [approved('vendor/first-writer')];
    expect(shippedChangeReviewed(run).reviewed).toBe(false);
    run.c.shipReviews = [approved('vendor/independent')];
    expect(shippedChangeReviewed(run).reviewed).toBe(true);
  });
});
