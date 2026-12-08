import { afterEach, describe, expect, it } from 'vitest';
import { applyRemoteRun, getRunSnapshot, resetBrainRunStore } from './runControl';
import { EMPTY_SNAPSHOT } from './runCell';

afterEach(() => resetBrainRunStore());

describe('applyRemoteRun', () => {
  it('regression: mirrors a run under a string key (an agent in the room), not only a chat id', () => {
    applyRemoteRun('agent:session-1:writer', { ...EMPTY_SNAPSHOT, running: true, pendingConfirm: { name: 'external.publish', args: {} } });
    const snapshot = getRunSnapshot('agent:session-1:writer');
    expect(snapshot.running).toBe(true);
    expect(snapshot.pendingConfirm).toMatchObject({ name: 'external.publish' });
    expect(getRunSnapshot('agent:session-1:other')).toBe(EMPTY_SNAPSHOT);
  });
});
