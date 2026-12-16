import { afterEach, describe, expect, it } from 'vitest';
import { applyRemoteRun, getRunSnapshot, resetBrainRunStore } from './runControl';
import { beginRun } from './beginRun';
import { getCell } from './runCells';
import { beginRunChild, endRunChild, trackRunChild } from './runChildren';

const owner = 'canvas:owner';
const review = { key: `${owner}:child:2`, role: 'review', label: 'review the parser' };
const code = { key: `${owner}:child:1`, role: 'code', label: 'write the parser' };

afterEach(() => resetBrainRunStore());

describe('a run\'s delegated children on its snapshot', () => {
  it('has no children key until the run starts one (the snapshot shape is unchanged for every other run)', () => {
    expect('children' in getRunSnapshot(owner)).toBe(false);
  });

  it('regression: a child is listed under its owner while it works, then done', async () => {
    let finish!: (report: string) => void;
    const running = trackRunChild(owner, code, () => new Promise<string>((resolve) => { finish = resolve; }));
    expect(getRunSnapshot(owner).children).toEqual([{ ...code, ownerKey: owner, state: 'running' }]);
    finish('written');
    await expect(running).resolves.toBe('written');
    expect(getRunSnapshot(owner).children).toEqual([{ ...code, ownerKey: owner, state: 'done' }]);
  });

  it('regression: a child that throws is failed and the error reaches the caller', async () => {
    await expect(trackRunChild(owner, review, () => Promise.reject(new Error('model refused')))).rejects.toThrow('model refused');
    expect(getRunSnapshot(owner).children?.map((child) => child.state)).toEqual(['failed']);
  });

  it('keeps each child in start order, replaces a restarted key and ignores the end of one never listed', () => {
    beginRunChild(owner, code);
    beginRunChild(owner, review);
    endRunChild(owner, code.key, 'done');
    beginRunChild(owner, code);
    endRunChild(owner, 'never-started', 'failed');
    expect(getRunSnapshot(owner).children?.map((child) => [child.key, child.state])).toEqual([[review.key, 'running'], [code.key, 'running']]);
  });

  it('a new snapshot identity on every change (an observer re-renders)', () => {
    beginRunChild(owner, code);
    const before = getRunSnapshot(owner);
    endRunChild(owner, code.key, 'done');
    expect(getRunSnapshot(owner)).not.toBe(before);
    expect(getRunSnapshot(owner).children).not.toBe(before.children);
  });

  it('regression: the owner\'s next run lists only the children it starts', () => {
    beginRunChild(owner, code);
    beginRun(getCell(owner));
    expect(getCell(owner).children).toEqual([]);
  });

  it('a mirrored run carries the remote run\'s children, and one that sends none clears them', () => {
    const listed = [{ ...review, ownerKey: owner, state: 'running' as const }];
    applyRemoteRun(owner, { ...getRunSnapshot(owner), running: true, children: listed });
    expect(getRunSnapshot(owner).children).toEqual(listed);
    const { children: _gone, ...without } = getRunSnapshot(owner);
    applyRemoteRun(owner, without);
    expect('children' in getRunSnapshot(owner)).toBe(false);
  });
});
