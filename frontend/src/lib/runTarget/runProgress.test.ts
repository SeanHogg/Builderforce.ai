import { describe, expect, it } from 'vitest';
import { createRunProgressFanout, runStepOf, type RunStageEvent } from './runProgress';

describe('runStepOf', () => {
  it('maps each stage to the step the preview highlights; ready and failed do not move it', () => {
    expect(runStepOf({ stage: 'preparing', what: 'runtime', host: 'preview.builderforce.ai' })).toBe('preparing');
    expect(runStepOf({ stage: 'installing', serviceId: 'install', command: 'npm install' })).toBe('installing');
    expect(runStepOf({ stage: 'starting', serviceId: 'web' })).toBe('starting');
    expect(runStepOf({ stage: 'ready', serviceId: 'web', url: 'https://x' })).toBeNull();
    expect(runStepOf({ stage: 'failed' })).toBeNull();
  });
});

describe('createRunProgressFanout', () => {
  it('forwards stages and output to every listener until it unsubscribes', () => {
    const fanout = createRunProgressFanout();
    const seen: RunStageEvent[] = [];
    const lines: string[] = [];
    const off = fanout.listen({ stage: (event) => seen.push(event), output: (line) => lines.push(line.text) });
    fanout.progress.stage({ stage: 'starting', serviceId: 'web' });
    fanout.progress.output({ serviceId: 'web', text: 'VITE ready', at: 1 });
    off();
    fanout.progress.stage({ stage: 'ready', serviceId: 'web' });
    expect(seen).toEqual([{ stage: 'starting', serviceId: 'web' }]);
    expect(lines).toEqual(['VITE ready']);
  });

  it('regression: a superseded run\'s late stages and output never reach the new run (nor mark it streamed)', () => {
    const fanout = createRunProgressFanout();
    const seen: RunStageEvent[] = [];
    const lines: string[] = [];
    fanout.listen({ stage: (event) => seen.push(event), output: (line) => lines.push(line.text) });
    const old = fanout.begin();
    old.output({ serviceId: 'web', text: 'old run', at: 1 });
    expect(fanout.streamed('web')).toBe(true);

    const next = fanout.begin();
    // The new run starts with nothing streamed; the old run's watcher is still writing after it was disposed.
    expect(fanout.streamed('web')).toBe(false);
    old.stage({ stage: 'ready', serviceId: 'web' });
    old.output({ serviceId: 'web', text: 'late line', at: 2 });
    expect(fanout.streamed('web')).toBe(false);
    next.stage({ stage: 'starting', serviceId: 'web' });
    expect(seen).toEqual([{ stage: 'starting', serviceId: 'web' }]);
    expect(lines).toEqual(['old run']);
  });

  it('regression: a failure without a step names the step the run was on', () => {
    const fanout = createRunProgressFanout();
    const seen: RunStageEvent[] = [];
    fanout.listen({ stage: (event) => seen.push(event), output: () => undefined });
    fanout.progress.stage({ stage: 'preparing', what: 'files' });
    fanout.progress.stage({ stage: 'installing' });
    fanout.progress.stage({ stage: 'failed' });
    expect(seen.at(-1)).toEqual({ stage: 'failed', step: 'installing' });
    // A failure that names its step keeps it.
    fanout.progress.stage({ stage: 'failed', step: 'starting', serviceId: 'web' });
    expect(seen.at(-1)).toEqual({ stage: 'failed', step: 'starting', serviceId: 'web' });
  });
});
