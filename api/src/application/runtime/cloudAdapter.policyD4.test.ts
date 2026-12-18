/**
 * The cloud's policy DATA (pipeline-bench D4): the ONE code-change set, and the run's sampling inputs — the operator's (a tenant
 * model's / Run-now `genParams`) for every role, the persona's temperature for the `chat` role only.
 */
import { describe, expect, it } from 'vitest';
import { CODE_CHANGE_TOOLS, samplingFor } from '@builderforce/agent-run';
import { policyOf } from './cloudRunPolicy';
import type { CloudRunHost } from './cloudRunHost';

const REFS = { tenantId: 1, projectId: 2, taskId: 3, executionId: 4 };

function hostOf(genParams: { temperature?: number; topP?: number }, personaTemperature?: number): CloudRunHost {
  return {
    env: {}, refs: REFS, taskRow: { id: 3, title: 'Greet', description: null },
    opts: personaTemperature !== undefined ? { execParams: { temperature: personaTemperature } } : {},
    pick: { model: 'seed', strict: false }, runRole: 'code', reviewPin: undefined, genParams,
  } as unknown as CloudRunHost;
}

describe('cloud policyOf (D4)', () => {
  it('regression: a cloud run names the ONE code-change set, so a planner\'s first edit moves it to code', () => {
    expect(policyOf(hostOf({})).codeChangeTools).toBe(CODE_CHANGE_TOOLS);
  });

  it('regression: the operator\'s sampling (genParams) is a policy input that outranks the table on every role', () => {
    const sampling = policyOf(hostOf({ temperature: 0.5, topP: 0.9 })).sampling;
    expect(sampling).toEqual({ temperature: 0.5, topP: 0.9 });
    expect(samplingFor('plan', sampling)).toEqual({ temperature: 0.5, topP: 0.9 });
  });

  it('regression: the persona temperature samples the chat role only; plan and code keep the table', () => {
    const sampling = policyOf(hostOf({}, 0.8)).sampling;
    expect(sampling).toEqual({ personaTemperature: 0.8 });
    expect(samplingFor('chat', sampling)).toEqual({ temperature: 0.8 });
    expect(samplingFor('plan', sampling)).toEqual({ temperature: 0 });
    expect(samplingFor('code', sampling)).toEqual({ temperature: 0.2 });
  });

  it('a run with no configured sampling leaves the role table to decide', () => {
    expect(policyOf(hostOf({})).sampling).toBeUndefined();
  });
});
