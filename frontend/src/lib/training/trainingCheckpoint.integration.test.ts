import { expect, it } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { createTrainingArtifactStore, createTrainingChannel, type TrainingSavedAck } from '@seanhogg/builderforce-webcontainers/app';

it('retains the last acknowledged save and releases its grant after a stop and an over-quota write', async () => {
  const files = new Map([['adapter.safetensors', Uint8Array.of(1, 2, 3)]]);
  const bytes = [...files.values()].reduce((sum, file) => sum + file.byteLength, 0);
  const store = createTrainingArtifactStore({ indexedDB: new IDBFactory() });
  const channel = createTrainingChannel({ store, projectId: 'builderforce', maxBytes: bytes, sharedFlags: false });
  const context = { applicationId: 'run-1', serviceId: 'train', processId: 12 };
  const key = { specProjectId: 'environment-7', serviceId: 'train' };
  channel.expect(context, key);
  expect(channel.startOptions(context)).toBeDefined();
  let stopped = false;
  let onAck: (ack: TrainingSavedAck) => void = () => {};
  channel.connect((_pid, message) => {
    if (message.type === 'checkpoint') stopped = true;
    else onAck(message);
    return true;
  });
  const save = (saveId: number, contents: Map<string, Uint8Array>) => new Promise<TrainingSavedAck>((resolve) => {
    onAck = resolve;
    for (const [path, data] of contents) channel.receive({ type: 'training-artifact', saveId, path, bytes: data }, context);
    channel.receive({ type: 'training-saved', saveId, files: contents.size }, context);
  });
  expect(channel.checkpoint(context.processId)).toBe(1);
  expect(stopped).toBe(true);
  expect((await save(1, files)).ok).toBe(true);
  expect((await save(2, new Map([['oversized', new Uint8Array(bytes + 1)]]))).ok).toBe(false);
  channel.exited(context.processId);
  expect(channel.granted(context.processId)).toBe(false);
  expect(await store.list({ projectId: 'builderforce', ...key, specProjectId: 'other' })).toEqual([]);

  expect(await store.read({ projectId: 'builderforce', ...key }, 'adapter.safetensors')).toEqual(files.get('adapter.safetensors'));
});
