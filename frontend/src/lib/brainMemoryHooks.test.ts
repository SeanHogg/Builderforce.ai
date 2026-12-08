import { describe, expect, it } from 'vitest';
import { gatedBrainMemoryHooks } from './brainMemoryHooks';

describe('gatedBrainMemoryHooks', () => {
  it('regression: memory off passes no hooks (no recall, no learn)', () => {
    expect(gatedBrainMemoryHooks({ projectId: 7, memoryEnabled: false })).toBeUndefined();
  });

  it('regression: no project passes no hooks even with memory on', () => {
    expect(gatedBrainMemoryHooks({ projectId: null, memoryEnabled: true })).toBeUndefined();
  });

  it('memory on with a project passes recall and the answer-cache write', () => {
    const hooks = gatedBrainMemoryHooks({ projectId: 7, chatId: 3, memoryEnabled: true });
    expect(typeof hooks?.recall).toBe('function');
    expect(typeof hooks?.cacheAnswer).toBe('function');
  });
});
