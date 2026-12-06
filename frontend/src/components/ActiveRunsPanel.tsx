import { useCallback, useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { usePolledResource } from '@/hooks/usePolledResource';
import { runtimeApi } from '@/lib/builderforceApi';
import { createLiveRunsReader, elapsedNow, EMPTY_LIVE_RUNS, type ActiveRun, type LiveRunsSnapshot } from '@/lib/liveRunsApi';
import { RoleGate } from '@/components/RoleGate';
import { RunCredits } from '@/components/RunCredits';
import { useConfirm } from '@/components/ConfirmProvider';
import { useErrorText } from '@/i18n/useErrorMessage';
/**
 * Fleet "what's running right now": every non-terminal execution across the
 * tenant, on-prem and cloud, with elapsed time and a working Cancel. This is the
 * live fleet view the dashboard's rolled-up counts couldn't provide, and the only
 * place a cloud agent shows as actively running (cloud agents are stateless
 * server-side, so "running" is derived from in-flight executions).
 *
 * Self-contained: checks on a 4s cadence while anything is running, 20s while the
 * fleet is idle (only a new run starting needs noticing then), never while the tab
 * is hidden, and renders nothing when the fleet is idle, so callers can drop it in
 * without gating on entitlement or run state.
 *
 * There is no tenant-wide execution push to ride (the realtime rooms are per
 * project), so a tick is the cheap VERSION check of the ONE live-runs read
 * (`lib/liveRunsApi`): the server answers `unchanged` — one KV read, no database,
 * no payload — until some run changes state, and only then ships the list. The
 * elapsed clocks advance locally from the snapshot's arrival time.
 */

const POLL_MS = 4000;
const IDLE_POLL_MS = 20_000;

function fmtElapsed(ms: number | null): string {
  if (ms == null) return '—';
  const s = Math.floor(ms / 1000);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ${s % 60}s`;
  const h = Math.floor(m / 60);
  return `${h}h ${m % 60}m`;
}

const KIND_PILL: Record<ActiveRun['kind'], { labelKey: 'kind.cloud' | 'kind.onPrem'; bg: string; fg: string }> = {
  cloud: { labelKey: 'kind.cloud', bg: 'rgba(124,131,253,0.15)', fg: 'var(--indigo-bright, var(--indigo-bright))' },
  'on-prem': { labelKey: 'kind.onPrem', bg: 'rgba(0,229,204,0.15)', fg: 'var(--cyan-bright, var(--cyan-bright))' },
};

export function ActiveRunsPanel() {
  const t = useTranslations('activeRuns');
  const errorText = useErrorText();
  const confirm = useConfirm();
  const reader = useMemo(() => createLiveRunsReader(), []);
  const [snapshot, setSnapshot] = useState<LiveRunsSnapshot | null>(null);
  // Re-rendered every tick (even an `unchanged` one) so the elapsed clocks move.
  const [now, setNow] = useState(() => Date.now());
  const runs: ActiveRun[] | null = snapshot ? snapshot.active : null;
  const [cancelling, setCancelling] = useState<Set<number>>(new Set());
  const [stoppingAll, setStoppingAll] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      setSnapshot(await reader.read());
    } catch {
      setSnapshot((prev) => prev ?? EMPTY_LIVE_RUNS);
    } finally {
      setNow(Date.now());
    }
  }, [reader]);

  usePolledResource(load, { intervalMs: runs && runs.length > 0 ? POLL_MS : IDLE_POLL_MS });

  const cancel = useCallback(async (id: number) => {
    setCancelling((prev) => new Set(prev).add(id));
    try {
      await runtimeApi.cancel(id);
      await load();
    } catch {
      /* surfaced on next poll */
    } finally {
      setCancelling((prev) => { const next = new Set(prev); next.delete(id); return next; });
    }
  }, [load]);

  const stopAll = useCallback(async () => {
    if (!runs?.length || !(await confirm({
      title: t('stopAllTitle'),
      message: t('stopAllMessage', { count: runs.length }),
      confirmLabel: t('stopAll'),
      destructive: true,
    }))) return;
    setStoppingAll(true);
    setError('');
    try {
      const result = await runtimeApi.cancelAll();
      if (result.failed.length > 0) {
        setError(t('stopFailed', { count: result.failed.length }));
      }
      await load();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setStoppingAll(false);
    }
  }, [confirm, errorText, load, runs, t]);

  // Idle fleet (or first load) → render nothing; this component owns its visibility.
  if (!runs || runs.length === 0) return null;

  return (
    <div
      style={{
        background: 'var(--bg-base)',
        border: '1px solid var(--border-subtle)',
        borderRadius: 'var(--radius-lg)',
        padding: 16,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, marginBottom: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span
            style={{ width: 8, height: 8, borderRadius: '50%', background: 'var(--coral-bright)', boxShadow: '0 0 0 3px rgba(244,114,94,0.2)' }}
          />
          <div style={{ fontWeight: 600, fontSize: 14, color: 'var(--text-primary)' }}>
            {t('workingNow')} <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}>({runs.length})</span>
          </div>
        </div>
        <RoleGate capability="runtime.execute">
          <button
            type="button"
            onClick={() => void stopAll()}
            disabled={stoppingAll}
            aria-label={t('stopAllAria')}
            style={{
              minHeight: 36, padding: '7px 12px', borderRadius: 'var(--radius-md)',
              border: '1px solid var(--coral-bright)',
              background: 'rgba(244,114,94,0.1)', color: 'var(--coral-bright)',
              fontSize: 12, fontWeight: 700, cursor: stoppingAll ? 'default' : 'pointer',
              opacity: stoppingAll ? 0.6 : 1,
            }}
          >
            {stoppingAll ? t('stoppingAll') : `■ ${t('stopAll')}`}
          </button>
        </RoleGate>
      </div>

      {error && <div role="alert" style={{ color: 'var(--error-text)', fontSize: 12, marginBottom: 10 }}>{error}</div>}

      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {runs.map((r) => {
          const pill = KIND_PILL[r.kind];
          return (
            <div
              key={r.id}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 12,
                padding: '8px 10px',
                borderRadius: 'var(--radius-md)',
                background: 'var(--bg-elevated)',
              }}
            >
              <span
                style={{
                  fontSize: 10, fontWeight: 700, padding: '2px 6px', borderRadius: 'var(--radius-sm)',
                  background: pill.bg, color: pill.fg, flexShrink: 0,
                }}
              >
                {t(pill.labelKey)}
              </span>
              <span style={{ flex: 1, minWidth: 0, display: 'grid', gap: 2 }}>
                <span
                  style={{ fontSize: 12, color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                  title={r.taskTitle}
                >
                  {r.taskTitle}
                </span>
                <span style={{ fontSize: 10, color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {r.agentName ?? (r.kind === 'on-prem' ? t('agentHostLabel', { id: r.agentHostId ?? '' }) : r.cloudAgentRef ?? t('cloudAgent'))} · {r.projectName}
                </span>
              </span>
              <span style={{ fontSize: 11, color: 'var(--text-muted)', flexShrink: 0 }}>{r.status}</span>
              <RunCredits credits={r.creditsCharged} style={{ fontSize: 11, color: 'var(--text-muted)', flexShrink: 0, fontVariantNumeric: 'tabular-nums' }} />
              <span style={{ fontSize: 11, color: 'var(--text-muted)', flexShrink: 0, fontVariantNumeric: 'tabular-nums' }}>
                {fmtElapsed(snapshot ? elapsedNow(r, snapshot, now) : r.elapsedMs)}
              </span>
              {/* Watching the fleet is a read; CANCELLING a run is dispatch-tier
                  (requireRole(DEVELOPER) on /api/runtime/executions/:id/cancel). */}
              <RoleGate capability="runtime.execute" style={{ flexShrink: 0 }}>
                <button
                  type="button"
                  onClick={() => void cancel(r.id)}
                  disabled={cancelling.has(r.id)}
                  style={{
                    fontSize: 11, fontWeight: 600, padding: '4px 10px', borderRadius: 'var(--radius-sm)',
                    border: '1px solid var(--border-subtle)', background: 'var(--bg-base)',
                    color: 'var(--coral-bright)',
                    cursor: cancelling.has(r.id) ? 'default' : 'pointer', opacity: cancelling.has(r.id) ? 0.5 : 1,
                    flexShrink: 0,
                  }}
                >
                  {cancelling.has(r.id) ? t('cancelling') : t('cancel')}
                </button>
              </RoleGate>
            </div>
          );
        })}
      </div>
    </div>
  );
}
