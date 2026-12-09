import { Component, type ErrorInfo, type ReactNode } from 'react';
import { ChunkErrorFallback } from '@/components/ChunkErrorBoundary';
import { chunkRecoveryAlreadyAttempted, isChunkLoadError, reportAndRecoverFromChunkCrash } from '@/lib/chunkErrorRecovery';

/**
 * WHEN A LAZY 3D CHUNK WILL NOT LOAD, GO BACK TO WHAT WORKS.
 *
 * The room loads walking (and the played level) as their own chunks. A chunk that fails
 * — a stale deploy, a dropped connection — throws while React renders the lazy boundary,
 * and without this the whole room goes with it. This catches ONLY chunk-load errors
 * (anything else is re-thrown to the generic boundary), REPORTS and recovers them through
 * the same path `ChunkErrorBoundary` uses, tells the user the app is updating (the same `ChunkErrorFallback` `ChunkErrorBoundary` shows), and tells
 * the host so it can step back to the mode that needs no chunk: Look, for walking.
 *
 * `onFail` runs once, from `componentDidCatch`, where React permits side effects.
 */
interface Props {
  /** Which lazy piece this guards, for the report. */
  boundary: string;
  /** Step back to the mode or surface that needs no lazy chunk. */
  onFail: () => void;
  /**
   * What stands in for the children once a chunk has failed. Defaults to the shared DOM
   * notice; a boundary mounted inside an R3F `<Canvas>` MUST pass `null` (a DOM element there
   * is not part of the THREE namespace and takes the whole room down) — its `onFail` has
   * already put the host somewhere that needs no chunk.
   */
  fallback?: ReactNode;
  children: ReactNode;
}

export class LoadFailureBoundary extends Component<Props, { error: Error | null }> {
  state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error): { error: Error } {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    if (!reportAndRecoverFromChunkCrash(error, this.props.boundary, info.componentStack)) return;
    this.props.onFail();
  }

  render(): ReactNode {
    const { error } = this.state;
    if (!error) return this.props.children;
    if (!isChunkLoadError(error)) throw error;
    if (this.props.fallback !== undefined) return this.props.fallback;
    return <ChunkErrorFallback compact recovering={!chunkRecoveryAlreadyAttempted()} />;
  }
}

