import { useEffect } from 'react';
import { recoverIfChunkLoadError } from '@/lib/chunkErrorRecovery';

/**
 * A surface that caught a turn's error and only SHOWS it (a chat's error banner) hands it to the ONE guarded chunk
 * recovery: a chunk of an earlier deploy (a long-open tab) reloads once, else raises the "new version" notice.
 * Any other error is left to the surface. Runs when the error changes.
 */
export function useChunkLoadRecovery(error: unknown): void {
  useEffect(() => {
    if (error) recoverIfChunkLoadError(error);
  }, [error]);
}
