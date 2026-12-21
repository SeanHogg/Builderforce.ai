import { expect, it } from 'vitest';
import { cloudModelPort, type CloudModelPortArgs } from './cloudAdapterModel';
import { startCancelWatcher } from './cloudLoopControl';

it.each([true, false])('regression: an interrupted request checks durable Stop before the next poll (cancelled=%s)', async cancelled => {
  const watcher = startCancelWatcher(async () => cancelled, { sleep: () => new Promise<void>(() => {}) });
  const abort = new DOMException('Aborted', 'AbortError');
  const port = cloudModelPort({
    proxy: { complete: async () => { throw abort; } },
    checkCancelled: () => watcher.check(),
    run: { executionId: 7 }, startStep: 0, genParams: {},
    cost: { beforeTurn: async () => null, turnFields: () => ({}) },
    footprint: () => ({ files: 0, repositories: 0 }),
  } as unknown as CloudModelPortArgs);
  await expect(port.complete({ messages: [] }, watcher.controller.signal)).rejects.toBe(abort);
  expect(watcher.controller.signal.aborted).toBe(cancelled);
  watcher.stop();
});
