import { describe, expect, it } from 'vitest';
import * as effects from './executionLandedEffects';
import { parseLaneKey } from './cloudDispatch';
import { landedRunOf } from './landedRun';

describe('landedRun', () => {
  it('landedRunOf flattens an execution to plain numbers and keeps a null host null', () => {
    const run = landedRunOf({ id: '7', tenantId: '2', taskId: '9', payload: null, cloudAgentRef: 'a', agentHostId: null } as never);
    expect(run).toEqual({ id: 7, tenantId: 2, taskId: 9, payload: null, cloudAgentRef: 'a', agentHostId: null });
    expect(landedRunOf({ id: 1, tenantId: 1, taskId: 1, payload: null, cloudAgentRef: null, agentHostId: '4' } as never).agentHostId).toBe(4);
  });

  it('executionLandedEffects re-exports the same projection (one copy)', () => {
    expect(effects.landedRunOf).toBe(landedRunOf);
  });

  it('regression: the lane stamp has ONE reader (cloudDispatch.parseLaneKey); a blank stamp is no lane', () => {
    expect(parseLaneKey(JSON.stringify({ laneKey: 'in_review' }))).toBe('in_review');
    expect(parseLaneKey(JSON.stringify({ laneKey: '   ' }))).toBeUndefined();
    expect(parseLaneKey(JSON.stringify({ laneKey: 3 }))).toBeUndefined();
    expect(parseLaneKey('not json')).toBeUndefined();
    expect(parseLaneKey(null)).toBeUndefined();
    expect('parseLaneKey' in effects).toBe(false);
  });
});
