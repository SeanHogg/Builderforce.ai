import { describe, expect, it } from 'vitest';
import { workforceGateAnswer } from './sessionContainerWorkforceGate';

describe('workforceGateAnswer', () => {
  it('regression: a workforce route never starts a stopped container — 409 attached:false', async () => {
    const answer = workforceGateAnswer('/workforce/call', false);
    expect(answer?.status).toBe(409);
    expect(await answer?.json()).toEqual({ attached: false });
  });

  it('forwards a workforce route while the container runs', () => {
    expect(workforceGateAnswer('/workforce/call', true)).toBeNull();
  });

  it('leaves /run (which starts the container) and every other route alone', () => {
    expect(workforceGateAnswer('/run', false)).toBeNull();
    expect(workforceGateAnswer('/health', false)).toBeNull();
    expect(workforceGateAnswer('/workforcefoo', false)).toBeNull();
  });
});
