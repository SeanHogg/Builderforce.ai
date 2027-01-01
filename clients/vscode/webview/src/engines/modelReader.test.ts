import { expect, it, vi } from 'vitest';

const { setModelReaderWorker, resourceModuleWorker } = vi.hoisted(() => ({
  setModelReaderWorker: vi.fn<(spawn: () => unknown) => void>(),
  resourceModuleWorker: vi.fn((_url: string, name: string) => ({ name })),
}));
vi.mock('@builderforce/stage3d/models/mesh', () => ({ setModelReaderWorker }));
vi.mock('./resourceModuleWorker', () => ({ resourceModuleWorker }));
vi.mock('../../../../../packages/stage3d/src/models/reader/modelReader.worker.ts?worker&url', () => ({ default: 'https://webview.test/media/webview/modelReader.js' }));

import { installModelReader } from './modelReader';

it('regression: 3D model files are read in a worker that the webview may start, not on its page', () => {
  installModelReader();
  const spawn = setModelReaderWorker.mock.calls[0]![0];
  expect(resourceModuleWorker).not.toHaveBeenCalled();
  expect(spawn()).toEqual({ name: 'model-reader' });
  expect(resourceModuleWorker).toHaveBeenCalledWith('https://webview.test/media/webview/modelReader.js', 'model-reader');
});
