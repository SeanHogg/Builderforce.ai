import { describe, expect, it, vi } from 'vitest';

const { reported, browserKnowledgeIndex, memoryRecall } = vi.hoisted(() => ({
  reported: vi.fn(),
  browserKnowledgeIndex: vi.fn(async (): Promise<unknown> => undefined),
  memoryRecall: vi.fn(async () => null),
}));
// The web's background-failure reporter, observed at its seam (`recordedFailure`).
vi.mock('@/lib/reportError', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/reportError')>()),
  recordedFailure: <T,>(what: string, fallback: T) => (caught: unknown) => { reported(what, caught); return fallback; },
}));
vi.mock('@builderforce/knowledge-browser', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@builderforce/knowledge-browser')>()),
  browserKnowledgeIndex,
}));
vi.mock('@/lib/brainMemoryHooks', () => ({
  gatedBrainMemoryHooks: ({ memoryEnabled }: { memoryEnabled: boolean }) =>
    memoryEnabled ? { recall: memoryRecall, answer: vi.fn(), cacheAnswer: vi.fn() } : undefined,
}));

import { canvasMemoryPorts } from './canvasMemoryPorts';

// OWN-G010: the canvas's run reads the SAME project knowledge recall the web chat's does (`webKnowledgeRecallSource`).
describe('canvasMemoryPorts — knowledge recall', () => {
  it('regression: a server board with a project binds the knowledge recall port', () => {
    const ports = canvasMemoryPorts({ projectId: 7, persistence: 'server', memoryEnabled: true });
    expect(typeof ports.recall?.recall).toBe('function');
  });

  it('keeps the knowledge recall when the Evermind memory switch is off (project grounding, like PreFetch)', () => {
    const ports = canvasMemoryPorts({ projectId: 7, persistence: 'server', memoryEnabled: false });
    expect(typeof ports.recall?.recall).toBe('function');
  });

  it('a local board or a board with no project has no recall port', () => {
    expect(canvasMemoryPorts({ projectId: 7, persistence: 'local', memoryEnabled: true }).recall).toBeUndefined();
    expect(canvasMemoryPorts({ projectId: null, persistence: 'server', memoryEnabled: true }).recall).toBeUndefined();
  });

  it('regression: pack cards reach the turn ONCE — the Evermind memory recall is the learned-memory recall untouched (no second pack merge)', async () => {
    const ports = canvasMemoryPorts({ projectId: 7, persistence: 'server', memoryEnabled: true });
    expect(ports.evermind?.recall).toBe(memoryRecall);
    await ports.evermind?.recall('termination');
    // The memory recall asked nothing of the knowledge index; only the shared recall port reads packs.
    expect(browserKnowledgeIndex).not.toHaveBeenCalled();
  });

  it('regression: a failed knowledge recall is REPORTED and answers no knowledge', async () => {
    browserKnowledgeIndex.mockRejectedValueOnce(new Error('scopes unreachable'));
    const ports = canvasMemoryPorts({ projectId: 7, persistence: 'server', memoryEnabled: false });
    await expect(ports.recall?.recall({ query: 'billing', limit: 8 })).resolves.toEqual([]);
    expect(reported).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ message: 'scopes unreachable' }));
  });
});
