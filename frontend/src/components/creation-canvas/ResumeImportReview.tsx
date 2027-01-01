import { useTranslations } from 'next-intl';
import { formatBytes } from '@builderforce/format-bytes';
import type { ResumeImport } from './useResumeImport';
import styles from './styles/documents.module.css';

/** The picked résumé file, waiting to be confirmed, how far its import is, and why it failed. Nothing when no file is waiting. */
export function ResumeImportReview({ resumeImport }: { resumeImport: ResumeImport }) {
  const t = useTranslations('creationCanvas.resumeEditor');
  const { pendingFile: file, stage, error } = resumeImport;
  if (!file) return null;
  const busy = stage !== 'review' && stage !== 'ready';
  const progress = stage === 'uploading' ? 25 : stage === 'extracting' ? 50 : stage === 'ocr' || stage === 'structuring' ? 80 : stage === 'ready' ? 100 : 0;
  const extension = file.name.split('.').pop()?.toUpperCase() || t('fileTypeUnknown');
  return <>
    <section className={styles.resumeImportReview} aria-live="polite">
      <span className={styles.resumeFileIcon} aria-hidden>{extension.slice(0, 4)}</span>
      <div><strong>{file.name}</strong><small>{extension} · {formatBytes(file.size)}</small>
        {busy && <><progress max="100" value={progress} /><small>{t(`importStage_${stage}`)}</small></>}
      </div>
      <div><button type="button" disabled={busy} onClick={() => void resumeImport.confirm()}>{t('confirmImport')}</button><button type="button" disabled={busy} onClick={resumeImport.cancel}>{t('cancelImport')}</button></div>
    </section>
    {error && <p role="alert" className={styles.resumeError}>{error}</p>}
  </>;
}
