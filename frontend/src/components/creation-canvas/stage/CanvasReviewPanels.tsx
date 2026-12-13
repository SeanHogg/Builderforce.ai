import { useTranslations } from 'next-intl';
import { useCanvasBranchingSlice } from '../canvasBoardSlices';
import { useCanvasActionGroup } from '../canvasActionsContext';
import { useSessionProposalsSlice } from '../chrome/canvasSessionSlices';
import styles from '../styles/stage.module.css';
import shellStyles from '../CreationCanvas.module.css';

/** What Brain proposes to change, one tick per change, before any of it lands. */
export function CanvasChangeSetPanel() {
  const t = useTranslations('creationCanvas');
  const { proposedChanges: changes, acceptedProposalIds: accepted, setAcceptedProposalIds: setAccepted } = useSessionProposalsSlice();
  const { rejectProposedChanges: onReject, applyAndEnableAutoApply: onApplyAndAutoApply, applyProposedChanges: onApply } = useCanvasActionGroup('turns');
  if (!changes.length) return null;
  const toggle = (changeId: string) => setAccepted((current) => { const next = new Set(current); if (next.has(changeId)) next.delete(changeId); else next.add(changeId); return next; });
  return <aside className={styles.changeSetPanel}><header><div><strong>{t('reviewBrainChanges')}</strong><small>{t('reviewBrainChangesHint')}</small></div><button onClick={onReject} aria-label={t('closeChangeSet')}>×</button></header><div>{changes.map((change) => <label key={change.id}><input type="checkbox" checked={accepted.has(change.id)} onChange={() => toggle(change.id)} /><span><b>{change.label}</b><small>{change.type.replace('.', ' ')}</small></span></label>)}</div><footer><button className={shellStyles.secondaryButton} onClick={onReject}>{t('rejectAll')}</button><button className={shellStyles.secondaryButton} disabled={!accepted.size} onClick={onApplyAndAutoApply} title={t('applyAutoApplyHint')}>{t('applyAutoApply')}</button><button className={styles.primaryButton} disabled={!accepted.size} onClick={onApply}>{t('applySelected', { count: accepted.size })}</button></footer></aside>;
}

/** A branch coming home: per object, which version wins. */
export function CanvasMergePanel() {
  const t = useTranslations('creationCanvas');
  const { mergeReview: review, setMergeReview: setReview } = useCanvasBranchingSlice();
  const { applyMerge: onApply } = useCanvasActionGroup('intake');
  if (!review) return null;
  return <aside className={styles.mergePanel}><header><div><strong>{t('mergeBranch')}</strong><p>{t('mergeBranchHint')}</p></div><button onClick={() => setReview(null)} aria-label={t('closeMergeReview')}>×</button></header>{review.items.map((item) => <label key={item.key}><b>{item.source.data.title}</b><small>{item.target ? t('mergeBothContain', { kind: item.source.data.kind }) : t('mergeNewFromBranch', { kind: item.source.data.kind })}</small>{item.target && <span><select aria-label={t('mergeChoiceFor', { title: item.source.data.title })} value={item.choice} onChange={(event) => setReview((current) => current ? { ...current, items: current.items.map((candidate) => candidate.key === item.key ? { ...candidate, choice: event.target.value as 'branch' | 'parent' } : candidate) } : current)}><option value="branch">{t('useBranchVersion')}</option><option value="parent">{t('keepParentVersion')}</option></select></span>}</label>)}<button className={styles.primaryButton} onClick={onApply}>{t('applyReviewedMerge')}</button></aside>;
}
