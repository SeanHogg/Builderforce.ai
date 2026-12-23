import { describe, expect, it } from 'vitest';
import { gatewayCeilingOf, gatewayRoutingArgs } from './gatewayRoutingTrace';
import { computeBrainDiagnostics } from '../brainDiagnosticsCompute';
import type { BrainTraceEvent } from '../brainTraceEvent';

describe('the recorded gateway ceiling', () => {
  it('regression: the llm.complete args carry the output ceiling the gateway applied', () => {
    expect(gatewayRoutingArgs({ failovers: [], maxTokens: 3_200 })).toEqual({ maxTokens: 3_200 });
    expect(gatewayRoutingArgs({ failovers: [] })).toEqual({});
  });

  it('reads the ceiling back from a step\'s args, ignoring anything that is not a positive number', () => {
    expect(gatewayCeilingOf({ maxTokens: 3_200 })).toEqual({ maxTokens: 3_200 });
    expect(gatewayCeilingOf({ maxTokens: '3200' })).toEqual({});
    expect(gatewayCeilingOf({ maxTokens: 0 })).toEqual({});
    expect(gatewayCeilingOf(undefined)).toEqual({});
  });
});

describe('diagnostics over a turn cut at the gateway ceiling', () => {
  const turn = (finishReason: string, completion: number): BrainTraceEvent => ({
    ts: '2026-12-23T02:30:00Z', category: 'llm', label: 'llm.complete', finishReason,
    usage: { prompt: 54_690, completion },
    args: { step: 1, toolCalls: 1, ...gatewayRoutingArgs({ failovers: [], maxTokens: 3_200 }) },
  });

  it('regression: a `tool_calls` turn that used the whole ceiling counts as a length finish', () => {
    expect(computeBrainDiagnostics([turn('tool_calls', 3_200)]).emptyOrLengthFinishes).toBe(1);
  });

  it('a turn below the ceiling, or one the vendor says stopped naturally, does not', () => {
    expect(computeBrainDiagnostics([turn('tool_calls', 1_000)]).emptyOrLengthFinishes).toBe(0);
    expect(computeBrainDiagnostics([turn('stop', 3_200)]).emptyOrLengthFinishes).toBe(0);
  });
});
