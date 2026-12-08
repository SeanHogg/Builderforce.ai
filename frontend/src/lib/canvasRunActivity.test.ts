import { describe, expect, it, vi } from 'vitest';
import type { BrainRunActivity } from '@seanhogg/builderforce-brain-embedded';
import type { ModelRequest } from '@builderforce/agent-run';
import { canvasActivity } from './canvasRunActivity';
import { canvasModelTransport } from './canvasModelPort';
import { canvasPlatformTools } from './canvasPlatformTools';
import type { CanvasRun } from './canvasAiRun';

vi.mock('@/lib/brain/onDeviceTasks', () => ({ browserOnDeviceTasks: () => undefined }));
vi.mock('@/lib/canvasAiToolExecution', () => ({
  executeCanvasTool: vi.fn(async () => ({ ok: true })),
  specsFor: () => [],
}));

const seen = () => {
  const published: Array<BrainRunActivity | null> = [];
  return { published, onActivity: (next: BrainRunActivity | null) => { published.push(next); } };
};

describe('canvasActivity', () => {
  it('publishes thinking with the loop step when a completion opens, counting up per completion', () => {
    const { published, onActivity } = seen();
    const activity = canvasActivity({ onActivity });

    activity.modelStarted();
    activity.modelStarted();

    expect(published.map((a) => [a?.phase, a?.step])).toEqual([['thinking', 1], ['thinking', 2]]);
  });

  it('publishes the tool phase with the tool label, its target and the step of the completion that asked', () => {
    const { published, onActivity } = seen();
    const activity = canvasActivity({ onActivity });

    activity.modelStarted();
    activity.toolStarted('canvas_write_build_file', { path: 'src/App.tsx' });

    expect(published[1]).toMatchObject({ phase: 'tool', label: 'canvas_write_build_file', detail: 'src/App.tsx', step: 1 });
  });

  it('publishes the between-turns phase once the tool returned', () => {
    const { published, onActivity } = seen();
    const activity = canvasActivity({ onActivity });

    activity.modelStarted();
    activity.toolSettled();

    expect(published[1]).toMatchObject({ phase: 'thinking', label: 'between-turns', step: 1 });
  });

  it('shares ONE publisher (and one step counter) per options object, so the model and tool ports agree', () => {
    const options = seen();
    expect(canvasActivity(options)).toBe(canvasActivity(options));
  });

  it('is silent when the surface supplied no sink', () => {
    expect(() => { canvasActivity({}).modelStarted(); }).not.toThrow();
  });
});

describe('the canvas ports publish the activity', () => {
  const request: ModelRequest = { messages: [{ role: 'user', content: 'hi' }], maxTokens: 700 };

  function run(onActivity: (next: BrainRunActivity | null) => void): CanvasRun {
    return {
      options: { prompt: 'p', routingMode: 'hybrid', onActivity, conversation: [] },
      stream: vi.fn(async () => ({ text: 'ok', toolCalls: [], finishReason: 'stop' })),
      guestTurnId: 'turn-1',
      finalText: '',
      loopKept: '',
      workspaceTurn: false,
      truncatedOnce: false,
      actions: [],
      byName: new Map(),
      mutationRequested: false,
      requiredTools: new Set(),
      changedFiles: new Set(),
      throwIfStopped: () => undefined,
    } as unknown as CanvasRun;
  }

  it('regression: a canvas run\'s activity leaves "starting" once the first completion begins', async () => {
    const { published, onActivity } = seen();

    await canvasModelTransport(run(onActivity)).complete(request);

    expect(published[0]).toMatchObject({ phase: 'thinking', step: 1 });
  });

  it('model start → thinking(step), tool dispatch → tool label, tool result → between-turns', async () => {
    const { published, onActivity } = seen();
    const canvas = run(onActivity);

    await canvasModelTransport(canvas).complete(request);
    await canvasPlatformTools(canvas).execute!('canvas_list_build_files', { path: 'src' }, { progress: { rungs: {} } } as never);

    expect(published.map((a) => [a?.phase, a?.label])).toEqual([
      ['thinking', undefined],
      ['tool', 'canvas_list_build_files'],
      ['thinking', 'between-turns'],
    ]);
    expect(published.every((a) => a?.step === 1)).toBe(true);
  });

  it('regression: after a truncation the next completion sends no reasoning (the ceiling goes to the call)', async () => {
    const { onActivity } = seen();
    const canvas = run(onActivity);
    (canvas as { truncatedOnce: boolean }).truncatedOnce = true;

    await canvasModelTransport(canvas).complete(request);

    const sent = (canvas.stream as unknown as ReturnType<typeof vi.fn>).mock.calls[0]?.[0] as Record<string, unknown>;
    expect(sent.maxTokens).toBe(8_192);
    expect('reasoning' in sent).toBe(false);
  });

  it('regression: an ordinary completion still sends reasoning: low', async () => {
    const { onActivity } = seen();
    const canvas = run(onActivity);

    await canvasModelTransport(canvas).complete(request);

    const sent = (canvas.stream as unknown as ReturnType<typeof vi.fn>).mock.calls[0]?.[0] as Record<string, unknown>;
    expect(sent.reasoning).toEqual({ level: 'low' });
  });
});
