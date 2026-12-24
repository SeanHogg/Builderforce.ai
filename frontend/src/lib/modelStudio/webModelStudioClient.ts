/**
 * The web's ONE Model Studio client: the package's typed client over the web `apiClient`
 * transports. The apiClient functions are passed THEMSELVES (not wrapped), so every call reaches
 * them with exactly the arguments the client gives — the arity `lib/api.ts` always used.
 * `lib/api.ts`, `huggingFacePublish.ts` and the canvas reach the training and studio-model routes
 * through this object; nothing else spells those requests.
 */
import { createModelStudioClient } from '@builderforce/model-studio/client';
import type { Dataset } from '@builderforce/model-studio/types';
import type { ColumnClassification, DatasetUsePolicy } from '@builderforce/creation-canvas-contract';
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
 * Promote a CLASSIFIED canvas dataset into a fine-tune corpus.
 *
 * Distinct from the Studio's `generateDataset`, which synthesises instruction pairs from a
 * prompt: this carries real rows a person uploaded, together with the classification and
 * the use policy authored on the board. Sending them in one call is deliberate — a corpus
 * created in one request and classified in a second is a corpus that can be trained on in
 * between, which is the window the whole gate exists to close.
 */
export async function importCanvasDataset(input: {
  projectId: number | string;
  name: string;
  examples: Array<{ instruction: string; input?: string; output: string }>;
  capabilityPrompt?: string;
  classifications?: readonly ColumnClassification[];
  usePolicy?: DatasetUsePolicy | null;
  sourceSessionId?: string;
  sourceObjectId?: string;
}): Promise<Dataset> {
  return apiRequest<Dataset>('/api/ide/datasets/import', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
}
