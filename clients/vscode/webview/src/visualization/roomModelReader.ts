import { accountUploadPath } from '@builderforce/creation-canvas-contract';
import type { ReadModelFile } from '@builderforce/stage3d';
import { modelFileBytes } from '@builderforce/stage3d/models/mesh';
import { authedResponse } from '../bridge/authedFetch';
import { getToken, refreshToken } from '../bridge/vscodeBridge';

/**
 * Reads an uploaded model for the World's room. One of the account's own uploads is asked for with the account's token; any other
 * address is fetched without credentials, so the token never leaves for somebody else's server.
 */
export function roomModelReader(baseUrl: string): ReadModelFile {
  const account = authedResponse(baseUrl, getToken, refreshToken);
  return async (url, signal) => {
    const upload = accountUploadPath(url, baseUrl);
    const stoppable = { signal: signal ?? null };
    const response = upload ? await account(upload, stoppable) : await fetch(url, { mode: 'cors', credentials: 'omit', ...stoppable });
    if (!response.ok) throw new Error(`the model file could not be read: HTTP ${response.status}`);
    return modelFileBytes(response, signal);
  };
}
