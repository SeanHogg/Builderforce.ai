import { afterEach, describe, expect, it } from 'vitest';
import { startEngineRun } from './engineRun';
import { getRunSnapshot, resetBrainRunStore, stopRun } from './runControl';
import { betweenTurnsActivity, toolActivity } from '../runActivity';

const KEY = 'canvas:session-activity';

afterEach(() => resetBrainRunStore());

describe('startEngineRun — live activity', () => {
  it('opens the run as starting and lets the engine advance it through control.activity', async () => {
    const seen: Array<string | undefined> = [];
    await startEngineRun(KEY, async (ctl) => {
      seen.push(getRunSnapshot(KEY).activity?.phase);
      ctl.activity({ phase: 'thinking', startedAt: 1, step: 1 });
      seen.push(getRunSnapshot(KEY).activity?.phase);
      ctl.activity(toolActivity('canvas_write_build_file', { path: 'src/App.tsx' }, 1, 2));
      seen.push(getRunSnapshot(KEY).activity?.phase);
      expect(getRunSnapshot(KEY).activity).toMatchObject({ label: 'canvas_write_build_file', detail: 'src/App.tsx', step: 1 });
      ctl.activity(betweenTurnsActivity(1, 3));
      seen.push(getRunSnapshot(KEY).activity?.label);
    });
    expect(seen).toEqual(['starting', 'thinking', 'tool', 'between-turns']);
  });

  it('ignores an activity published after Stop', async () => {
    let publish!: () => void;
    const run = startEngineRun(KEY, (ctl) => new Promise<void>((resolve) => {
      publish = () => { ctl.activity({ phase: 'thinking', startedAt: 9, step: 9 }); resolve(); };
    }));
    stopRun(KEY);
    const before = getRunSnapshot(KEY).activity;
    publish();
    expect(getRunSnapshot(KEY).activity).toEqual(before);
    expect(getRunSnapshot(KEY).activity?.step).not.toBe(9);
    await run;
  });

  it('regression: the activity is null once the engine settles, however far it advanced', async () => {
    await startEngineRun(KEY, async (ctl) => {
      ctl.activity({ phase: 'thinking', startedAt: 1, step: 4 });
    });
    expect(getRunSnapshot(KEY).running).toBe(false);
    expect(getRunSnapshot(KEY).activity).toBeNull();
  });

  it('regression: an engine that advances the activity leaves "starting" (the dock no longer reads Starting… for the whole run)', async () => {
    let phaseAfterFirstCompletion: string | undefined;
    await startEngineRun(KEY, async (ctl) => {
      expect(getRunSnapshot(KEY).activity?.phase).toBe('starting');
      ctl.activity({ phase: 'thinking', startedAt: Date.now(), step: 1 });
      phaseAfterFirstCompletion = getRunSnapshot(KEY).activity?.phase;
    });
    expect(phaseAfterFirstCompletion).not.toBe('starting');
  });
});
