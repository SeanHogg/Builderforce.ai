'use client';

import { Icon } from '@/components/ui/Icon';
import { useTranslations } from 'next-intl';
import { Component } from 'react';
import {
  isChunkLoadError,
  recoverFromChunkError,
  chunkRecoveryAlreadyAttempted,
  reportAndRecoverFromChunkCrash,
  type ChunkRecoveryOutcome,
} from '@/lib/chunkErrorRecovery';
import { retryWhenReachable } from '@/lib/retryWhenReachable';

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
 * "Reload" instead. With no network nothing is purged or reloaded: it says so, and
 * tries the children again once the app can be reached (`retryWhenReachable`).
 * Replaces the per-editor boundaries that were duplicated in CodeEditor.tsx and FileChangeViewer.tsx.
 */
interface Props {
  children: React.ReactNode;
  /** Inline/embedded surface (e.g. the editor pane) — compact fallback. */
  compact?: boolean;
  /** A chunk failure shows nothing. */
  quiet?: boolean;
  /**
   * Given for an extra the page works without, which must never reload it: with the app reachable the children are tried
   * once more, and this is told when that failed too.
   */
  onGiveUp?: () => void;
  /** Told of a caught chunk failure, so the owner can swap in a fresh import before the retry (see `recoverableSurface`). */
  onChunkError?: () => void;
}
interface State {
  error: Error | null;
  /** Decided once, when the error is caught: the recovery then writes the guard this reads. */
  recovering: boolean;
  /** What the recovery did instead of reloading; null while it is still running (or is reloading). */
  stopped: 'offline' | 'notice' | null;
}

export class ChunkErrorBoundary extends Component<Props, State> {
  state: State = { error: null, recovering: false, stopped: null };

  static getDerivedStateFromError(error: Error): State {
    return { error, recovering: !chunkRecoveryAlreadyAttempted(error), stopped: null };
  }

  private mounted = false;
  private stopRetry: () => void = () => {};
  /** The one retry with the app reachable is spent (`onGiveUp`). Never given back while mounted, so it cannot loop. */
  private retried = false;

  componentDidMount() {
    this.mounted = true;
  }

  componentWillUnmount() {
    this.mounted = false;
    this.stopRetry();
  }

  /** The origin answers again: render the children. A chunk that still fails is caught again, and now recovers. */
  private retry = () => this.setState({ error: null, stopped: null });

  private onOutcome = (outcome: ChunkRecoveryOutcome) => {
    if (!this.mounted) return;
    if (outcome === 'reachable') {
      if (this.retried) this.props.onGiveUp?.();
      else {
        this.retried = true;
        this.retry();
      }
      return;
    }
    if (outcome !== 'offline' && outcome !== 'notice') return;
    this.setState({ stopped: outcome });
    this.stopRetry();
    if (outcome === 'offline') this.stopRetry = retryWhenReachable(this.retry);
  };

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    // Fire recovery from a lifecycle method (side effects are allowed here, not
    // in render). Loop-guarded inside recoverFromChunkError.
    // Reported BEFORE the reload (a self-healing crash is otherwise unmeasured). A non-chunk
    // error is re-thrown by render() and reported once by the generic boundary above.
    const { onChunkError, onGiveUp } = this.props;
    if (reportAndRecoverFromChunkCrash(error, 'ChunkErrorBoundary', info.componentStack, this.onOutcome, !onGiveUp)) onChunkError?.();
  }

  render() {
    const { error, recovering, stopped } = this.state;
    if (!error) return this.props.children;
    // Not ours — let the closest generic ErrorBoundary own it.
    if (!isChunkLoadError(error)) throw error;
    if (this.props.quiet) return null;
    // Already reloaded once inside the guard window and still broken → manual.
    return (
      <ChunkErrorFallback
        recovering={recovering && !stopped}
        offline={stopped === 'offline'}
        compact={this.props.compact}
      />
    );
  }
}

/**
 * The UI for a chunk-load failure: "updating…" while an auto-reload is in flight,
 * a manual Reload once the loop guard has stopped auto-reloading, and the plain
 * reason when the app's host cannot be reached (`offline`). Lives with
 * `ChunkErrorBoundary` (a surface, its only caller in the root layout's closure) and is shared with `app/global-error.tsx` (the root).
 */
export function ChunkErrorFallback({
  recovering,
  offline = false,
  compact,
}: {
  recovering: boolean;
  offline?: boolean;
  compact?: boolean;
}) {
  const t = useTranslations('chunkError');

  if (compact) {
    return (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          gap: 8,
          alignItems: 'center',
          justifyContent: 'center',
          color: 'var(--text-muted)',
          fontSize: 'var(--font-size-small)',
          padding: 16,
          textAlign: 'center',
        }}
      >
        {offline && <span role="status">{t('offlineBody')}</span>}
        {recovering ? (
          <span>{t('recovering')}</span>
        ) : (
          <button
            type="button"
            onClick={() => void recoverFromChunkError(true)}
            style={{
              padding: '6px 12px',
              borderRadius: 'var(--radius-sm)',
              border: '1px solid var(--border-subtle)',
              background: 'var(--bg-base)',
              color: 'var(--text-secondary)',
              cursor: 'pointer',
            }}
          >
            {t('reload')}
          </button>
        )}
      </div>
    );
  }

  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 14,
        padding: 32,
        textAlign: 'center',
        background: 'var(--bg-deep)',
        color: 'var(--text-primary)',
        fontFamily: 'var(--font-display, system-ui, sans-serif)',
      }}
    >
      <div style={{ fontSize: 'var(--font-size-page-title)', animation: recovering ? 'pulse 1.5s ease-in-out infinite' : undefined }}>
        {recovering ? <Icon source="⚡" size="1em" /> : <Icon source="⚠️" size="1em" />}
      </div>
      {recovering ? (
        <p style={{ color: 'var(--text-secondary)', margin: 0 }}>{t('recovering')}</p>
      ) : (
        <>
          <h2 style={{ fontSize: 'var(--font-size-section)', fontWeight: 700, margin: 0 }}>{t('title')}</h2>
          <p style={{ color: 'var(--text-secondary)', margin: 0, maxWidth: 420 }}>{t(offline ? 'offlineBody' : 'body')}</p>
          <button
            type="button"
            onClick={() => void recoverFromChunkError(true)}
            style={{
              marginTop: 8,
              background: 'linear-gradient(135deg, var(--coral-bright), var(--coral-dark))',
              color: 'var(--text-on-accent)',
              border: 'none',
              padding: '10px 24px',
              borderRadius: 'var(--radius-lg)',
              fontFamily: 'var(--font-display, system-ui, sans-serif)',
              fontWeight: 600,
              cursor: 'pointer',
              fontSize: 'var(--font-size-body)',
            }}
          >
            {t('reload')}
          </button>
        </>
      )}
    </div>
  );
}
