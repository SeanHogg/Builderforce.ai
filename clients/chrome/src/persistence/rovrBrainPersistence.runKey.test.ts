import { describe, expect, it, vi } from 'vitest';
import { createMemoryRecords } from '../store/records';
import { createRovrBrainPersistence } from './rovrBrainPersistence';

describe('Rovr Brain persistence with a string run key', () => {
  it('regression: a canvas-session key reads nothing, subscribes to nothing and refuses writes', async () => {
    const records = createMemoryRecords();
    const run = { sendMessages: vi.fn(async () => []) } as never;
    const p = createRovrBrainPersistence(records, run);

    expect(await p.getMessages('canvas-session-1')).toEqual([]);
    p.subscribeMessages!('canvas-session-1', () => undefined)();
    await expect(p.sendMessages('canvas-session-1', [{ role: 'user', content: 'hi' }])).rejects.toThrow(/No such Rovr chat/);
    expect((run as { sendMessages: ReturnType<typeof vi.fn> }).sendMessages).not.toHaveBeenCalled();
  });
});
