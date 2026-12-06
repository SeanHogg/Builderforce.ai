'use client';

import { ChunkErrorFallback } from '@/components/ChunkErrorFallback';
import { Component } from 'react';
import {
  isChunkLoadError,
  recoverFromChunkError,
  chunkRecoveryAlreadyAttempted,
} from '@/lib/chunkErrorRecovery';
import { reportRenderCrash } from '@/lib/reportError';

/**
 * Boundary that self-heals webpack ChunkLoadError / stale-asset crashes.
 *
 * A `dynamic(() => import(...))` whose chunk 404s (e.g. `466.undefined.js` after
 * a deploy served a stale SW-cached webpack runtime) throws during render. This
 * boundary catches ONLY chunk errors: it purges the stale cache/SW and hard-
 * reloads onto the current build, so the user recovers automatically instead of
 * white-screening. Any non-chunk error is re-thrown so the nearest generic
 * ErrorBoundary handles it. A time-window guard (see chunkErrorRecovery) stops
 * an infinite reload loop when the reload doesn't fix it — then we show a manual
 * "Reload" instead. Replaces the per-editor boundaries that were duplicated in
 * CodeEditor.tsx and FileChangeViewer.tsx.
 */
interface Props {
  children: React.ReactNode;
  /** Inline/embedded surface (e.g. the editor pane) — compact fallback. */
  compact?: boolean;
}
interface State {
  error: Error | null;
}

export class ChunkErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    // Fire recovery from a lifecycle method (side effects are allowed here, not
    // in render). Loop-guarded inside recoverFromChunkError.
    if (!isChunkLoadError(error)) return;
    // Report BEFORE the reload: a chunk error that self-heals is invisible to
    // the user and was invisible to us too, which is exactly how a stale-deploy
    // regression stays unmeasured. A non-chunk error is re-thrown by render()
    // and reported once by the generic boundary above, so only ours is sent here.
    reportRenderCrash(error, { boundary: 'ChunkErrorBoundary', componentStack: info.componentStack });
    void recoverFromChunkError();
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    // Not ours — let the closest generic ErrorBoundary own it.
    if (!isChunkLoadError(error)) throw error;
    // Already reloaded once inside the guard window and still broken → manual.
    return (
      <ChunkErrorFallback
        recovering={!chunkRecoveryAlreadyAttempted()}
        compact={this.props.compact}
      />
    );
  }
}
