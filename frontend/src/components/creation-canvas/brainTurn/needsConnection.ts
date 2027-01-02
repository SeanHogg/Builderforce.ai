import { isChunkLoadError } from '@builderforce/diagnostics-report';
import { isBrowserOnline } from '@/hooks/useBrowserOnline';
import { GuestAiUnavailableError } from '@/lib/canvasAiErrors';
import { ApiTransportError } from '@/lib/errors/transportFailure';

/** How browsers word a request that got no answer. */
const NO_ANSWER = /failed to fetch|fetch failed|load failed|networkerror/i;

/**
 * A turn failed because this device has no connection: what it asked for, a part of the app or an answer, had to come over the network.
 * Anything else that fails while offline keeps its own words, as does a missing part of the app while online (`chunkErrorRecovery`).
 */
export function needsConnection(error: unknown): boolean {
  if (isBrowserOnline()) return false;
  return isChunkLoadError(error) || error instanceof GuestAiUnavailableError || error instanceof ApiTransportError
    || (error instanceof Error && NO_ANSWER.test(error.message));
}
