import { describe, expect, it, vi } from 'vitest';
import type { ComposerReply } from '../../../src/composerCommands/reply';
import { CommandRuns, commandRunStatus } from './composerRunStore';

const reply: ComposerReply = { kind: 'text', tone: 'info', lines: ['done'] };

describe('CommandRuns', () => {
  it('tracks pending runs, settles them with their live reply and notifies subscribers', () => {
    const runs = new CommandRuns();
    const listener = vi.fn();
    const off = runs.subscribe(listener);
    const empty = runs.snapshot();
    runs.start('r1');
    expect(runs.snapshot().pending.has('r1')).toBe(true);
    expect(runs.snapshot()).not.toBe(empty);
    runs.settle('r1', reply);
    const settled = runs.snapshot();
    expect(settled.pending.has('r1')).toBe(false);
    expect(settled.answered.has('r1')).toBe(true);
    expect(settled.live.get('r1')).toBe(reply);
    expect(listener).toHaveBeenCalledTimes(2);
    off();
    runs.start('r2');
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it('abandons a pending run quietly when it is not pending', () => {
    const runs = new CommandRuns();
    const listener = vi.fn();
    runs.subscribe(listener);
    runs.abandon('nope');
    expect(listener).not.toHaveBeenCalled();
    runs.start('r1');
    runs.abandon('r1');
    expect(runs.snapshot().pending.size).toBe(0);
    expect(runs.snapshot().answered.size).toBe(0);
  });
});

describe('commandRunStatus', () => {
  const none = new Set<string>();

  it('is running only for a run this panel started and the host has not answered', () => {
    const runs = new CommandRuns();
    runs.start('r1');
    expect(commandRunStatus('r1', runs.snapshot(), none)).toBe('running');
  });

  it('regression: an input row with a reply row after it renders as done, after a reload too', () => {
    const fresh = new CommandRuns().snapshot(); // a reloaded panel knows no runs
    expect(commandRunStatus('r1', fresh, new Set(['r1']))).toBe('done');
    const runs = new CommandRuns();
    runs.start('r2');
    runs.settle('r2', reply);
    expect(commandRunStatus('r2', runs.snapshot(), none)).toBe('done');
  });

  it('regression: an orphan input row (no reply row, nothing pending) renders as interrupted, never running forever', () => {
    expect(commandRunStatus('r1', new CommandRuns().snapshot(), none)).toBe('interrupted');
    const runs = new CommandRuns();
    runs.start('r3');
    runs.abandon('r3');
    expect(commandRunStatus('r3', runs.snapshot(), none)).toBe('interrupted');
  });
});
