import { createMemoryLocalFirstStore } from '@builderforce/local-first';
import { describe, expect, it } from 'vitest';
import { createLocalBrainPersistence } from './localFirstPersistence';

function persistence() {
  return createLocalBrainPersistence({ store: createMemoryLocalFirstStore(), deviceId: 'device-a', summarizeUnavailable: 'local only' });
}

describe('local Brain persistence with a string run key', () => {
  it('regression: reads nothing, subscribes to nothing and refuses writes for a canvas-session key', async () => {
    const p = persistence();
    expect(await p.getMessages('canvas-session-1')).toEqual([]);
    const off = p.subscribeMessages!('canvas-session-1', () => { throw new Error('must not notify'); });
    expect(typeof off).toBe('function');
    off();
    await expect(p.sendMessages('canvas-session-1', [{ role: 'user', content: 'hi' }])).rejects.toThrow(/No such local chat/);
  });
});
