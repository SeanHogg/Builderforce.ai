import { describe, expect, it } from 'vitest';
import { completionInterruption } from './finishReason';
import { toCompletion } from './run/modelTransport';
import type { StreamChatResult } from './streamChatCompletion';

/** The 2026-12-23 Canvas turn: a whole file in one call, 3,200 completion tokens of a 3,200 ceiling, finish `tool_calls`. */
const cutAtCeiling: StreamChatResult = {
  text: '',
  toolCalls: [{ id: 'c1', name: 'canvas_edit_build_file', args: '{"path":"src/App.jsx","content":"<div className=\\"snow' }],
  finishReason: 'tool_calls',
  usage: { prompt: 54_690, completion: 3_200 },
  gateway: { failovers: [], maxTokens: 3_200 },
};

describe('completionInterruption', () => {
  it("regression: a turn whose completion tokens reached the gateway's ceiling is truncated even when the vendor said `tool_calls`", () => {
    expect(completionInterruption(cutAtCeiling)).toBe('truncated');
  });

  it('regression: an explicit `stop` at the ceiling is believed, not truncated', () => {
    expect(completionInterruption({ ...cutAtCeiling, finishReason: 'stop' })).toBeNull();
  });

  it("keeps the vendor's own reason first", () => {
    expect(completionInterruption({ ...cutAtCeiling, finishReason: 'MALFORMED_FUNCTION_CALL' })).toBe('malformed-tool-call');
    expect(completionInterruption({ finishReason: 'length' })).toBe('truncated');
  });

  it('is not truncated below the ceiling, or when the ceiling or the usage is unknown', () => {
    expect(completionInterruption({ ...cutAtCeiling, usage: { completion: 3_199 } })).toBeNull();
    expect(completionInterruption({ ...cutAtCeiling, gateway: { failovers: [] } } as StreamChatResult)).toBeNull();
    expect(completionInterruption({ ...cutAtCeiling, usage: undefined })).toBeNull();
    expect(completionInterruption({ finishReason: 'stop' })).toBeNull();
  });

  it('regression: the agent completion carries the cut-off, so the declined call is answered "cut off by the output limit"', () => {
    expect(toCompletion(cutAtCeiling)).toMatchObject({ interrupted: 'truncated', finishReason: 'tool_calls' });
  });
});
