/**
 * One operation inside a group card: its key and mode badge, the last run (time,
 * actor, result, summary, duration), a staleness warning, the enable toggle and Run.
 * A live run's progress line replaces the last-run result while it is on screen.
 */
import { useTranslations } from 'next-intl';
import { useFormat } from '@/i18n/useFormat';
import type { OperationView } from './operationsClient';
import type { RunProgress } from './useOperationRunner';

interface Props {
  op: OperationView;
  progress?: RunProgress;
  /** A run or toggle is in flight somewhere on the page. */
  busy: boolean;
  onRun: (op: OperationView) => void;
  onToggle: (op: OperationView, enabled: boolean) => void;
}

const PROGRESS_COLOR: Record<RunProgress['status'], string> = {
  pending: 'var(--text-muted)',
  running: 'var(--text-muted)',
  ok: 'var(--success)',
  failed: 'var(--error)',
  skipped: 'var(--text-muted)',
};

export default function OperationRow({ op, progress, busy, onRun, onToggle }: Props) {
  const t = useTranslations('admin.operations');
  const fmt = useFormat();

  const duration = (ms: number | null): string | null => {
    if (ms == null) return null;
    return ms < 1000
      ? fmt.number(ms, { style: 'unit', unit: 'millisecond' })
      : fmt.number(ms / 1000, { style: 'unit', unit: 'second', maximumFractionDigits: 1 });
  };

  const last = op.lastRun;
  const lastDuration = last ? duration(last.durationMs) : null;

  return (
    <div
      data-testid={`operation-${op.key}`}
      style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'flex-start', justifyContent: 'space-between', padding: '10px 0', borderTop: '1px solid var(--border-subtle)' }}
    >
      <div style={{ flex: '1 1 240px', minWidth: 0 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
          <strong className="ui-text-body" style={{ color: 'var(--text-strong)' }}>{t(`op.${op.key}.label`)}</strong>
          <code className="ui-text-small text-muted">{op.key}</code>
          <span className="badge badge-neutral">{t(`mode.${op.mode}`)}</span>
          {op.dispatches && <span className="badge badge-neutral">{t('badge.dispatches')}</span>}
          {!op.available && <span className="badge badge-neutral">{t('badge.unavailable')}</span>}
          {!op.enabled && <span className="badge badge-neutral">{t('badge.paused')}</span>}
          {op.stale && <span className="badge badge-warning" role="status">{t('badge.stale')}</span>}
        </div>
        <p className="text-muted ui-text-small" style={{ margin: '2px 0 0', overflowWrap: 'anywhere' }}>{t(`op.${op.key}.description`)}</p>

        <div className="ui-text-small" style={{ marginTop: 4, overflowWrap: 'anywhere' }}>
          {progress ? (
            <span style={{ color: PROGRESS_COLOR[progress.status] }}>
              {t(`progress.${progress.status}`)}
              {progress.detail ? <span className="text-muted">{` · ${progress.detail}`}</span> : null}
            </span>
          ) : !last ? (
            <span className="text-muted">{t('lastRun.never')}</span>
          ) : (
            <>
              <span style={{ color: last.ok === false ? 'var(--error)' : last.ok ? 'var(--success)' : 'var(--text-muted)' }}>
                {last.ok === false ? t('lastRun.failed') : last.ok ? t('lastRun.ok') : t('lastRun.unfinished')}
              </span>
              <span className="text-muted">
                {` · ${fmt.dateTime(last.startedAt)}`}
                {` · ${last.actorUserId ? t('lastRun.byOperator', { actor: last.actorUserId }) : t(`lastRun.trigger.${last.trigger}`)}`}
                {lastDuration ? ` · ${lastDuration}` : ''}
                {last.summary ? ` · ${last.summary}` : ''}
              </span>
            </>
          )}
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: busy ? 'not-allowed' : 'pointer' }}>
          <input
            type="checkbox"
            aria-label={t('toggle', { key: op.key })}
            checked={op.enabled}
            disabled={busy}
            onChange={(event) => onToggle(op, event.target.checked)}
          />
          <span className="text-muted ui-text-small">{op.enabled ? t('status.on') : t('status.off')}</span>
        </label>
        <button
          type="button"
          className="btn-ghost"
          disabled={busy || !op.available || !op.enabled}
          onClick={() => onRun(op)}
        >
          {progress?.status === 'running' ? t('running') : t('run')}
        </button>
      </div>
    </div>
  );
}
