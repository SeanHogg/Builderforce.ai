import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { emit, getCell } from './runCells';
import { applyRemoteRun, getRunSnapshot, resetBrainRunStore, stopRun } from './runControl';
import { beginRunChild, endRunChild } from './runChildren';
import { canHoldRun, canPauseRun, holdIfOwnerPaused, isRunPaused, pauseRun, registerRunDescendants, resumeRun, setRunPaused } from './runPause';
import { installRunDriver, type BrainRunDriver } from '../runDriver';
import type { RunKey } from './runTypes';

/** A cell as `beginRun` leaves it: the kernel is running it in this process, so a pause can hold it. */
function running(key: RunKey) {
  const c = getCell(key);
  c.running = true;
  c.pausable = true;
  c.abort = new AbortController();
  emit(c);
  return c;
}

const settledSoon = async (p: Promise<unknown>): Promise<boolean> => {
  let done = false;
  void p.then(() => {
    done = true;
  });
  await new Promise((resolve) => setTimeout(resolve, 0));
  return done;
};

beforeEach(() => resetBrainRunStore());
afterEach(() => installRunDriver(null));

describe('pauseRun / resumeRun (AE-G103)', () => {
  it('regression: Pause holds the run at its gate and Resume lets it go on; the snapshot reads paused only between them', async () => {
    const c = running(9801);
    expect(getRunSnapshot(9801).pausable).toBe(true);

    expect(pauseRun(9801)).toBe(true);
    expect(isRunPaused(9801)).toBe(true);
    expect(getRunSnapshot(9801).paused).toBe(true);
    expect(typeof getRunSnapshot(9801).pausedAt).toBe('number');
    const held = c.pause.wait(c.abort!.signal);
    expect(await settledSoon(held)).toBe(false);

    expect(resumeRun(9801)).toBe(true);
    expect(await settledSoon(held)).toBe(true);
    expect(getRunSnapshot(9801).paused).toBeUndefined();
  });

  it('a run the kernel is not holding here (idle, an engine run, already stopped) is not paused', () => {
    getCell(9802);
    expect(pauseRun(9802)).toBe(false);
    const engine = running(9803);
    engine.pausable = false;
    expect(pauseRun(9803)).toBe(false);
    const stopped = running(9804);
    stopped.abort!.abort();
    expect(pauseRun(9804)).toBe(false);
    expect(isRunPaused(9802) || isRunPaused(9803) || isRunPaused(9804)).toBe(false);
  });

  it('regression: Stop while paused ends the run and releases the gate', async () => {
    const c = running(9805);
    pauseRun(9805);
    const held = c.pause.wait(c.abort!.signal);

    stopRun(9805);

    expect(await settledSoon(held)).toBe(true);
    expect(c.abort!.signal.aborted).toBe(true);
    expect(isRunPaused(9805)).toBe(false);
    expect(getRunSnapshot(9805).paused).toBeUndefined();
  });

  it('regression: pausing an owner holds its running children, and resuming releases them', () => {
    running(9806);
    running(-9806);
    running(-9807);
    beginRunChild(9806, { key: -9806, role: 'coder', label: 'one' });
    beginRunChild(9806, { key: -9807, role: 'tester', label: 'two' });
    endRunChild(9806, -9807, 'done');

    pauseRun(9806);
    expect(isRunPaused(-9806)).toBe(true);
    expect(isRunPaused(-9807)).toBe(false);

    resumeRun(9806);
    expect(isRunPaused(-9806)).toBe(false);
  });

  it('regression: a child started under a paused owner starts held, before its own run begins', () => {
    running(9808);
    pauseRun(9808);
    beginRunChild(9808, { key: -9808, role: 'coder', label: 'late' });
    expect(isRunPaused(-9808)).toBe(true);
    holdIfOwnerPaused(-9809, 9808);
    expect(isRunPaused(-9809)).toBe(true);
    resumeRun(9808);
    expect(isRunPaused(-9808)).toBe(false);
  });

  it("a host's registered descendants are held and released with their owner", () => {
    running(9810);
    running(-9810);
    const off = registerRunDescendants((key) => (key === 9810 ? [-9810] : []));
    setRunPaused(9810, true);
    expect(isRunPaused(-9810)).toBe(true);
    setRunPaused(9810, false);
    expect(isRunPaused(-9810)).toBe(false);
    off();
  });

  it("a run another process executes is paused there, through its driver's verbs", () => {
    const heard: string[] = [];
    const driver = {
      stop: () => undefined,
      pause: (id: number) => heard.push(`pause ${id}`),
      resume: (id: number) => heard.push(`resume ${id}`),
    } as unknown as BrainRunDriver;
    installRunDriver(driver);
    expect(canPauseRun(9811)).toBe(true);
    expect(pauseRun(9811)).toBe(true);
    expect(resumeRun(9811)).toBe(true);
    expect(heard).toEqual(['pause 9811', 'resume 9811']);
  });

  it("regression: a child listed but not started yet when its owner is paused starts held, and is let go if it never runs", () => {
    running(9812);
    getCell(-9812);
    beginRunChild(9812, { key: -9812, role: "reviewer", label: "waits for the writers" });
    pauseRun(9812);
    expect(isRunPaused(-9812)).toBe(true);
    endRunChild(9812, -9812, "failed");
    expect(isRunPaused(-9812)).toBe(false);
  });

  it("canHoldRun: only a run the kernel runs here, or one held now, offers a Pause", () => {
    expect(canHoldRun(null)).toBe(false);
    getCell(9813);
    expect(canHoldRun(9813)).toBe(false);
    running(9814);
    expect(canHoldRun(9814)).toBe(true);
  });

  it("a mirror follows the remote pause, and a re-pause between two syncs takes the new start", () => {
    const idle = getRunSnapshot(9815);
    applyRemoteRun(9815, { ...idle, running: true, pausable: true, paused: true, pausedAt: 10 });
    expect(getRunSnapshot(9815)).toMatchObject({ paused: true, pausedAt: 10, pausable: true });
    applyRemoteRun(9815, { ...idle, running: true, pausable: true, paused: true, pausedAt: 30 });
    expect(getRunSnapshot(9815).pausedAt).toBe(30);
    applyRemoteRun(9815, { ...idle, running: true, pausable: true });
    expect(getRunSnapshot(9815).paused).toBeUndefined();
  });
});
