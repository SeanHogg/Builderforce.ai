import { accountUploadPath } from '@builderforce/creation-canvas-contract';
import type { ReadModelFile } from '@builderforce/stage3d';
import { authedResponse } from '../bridge/authedFetch';
import { getToken, refreshToken } from '../bridge/vscodeBridge';

/**
 * Reads an uploaded model for the World's room. One of the account's own uploads is asked for with the account's token; any other
 * address is fetched without credentials, so the token never leaves for somebody else's server.
 */
export function roomModelReader(baseUrl: string): ReadModelFile {
  const account = authedResponse(baseUrl, getToken, refreshToken);
  return async (url) => {
    const upload = accountUploadPath(url, baseUrl);
    const response = upload ? await account(upload) : await fetch(url, { mode: 'cors', credentials: 'omit' });
    if (!response.ok) throw new Error(`the model file could not be read: HTTP ${response.status}`);
    return response.arrayBuffer();
  };
}
