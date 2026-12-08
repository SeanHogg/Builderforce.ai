import React from 'react';
import { useTranslations } from 'next-intl';
import type { useUsageAi } from './useUsageAi';

/** "AI Analyze" button, its error banner and the generated Claude Code prompt box. */
export function UsageAiSection({ ai }: { ai: ReturnType<typeof useUsageAi> }) {
  const t = useTranslations('admin');
  return (
    <>
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, alignItems: 'center' }}>
        <button
          type="button"
          className="btn-primary"
          onClick={ai.analyze}
          disabled={ai.loading}
          title={t('usage.aiAnalyzeTooltip')}
        >
          {ai.loading ? t('usage.analyzing') : t('usage.aiAnalyze')}
        </button>
      </div>
      {ai.error && (
        <div className="error-banner" style={{ fontSize: 13 }}>{ai.error}</div>
      )}
      {ai.prompt && (
        <div className="health-card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div className="health-label">{t('usage.claudePromptLabel')}</div>
            <button type="button" className="btn-ghost" onClick={ai.copy}>
              {ai.copied ? `✓ ${t('common.copied')}` : t('common.copy')}
            </button>
          </div>
          <textarea
            readOnly
            value={ai.prompt}
            style={{
              width: '100%',
              minHeight: 240,
              fontFamily: 'var(--font-mono, monospace)',
              fontSize: 12,
              padding: 12,
              background: 'var(--bg-surface)',
              color: 'var(--text-primary)',
              border: '1px solid var(--border)',
              borderRadius: 'var(--radius-sm)',
              resize: 'vertical',
            }}
          />
        </div>
      )}
    </>
  );
}
