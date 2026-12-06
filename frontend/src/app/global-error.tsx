'use client';

import { useEffect, useState } from 'react';
import { NextIntlClientProvider, useTranslations } from 'next-intl';
import { ChunkErrorFallback } from '@/components/ChunkErrorFallback';
import { chunkRecoveryAlreadyAttempted, isChunkLoadError, recoverFromChunkError } from '@/lib/chunkErrorRecovery';
import { reportRenderCrash } from '@/lib/reportError';
import { defaultMessages } from '@/i18n/catalog';
import { ignoreEnvironmentFallback } from '@/i18n/onError';
import './globals.css';

/**
 * Root error boundary: whatever escapes every nested boundary lands here, instead
 * of Next's bare "Application error: a client-side exception has occurred".
 *
 * A chunk-load failure (a stalled or stale asset) self-heals the same way
 * `ChunkErrorBoundary` does — `recoverFromChunkError` always reaches a reload, and
 * the shared `ChunkErrorFallback` shows the progress / manual Reload. Anything else
 * is reported and offers "Try again".
 *
 * It replaces the root layout, so it owns `<html><body>` and the locale provider.
 * The default catalog is bundled in the browser (it is empty only on the edge
 * server, where this boundary does not render).
 */
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    // Same persisted theme the root layout's head script applies; a replaced layout drops that script.
    try {
      const saved = localStorage.getItem('bf-theme');
      const theme = saved === 'light' ? 'light' : saved === 'system' && window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
      document.documentElement.dataset.theme = theme;
    } catch {
      // Storage blocked: the dark default stands.
    }
  }, []);

  return (
    <html lang="en" data-theme="dark">
      <body>
        <NextIntlClientProvider locale="en" messages={defaultMessages ?? {}} onError={ignoreEnvironmentFallback}>
          {isChunkLoadError(error) ? <ChunkRecovery error={error} /> : <GenericError error={error} reset={reset} />}
        </NextIntlClientProvider>
      </body>
    </html>
  );
}

function ChunkRecovery({ error }: { error: Error }) {
  // Decided once, before the effect writes the loop-guard stamp (which would flip it to "failed").
  const [recovering] = useState(() => !chunkRecoveryAlreadyAttempted());
  useEffect(() => {
    reportRenderCrash(error, { boundary: 'global-error' });
    void recoverFromChunkError();
  }, [error]);
  return <ChunkErrorFallback recovering={recovering} />;
}

function GenericError({ error, reset }: { error: Error; reset: () => void }) {
  const t = useTranslations('chunkError');
  useEffect(() => {
    reportRenderCrash(error, { boundary: 'global-error' });
  }, [error]);
  return (
    <div
      role="alert"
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
      <h2 style={{ fontSize: 'var(--font-size-section)', fontWeight: 700, margin: 0 }}>{t('genericTitle')}</h2>
      <p style={{ color: 'var(--text-secondary)', margin: 0, maxWidth: 420 }}>{t('genericBody')}</p>
      <button
        type="button"
        onClick={reset}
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
        {t('tryAgain')}
      </button>
    </div>
  );
}
