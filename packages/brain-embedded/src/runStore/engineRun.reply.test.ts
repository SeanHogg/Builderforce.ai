import { afterEach, describe, expect, it } from 'vitest';
import { startEngineRun } from './engineRun';
import { getRunSnapshot, resetBrainRunStore, stopRun } from './runControl';
import type { BrainMessage } from '../types';

const KEY = 7;

afterEach(() => resetBrainRunStore());

describe('startEngineRun reply control', () => {
  it('streams text into the live bubble and closes it when the persisted reply is appended', async () => {
    const reply = { id: 1, role: 'assistant', content: 'hello world' } as unknown as BrainMessage;
    const seen: string[] = [];
    let epochBefore = 0;
    await startEngineRun(KEY, async (ctl) => {
      epochBefore = getRunSnapshot(KEY).messagesEpoch;
      ctl.text('hello ');
      ctl.text('world');
      await new Promise((r) => setTimeout(r, 60));
      seen.push(getRunSnapshot(KEY).streamingText);
      ctl.append(reply);
      seen.push(getRunSnapshot(KEY).streamingText);
    });
    expect(seen).toEqual(['hello world', '']);
    const snap = getRunSnapshot(KEY);
    expect(snap.appended).toEqual([reply]);
    expect(snap.messagesEpoch).toBe(epochBefore + 1);
  });

  it('ignores streamed text after Stop', async () => {
    await startEngineRun(KEY, async (ctl) => {
      stopRun(KEY);
      ctl.text('late');
    });
    expect(getRunSnapshot(KEY).streamingText).toBe('');
  });
});
