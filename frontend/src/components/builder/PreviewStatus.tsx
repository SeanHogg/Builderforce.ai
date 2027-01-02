// No `'use client'`: imported only by client components, so it is already on the client side of the boundary.

import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui';
import { Icon, type IconName } from '@/components/ui/Icon';
import { useDockedBrain } from '@/lib/brain/dockedBrain';
import { sendWorkspaceCommand } from '@/lib/workspace/workspaceCommands';
import { useBuildFailures } from './useBuildFailures';
import { useFixWithBrain } from './useFixWithBrain';
import { declineTerminalDetail, isRetryableDecline, previewFailureDecline, previewFailureKind, previewFailureLine } from './previewFailure';
import type { RunStep } from '@/lib/runTarget/runProgress';
import styles from './workspaceChrome.module.css';
import type { WorkspaceId } from '@/lib/workspace/workspaceId';

/** `elsewhere`: another app has the tab's one runtime. `stopped`: this one ran and was stopped. */
export type PreviewStatusState = 'starting' | 'failed' | 'blocked' | 'empty' | 'noWebPreview' | 'elsewhere' | 'stopped';

const STEPS: readonly RunStep[] = ['preparing', 'installing', 'starting'];

/** Starting points offered on an empty project — each fills the chat for the person to finish. */
const SUGGESTIONS = ['landing', 'portfolio', 'menu'] as const;

/**
 * What the preview says when there is no app to show. The preview starts by itself, so this
 * shows that it is starting (and which step it is on), why it stopped and how to get it back, or
 * that there is nothing to show yet and where to start. Only an app that was stopped, or that another
 * one replaced, waits for a person: running it again, or stopping the other for it, is theirs to decide.
 */
export function PreviewStatus({ state, step, projectId, onRetry, onOpenVersions, onOpenAgents }: {
  state: PreviewStatusState;
  step: RunStep | null;
  projectId: WorkspaceId;
  onRetry: () => void;
  /** Opens the project's versions, when it has them. */
  onOpenVersions?: () => void;
  onOpenAgents?: () => void;
}) {
  const t = useTranslations('ide.workspace');

  if (state === 'starting') {
    const current = step ? STEPS.indexOf(step) : 0;
    return (
      <StatusCard icon={<span className={styles.spinner} aria-hidden />} title={t('startingTitle')} hint={t('startingHint')} live>
        <ol style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 8, width: '100%', textAlign: 'left' }}>
          {STEPS.map((s, i) => {
            const done = i < current;
            const active = i === current;
            return (
              <li key={s} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 'var(--font-size-small)', color: done ? 'var(--success-text)' : active ? 'var(--text-primary)' : 'var(--text-muted)', fontWeight: active ? 600 : 400 }}>
                <Icon name={done ? 'check' : active ? 'activity' : 'minus'} size={15} />
                {t(`step.${s}`)}
              </li>
            );
          })}
        </ol>
      </StatusCard>
    );
  }

  if (state === 'failed' || state === 'blocked') {
    return <StoppedStatus blocked={state === 'blocked'} projectId={projectId} onRetry={onRetry} onOpenVersions={onOpenVersions} />;
  }

  if (state === 'noWebPreview') {
    return <StatusCard icon={<StatusGlyph name="eye" tone="accent" />} title={t('noWebPreview')} hint={t('noWebPreviewHint')}>
      {onOpenAgents && <Button type="button" variant="primary" size="sm" onClick={() => onOpenAgents()}>{t('openWorldAgents')}</Button>}
    </StatusCard>;
  }

  if (state === 'elsewhere' || state === 'stopped') {
    const words = state === 'stopped' ? { title: t('statusStopped') } : { title: t('elsewhereTitle'), hint: t('elsewhereHint') };
    return <StatusCard icon={<StatusGlyph name="eye" tone="accent" />} {...words}>
      <Button type="button" variant="primary" size="lg" block onClick={onRetry}>{t('runHere')}</Button>
    </StatusCard>;
  }

  return <EmptyStatus />;
}

/** The preview stopped: what broke, and three ways back — Brain fixes it, run it again, or go back a version. */
function StoppedStatus({ blocked, projectId, onRetry, onOpenVersions }: {
  blocked: boolean;
  projectId: WorkspaceId;
  onRetry: () => void;
  onOpenVersions?: () => void;
}) {
  const t = useTranslations('ide.workspace');
  const tReason = useTranslations('livePreview.reason');
  const fixWithBrain = useFixWithBrain();
  // The run's FIRST failure: failures are cleared when a run starts, so the first
  // one recorded since is the cause and anything after it is usually fallout.
  const failure = useBuildFailures(projectId)[0];
  const showTerminal = () => sendWorkspaceCommand(projectId, { type: 'showPanel', panel: 'terminal' });
  const fix = fixWithBrain && failure ? () => fixWithBrain(failure) : null;
  // An install that failed or a runtime that could not start is not "a recent change broke the build": each says what it is.
  const kind = failure ? previewFailureKind(failure) : 'build';
  const decline = failure ? previewFailureDecline(failure) : undefined;
  // A decline is worded (never its bare code); the runtime's own words, when it gave any, go under it.
  const primary = decline ? tReason(decline) : failure ? previewFailureLine(failure) : null;
  const secondary = decline ? (failure ? declineTerminalDetail(decline, failure) : undefined) : failure?.at;
  const title = blocked ? 'blockedTitle' : kind === 'install' ? 'installFailedTitle' : kind === 'runtime' ? 'runtimeFailedTitle' : 'failedTitle';
  // "Try again" only where a retry can cure it (the runtime or the blueprint read failed); any other decline is said by
  // its worded reason alone (no files, a declined service… a retry changes nothing).
  const hint = blocked ? 'blockedHint'
    : kind === 'install' ? 'installFailedHint'
    : kind === 'runtime' ? (isRetryableDecline(decline) ? 'runtimeFailedHint' : null)
    : fix ? 'failedHintFix' : 'failedHint';

  return (
    <StatusCard icon={<StatusGlyph name="warning" tone="error" />} title={t(title)} hint={hint ? t(hint) : undefined}>
      {failure && primary && (
        <div className={styles.failureBox}>
          <span>{primary}</span>
          {secondary && <span style={{ color: 'var(--text-secondary)' }}>{secondary}</span>}
        </div>
      )}
      <div style={{ width: '100%', display: 'grid', gap: 8 }}>
        {fix && (
          <Button type="button" variant="primary" size="sm" onClick={fix}>
            <Icon name="sparkles" size={14} /> {t('fixForMe')}
          </Button>
        )}
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
          <Button type="button" variant={fix ? 'secondary' : 'primary'} size="sm" onClick={onRetry} style={{ flex: '1 1 auto' }}>
            <Icon name="refresh" size={14} /> {t('tryAgain')}
          </Button>
          {onOpenVersions && (
            <Button type="button" variant="secondary" size="sm" onClick={onOpenVersions} style={{ flex: '1 1 auto' }}>
              <Icon name="clock" size={14} /> {t('versions')}
            </Button>
          )}
          <Button type="button" variant="secondary" size="sm" onClick={showTerminal} style={{ flex: '1 1 auto' }}>{t('showTerminal')}</Button>
        </div>
      </div>
    </StatusCard>
  );
}

/** Nothing to show yet: where to start. Each suggestion fills the chat for the person to finish and send. */
function EmptyStatus() {
  const t = useTranslations('ide.workspace');
  const docked = useDockedBrain();
  return (
    <StatusCard icon={<StatusGlyph name="eye" tone="accent" />} title={t('emptyTitle')} hint={t('emptyHint')} dashed>
      {docked && (
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 6 }}>
          {SUGGESTIONS.map((id) => (
            <button key={id} type="button" className={styles.suggestion} onClick={() => docked.seedComposer(t(`suggestion.${id}.prompt`))}>
              {t(`suggestion.${id}.label`)}
            </button>
          ))}
        </div>
      )}
    </StatusCard>
  );
}

function StatusCard({ icon, title, hint, live, dashed, children }: {
  icon: ReactNode;
  title: string;
  /** Absent: the card's content says it all (a worded decline). */
  hint?: string;
  live?: boolean;
  dashed?: boolean;
  children?: ReactNode;
}) {
  return (
    <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', padding: 16, background: 'var(--bg-deep)', overflowY: 'auto' }}>
      <div
        role="status"
        aria-live={live ? 'polite' : undefined}
        style={{
          width: 'min(380px, 100%)', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 14,
          padding: '24px 20px', textAlign: 'center', borderRadius: 'var(--radius-lg)',
          background: 'var(--bg-surface)', border: `1px ${dashed ? 'dashed' : 'solid'} var(--border-subtle)`,
        }}
      >
        {icon}
        <div style={{ display: 'grid', gap: 4 }}>
          <strong style={{ fontSize: 'var(--font-size-card-title)', color: 'var(--text-primary)' }}>{title}</strong>
          {hint && <span style={{ fontSize: 'var(--font-size-small)', color: 'var(--text-secondary)', lineHeight: 1.5 }}>{hint}</span>}
        </div>
        {children}
      </div>
    </div>
  );
}

function StatusGlyph({ name, tone }: { name: IconName; tone: 'error' | 'accent' }) {
  return (
    <span
      aria-hidden
      style={{
        width: 44, height: 44, borderRadius: '50%', display: 'grid', placeItems: 'center',
        background: 'var(--bg-elevated)', border: '1px solid var(--border-subtle)',
        color: tone === 'error' ? 'var(--error-text)' : 'var(--accent)',
      }}
    >
      <Icon name={name} size={20} />
    </span>
  );
}
