/**
 * The web's ONE Model Studio client: the package's typed client over the web `apiClient`
 * transports. The apiClient functions are passed THEMSELVES (not wrapped), so every call reaches
 * them with exactly the arguments the client gives — the arity `lib/api.ts` always used.
 * `lib/api.ts`, `huggingFacePublish.ts` and the canvas reach the training and studio-model routes
 * through this object; nothing else spells those requests.
 */
import { createModelStudioClient, type ImportDatasetRequest } from '@builderforce/model-studio/client';
import type { Dataset } from '@builderforce/model-studio/types';
import { apiRequest, apiRequestStream, apiRequestText } from '../apiClient';
import { filenameFromResponse } from '../download';
import { recordedFailure } from '../reportError';

export const webModelStudioClient = createModelStudioClient({
  transport: {
    json: apiRequest,
    text: apiRequestText,
    stream: apiRequestStream,
    reportError: (what, error) => { recordedFailure(what, undefined)(error); },
  },
  filenameFromResponse,
});

/**
 * Promote a CLASSIFIED canvas dataset into a fine-tune corpus — the Studio client's
 * `importDataset` (the ONE spelling of `POST /api/ide/datasets/import`), over the web transport.
 *
 * Distinct from the Studio's `generateDataset`, which synthesises instruction pairs from a
 * prompt: this carries real rows a person uploaded, together with the classification and
 * the use policy authored on the board, in one call.
 */
export function importCanvasDataset(input: ImportDatasetRequest): Promise<Dataset> {
  return webModelStudioClient.importDataset(input);
}
