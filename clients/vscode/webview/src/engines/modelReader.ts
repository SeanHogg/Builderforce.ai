/**
 * How this webview starts the worker that reads 3D model files (`@builderforce/stage3d/models/mesh`): through the ONE wrapper every
 * webview worker goes through, as the page may not start one from the resource origin itself. Without this the files would be read on
 * the page.
 */
import { setModelReaderWorker } from '@builderforce/stage3d/models/mesh';
import modelReaderUrl from '../../../../../packages/stage3d/src/models/reader/modelReader.worker.ts?worker&url';
import { resourceModuleWorker } from './resourceModuleWorker';

export function installModelReader(): void {
  setModelReaderWorker(() => resourceModuleWorker(modelReaderUrl, 'model-reader') as unknown as ReturnType<NonNullable<Parameters<typeof setModelReaderWorker>[0]>>);
}
