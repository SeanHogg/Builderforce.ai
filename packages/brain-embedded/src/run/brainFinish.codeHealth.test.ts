import { describe, expect, it, vi } from 'vitest';
import { createFinishHook, type PolicyContext } from '@builderforce/agent-run';
import { brainFinishPorts } from './brainFinish';
import { askStopHook } from '../stopHooks';

const REPAIR = 'Fix the duplicate implementation in src/a.ts.';

/** The slice of a policy context the code-health route reads: a top-level run that wrote one file. */
const run = (request: string) => ({
  task: { dispatch: {}, prompt: request, request },
  state: { writtenPaths: ['src/a.ts'], finish: {} },
}) as unknown as PolicyContext;

describe('the Brain finish module - code health', () => {
  it("regression: a VSIX request's codeHealth reaches the finish policy (not onStop)", async () => {
    const codeHealth = vi.fn(async () => REPAIR);
    const onStop = vi.fn(async () => 'update README');
    const ports = brainFinishPorts({ codeHealth });
    expect(ports.codeHealth).toBe(codeHealth);

    const ctx = run('Merge the two slug helpers');
    expect(await createFinishHook(ports).openWork?.(ctx)).toBe(REPAIR);
    expect(codeHealth).toHaveBeenCalledWith({ codeChanged: true, touchedFiles: ['src/a.ts'], roundsSpent: 0, task: 'Merge the two slug helpers' });
    // The stop hook is the workspace's alone: code health never rides it.
    expect(onStop).not.toHaveBeenCalled();
    expect(await askStopHook(undefined, { codeChanged: true, touchedFiles: ['src/a.ts'], requestText: 'x', round: 0 })).toBeNull();
  });

  it('binds nothing when the request has no codeHealth (a sub-agent, a host with no measurement)', () => {
    expect(brainFinishPorts({})).not.toHaveProperty('codeHealth');
  });
});
