// No `'use client'`: imported only by client components, so it is already on the client side of the boundary.

import { useTranslations } from 'next-intl';
import { Icon, type IconName } from '@/components/ui/Icon';
import { useFormat } from '@/i18n/useFormat';
import { openPreviewInTab, previewDisplayAddress } from '@/lib/browserRuntime/previewAddress';
import { usePreviewFreshness } from './usePreviewFreshness';
import { PREVIEW_SIZES, type PreviewChrome } from './usePreviewChrome';
import type { PreviewPhase } from './useWorkspaceRun';
import styles from './workspaceChrome.module.css';

/**
 * The preview's toolbar: back, forward, restart, the live address and when it last changed, Select to edit, the
 * device size, Agents, open in a tab. Presentational over `usePreviewChrome`; the host decides where it is drawn —
 * above the preview (`PreviewPane`) or in the object panel's header — and there is exactly one.
 *
 * `compact` is the object panel's address row (the Agent World mockup): the address with Open in a new tab beside it, then the
 * device size and Select to edit on the same line — no back, forward or restart, which the panel's Play/Stop and the page cover.
 */
export function PreviewToolbar({ chrome, onOpenAgents, compact = false }: { chrome: PreviewChrome; onOpenAgents?: () => void; compact?: boolean }) {
  const t = useTranslations('ide');
  const { bezel, url, framing } = chrome;
  const openTab = !bezel && (
    <ToolbarIcon icon="external-link" label={t('workspace.openInTab')} disabled={!url} onClick={() => { if (url) openPreviewInTab(url); }} />
  );
  const selectToEdit = !bezel && (
    <button
      type="button"
      className={styles.toolbarButton}
      onClick={() => chrome.arm(!chrome.armed)}
      data-on={chrome.armed || undefined}
      disabled={!url}
      title={t('visualEditHint')}
    >
      <Icon name="cursor" size={15} />
      <span className={styles.toolbarButtonLabel}>{chrome.armed ? t('visualEditOn') : t('visualEdit')}</span>
    </button>
  );
  const sizes = framing !== 'bezel' && (
    <div role="group" aria-label={t('workspace.previewSize')} className={styles.segmented}>
      {PREVIEW_SIZES.map((s) => (
        <button
          key={s.id}
          type="button"
          aria-pressed={chrome.size === s.id}
          onClick={() => chrome.setSize(s.id)}
          aria-label={t(`workspace.size.${s.id}`)}
          title={t(`workspace.size.${s.id}`)}
          className={`${styles.segment} ${styles.segmentIcon}`}
        >
          <Icon name={s.icon} size={15} />
        </button>
      ))}
    </div>
  );
  const agents = chrome.hasAgents && onOpenAgents && url && (
    <button type="button" className={styles.toolbarButton} onClick={() => onOpenAgents()}>
      <span className={styles.toolbarButtonLabel}>{t('workspace.openWorldAgents')}</span>
    </button>
  );
  if (compact) {
    return (
      <div className={styles.previewToolbar} data-compact="" data-testid="preview-toolbar">
        <AddressPill chrome={chrome} />
        {openTab}
        {sizes}
        {selectToEdit}
        {agents}
      </div>
    );
  }
  return (
    <div className={styles.previewToolbar} data-testid="preview-toolbar">
      {!bezel && (
        <>
          <ToolbarIcon icon="chevron-left" label={t('workspace.back')} disabled={!url} onClick={chrome.back} />
          <ToolbarIcon icon="chevron-right" label={t('workspace.forward')} disabled={!url} onClick={chrome.forward} />
        </>
      )}
      <ToolbarIcon icon="refresh" label={t('workspace.restart')} disabled={chrome.starting || !chrome.runnable} onClick={chrome.restart} />
      <AddressPill chrome={chrome} />
      {selectToEdit}
      {sizes}
      {agents}
      {openTab}
    </div>
  );
}

function ToolbarIcon({ icon, label, disabled, onClick }: { icon: IconName; label: string; disabled?: boolean; onClick: () => void }) {
  return (
    <button type="button" className={styles.iconButton} onClick={onClick} disabled={disabled} aria-label={label} title={label}>
      <Icon name={icon} size={17} />
    </button>
  );
}

function AddressPill({ chrome }: { chrome: PreviewChrome }) {
  const t = useTranslations('ide.workspace');
  const fmt = useFormat();
  const { projectId, projectName, url, phase } = chrome;
  const { updatedAt, now } = usePreviewFreshness(projectId, url);
  const live = !!url && phase === 'live';
  const label = addressLabel(phase, live, t);
  return (
    <div className={styles.addressPill}>
      <span role="status" className={styles.addressState} data-live={live || undefined}>
        <span className={styles.dot} data-muted={!live || undefined} />
        {label}
      </span>
      {url && <span title={url} className={styles.addressUrl}>{previewDisplayAddress(url, projectName)}</span>}
      {live && updatedAt != null && (
        <span className={styles.addressFresh}>{t('updatedAgo', { when: fmt.relative(updatedAt, new Date(now)) })}</span>
      )}
    </div>
  );
}

function addressLabel(phase: PreviewPhase, live: boolean, t: ReturnType<typeof useTranslations<'ide.workspace'>>): string {
  if (phase === 'noWebPreview') return t('noWebPreview');
  if (phase === 'starting') return t('statusStarting');
  if (live) return t('statusLive');
  return phase === 'failed' || phase === 'blocked' ? t('statusStopped') : t('statusIdle');
}
