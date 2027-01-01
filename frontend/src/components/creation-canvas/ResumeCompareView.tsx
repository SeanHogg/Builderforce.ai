import { useMemo } from 'react';
import { useTranslations } from 'next-intl';
import type { CanvasResumeRevision } from '@/lib/canvasResume';
import { compareResumeDocuments, type ResumeDiffSection } from '@/lib/canvasResumeDiff';
import { renderCanvasResumeRevision } from '@/lib/canvasResumeRenderer';
import styles from './styles/documents.module.css';

export interface ResumeCompareViewProps {
  original: CanvasResumeRevision;
  active: CanvasResumeRevision;
  /** The active version, already rendered by the editor. */
  activeHtml: string;
  /** The changed sections ticked to come back from the original. */
  mergeSections: readonly ResumeDiffSection[];
  onMergeSections: (sections: ResumeDiffSection[]) => void;
  /** Left out when the object is read-only. */
  onMerge?: () => void;
}

/** The original beside the active version, with what changed and a way to take sections back. */
export function ResumeCompareView({ original, active, activeHtml, mergeSections, onMergeSections, onMerge }: ResumeCompareViewProps) {
  const t = useTranslations('creationCanvas.resumeEditor');
  // Memoised for the reason stated in `CanvasResumeEditor`: a render and a structural diff per tick of a box is a stutter.
  const originalHtml = useMemo(() => renderCanvasResumeRevision(original).html, [original]);
  const differences = useMemo(() => original.document && active.document
    ? compareResumeDocuments(original.document, active.document).filter((difference) => difference.changed)
    : [], [original, active]);
  return <div className={styles.resumeCompareShell}>
    {active.id !== original.id && <aside className={styles.resumeDiffSummary}>
      <strong>{t('changesFromOriginal', { count: differences.length })}</strong>
      {differences.length ? differences.map((difference) => <label key={difference.section}>
        <input type="checkbox" checked={mergeSections.includes(difference.section)} onChange={() => onMergeSections(mergeSections.includes(difference.section) ? mergeSections.filter((section) => section !== difference.section) : [...mergeSections, difference.section])} />
        <span>{t(`diff_${difference.section}`)} <small>{t('entryChange', { source: difference.sourceCount, target: difference.targetCount })}</small>{difference.fields.length > 0 && <ul className={styles.resumeFieldDiffs}>{difference.fields.slice(0, 12).map((field) => <li key={field.path}><code>{field.path}</code><del>{typeof field.source === 'string' ? field.source : JSON.stringify(field.source)}</del><ins>{typeof field.target === 'string' ? field.target : JSON.stringify(field.target)}</ins></li>)}</ul>}</span>
      </label>) : <p>{t('noStructuredChanges')}</p>}
      <button type="button" disabled={!onMerge || !mergeSections.length || !original.document || !active.document} onClick={onMerge}>{t('mergeOriginalSections', { count: mergeSections.length })}</button>
    </aside>}
    <div className={styles.resumeCompare}>
      <section><strong>{t('original')}</strong><div className={styles.resumeCompareViewport} dangerouslySetInnerHTML={{ __html: originalHtml }} /></section>
      <section><strong>{t('selectedVersion')}</strong><div className={styles.resumeCompareViewport} dangerouslySetInnerHTML={{ __html: activeHtml }} /></section>
    </div>
  </div>;
}
