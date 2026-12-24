import { describe, expect, it, vi } from 'vitest';

const { browserKnowledgeIndex } = vi.hoisted(() => ({
  browserKnowledgeIndex: vi.fn(async (): Promise<unknown> => undefined),
}));
vi.mock('@builderforce/knowledge-browser', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@builderforce/knowledge-browser')>()),
  browserKnowledgeIndex,
}));
vi.mock('@/lib/brainMemoryHooks', () => ({ gatedBrainMemoryHooks: () => undefined }));

import { canvasMemoryPorts } from './canvasMemoryPorts';
import { selectedPacksForProject } from './evermindPackRecall';

const evermind = (projectId: number, knowledgePacks?: unknown) => ({ data: { kind: 'evermind', resourceId: `evermind:${projectId}`, knowledgePacks } });

/** The `packIds` the ONE shared knowledge recall handed the browser index for a board of `nodes`. */
async function packIdsRecalledFor(nodes: Parameters<typeof selectedPacksForProject>[0]): Promise<readonly string[] | undefined> {
  browserKnowledgeIndex.mockClear();
  const ports = canvasMemoryPorts({ projectId: 7, persistence: 'server', memoryEnabled: false, packIds: selectedPacksForProject(nodes, 7) });
  await ports.recall?.recall({ query: 'termination', limit: 8 });
  expect(browserKnowledgeIndex).toHaveBeenCalledTimes(1);
  const [, opts] = browserKnowledgeIndex.mock.calls[0] as unknown as [unknown, { packIds?: readonly string[] } | undefined];
  return opts?.packIds;
}

describe('selectedPacksForProject', () => {
  it('reads the packs of the board Evermind(s) of the project, de-duplicated', () => {
    const nodes = [
      evermind(7, ['pack:docs', 'pack:legal']),
      evermind(7, ['pack:docs', 3]),
      evermind(8, ['pack:other']),
      { data: { kind: 'chat', resourceId: 'evermind:7', knowledgePacks: ['pack:chat'] } },
    ];
    expect(selectedPacksForProject(nodes, 7)).toEqual(['pack:docs', 'pack:legal']);
  });

  it('is empty with no project or no Evermind selection', () => {
    expect(selectedPacksForProject([evermind(7, ['pack:docs'])], null)).toEqual([]);
    expect(selectedPacksForProject([evermind(7)], 7)).toEqual([]);
  });
});

describe('canvasMemoryPorts — Evermind pack picker', () => {
  it('regression: the picker selection narrows the ONE shared recall to the selected packs; an empty selection recalls every pack', async () => {
    expect(await packIdsRecalledFor([evermind(7, ['pack:legal'])])).toEqual(['pack:legal']);
    // No selection: no narrowing reaches the index, so it merges every project pack.
    expect(await packIdsRecalledFor([evermind(7, [])])).toEqual([]);
    expect(await packIdsRecalledFor([])).toEqual([]);
  });

  it('an absent selection leaves the shared recall unfiltered', async () => {
    browserKnowledgeIndex.mockClear();
    await canvasMemoryPorts({ projectId: 7, persistence: 'server', memoryEnabled: false }).recall?.recall({ query: 'q', limit: 4 });
    expect(browserKnowledgeIndex).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ packIds: undefined }));
  });

  it('regression: the recall reports a selection of deleted packs through the injected reporter (the index receives one)', async () => {
    browserKnowledgeIndex.mockClear();
    await canvasMemoryPorts({ projectId: 7, persistence: 'server', memoryEnabled: false, packIds: ['pack:gone'] }).recall?.recall({ query: 'q', limit: 4 });
    const [, opts] = browserKnowledgeIndex.mock.calls[0] as unknown as [unknown, { report?: unknown }];
    expect(typeof opts.report).toBe('function');
  });
});
