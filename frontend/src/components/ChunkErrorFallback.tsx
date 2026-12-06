'use client';

import { Icon } from '@/components/ui/Icon';
import { useTranslations } from 'next-intl';
import { recoverFromChunkError } from '@/lib/chunkErrorRecovery';

/**
 * The UI for a chunk-load failure: "updating…" while an auto-reload is in flight,
 * a manual Reload once the loop guard has stopped auto-reloading. Shared by
 * `ChunkErrorBoundary` (a surface) and `app/global-error.tsx` (the root).
 */
export function ChunkErrorFallback({
  recovering,
  compact,
}: {
  recovering: boolean;
  compact?: boolean;
}) {
  const t = useTranslations('chunkError');

  if (compact) {
    return (
      <div
        style={{
          height: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          color: 'var(--text-muted)',
          fontSize: 'var(--font-size-small)',
          padding: 16,
          textAlign: 'center',
        }}
      >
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
          <p style={{ color: 'var(--text-secondary)', margin: 0, maxWidth: 420 }}>{t('body')}</p>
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
