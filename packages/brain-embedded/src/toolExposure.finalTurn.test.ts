/**
 * A deliberate final turn (A3 finish, truncated-final continuation) offers no tools ON PURPOSE; the trace marks it
 * `final: true` and `toolExposureInTrace` must not read it as a starved turn.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { toolExposureInTrace } from './toolExposure';
import { recordTurn } from './runStore/turnRecorder';
import { getCell, runTrace } from './runStore/runCells';
import { resetBrainRunStore } from './runStore/runControl';
import type { BrainTraceEvent } from './brainTriage';
import type { BrainRunContext } from './runStore/brainRunContext';
import type { BrainToolSpec, StreamChatResult } from './streamChatCompletion';

const llm = (advertisedTools: number, extra: Record<string, unknown> = {}): BrainTraceEvent => ({
  ts: '2026-12-12T00:00:00Z',
  category: 'llm',
  label: 'llm.complete',
  args: { advertisedTools, catalogTools: 50, ...extra },
});

describe('toolExposureInTrace — final turns', () => {
  it('regression: a deliberate final (tool-less) turn does not raise the zero-tools warning', () => {
    const exposure = toolExposureInTrace([llm(12), llm(12), llm(0, { final: true })]);
    expect(exposure.min).toBe(12);
    expect(exposure.lastTurn).toBe(12);
  });

  it('a run whose only llm events are final turns reports no exposure problem', () => {
    const exposure = toolExposureInTrace([llm(0, { final: true })]);
    expect(exposure.min).toBeNull();
    expect(exposure.lastTurn).toBeNull();
  });

  it('regression: a non-final turn that advertised zero tools still raises the warning', () => {
    const exposure = toolExposureInTrace([llm(12), llm(0), llm(0, { final: true })]);
    expect(exposure.min).toBe(0);
  });
});

describe('turnRecorder — final marker', () => {
  beforeEach(resetBrainRunStore);

  const spec = (name: string): BrainToolSpec => ({ type: 'function', function: { name, description: name, parameters: {} } });

  async function record(chatId: number, advertised: readonly BrainToolSpec[], final?: true): Promise<Record<string, unknown>> {
    const run = { c: getCell(chatId), chatId, allTools: [spec('a')], windowFit: {}, lastTurnInterruption: null } as unknown as BrainRunContext;
    const result = { text: 'done', toolCalls: [], finishReason: 'stop', resolvedModel: 'm' } as unknown as StreamChatResult;
    await recordTurn(run, {
      result, iter: 1, llmStart: Date.now(), live: { firstTokenAt: () => undefined }, role: 'chat',
      resolved: 'm', requested: 'm', advertised, advertisedNames: new Set(advertised.map((t) => t.function.name)),
      ...(final ? { final } : {}),
    });
    return runTrace(run.c).find((e) => e.label === 'llm.complete')!.args as Record<string, unknown>;
  }

  it('writes final: true only on a final turn', async () => {
    expect((await record(91001, [], true)).final).toBe(true);
    expect('final' in (await record(91002, [spec('a')]))).toBe(false);
  });
});
