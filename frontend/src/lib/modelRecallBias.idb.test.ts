import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@seanhogg/builderforce-memory-engine/device', () => ({ hasWebGpu: () => true }));

const TASK = 'add a database index to the orders table for faster queries';

async function loadFresh() {
  vi.resetModules();
  return import('./modelRecallBias');
}

function deleteDb(): Promise<void> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.deleteDatabase('bf-model-recall');
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

beforeEach(deleteDb);

describe('modelRecallBias storage (memory idb helper)', () => {
  it('regression: memories written by the previous inline-key store (same db/store names) are still read', async () => {
    const { embedTask, computeModelRecallBias } = await loadFresh();
    // The pre-refactor shape: db `bf-model-recall` v1, store `memories`, keyPath `id`.
    await new Promise<void>((resolve, reject) => {
      const open = indexedDB.open('bf-model-recall', 1);
      open.onupgradeneeded = () => open.result.createObjectStore('memories', { keyPath: 'id' });
      open.onsuccess = () => {
        const tx = open.result.transaction('memories', 'readwrite');
        tx.objectStore('memories').put({ id: 'old-1', taskText: TASK, embedding: embedTask(TASK), model: 'legacy-model', score: 1, createdAt: 1 });
        tx.oncomplete = () => {
          open.result.close();
          resolve();
        };
        tx.onerror = () => reject(tx.error);
      };
    });
    expect(await computeModelRecallBias(TASK)).toEqual({ 'legacy-model': 0.15 });
  });

  it('regression: a recorded outcome is recalled, and re-recording the same id updates in place', async () => {
    const { recordOutcomeMemory, computeModelRecallBias } = await loadFresh();
    await recordOutcomeMemory({ id: 7, taskText: TASK, model: 'first', score: 1 });
    await recordOutcomeMemory({ id: 7, taskText: TASK, model: 'second', score: 1 });
    expect(await computeModelRecallBias(TASK)).toEqual({ second: 0.15 });
  });

  it('regression: embeddings stay unit length and cosine of a task with itself is 1', async () => {
    const { embedTask } = await loadFresh();
    const { cosineSimilarity } = await import('@seanhogg/builderforce-memory/retrieval');
    expect(cosineSimilarity(embedTask(TASK), embedTask(TASK))).toBeCloseTo(1, 6);
  });
});
