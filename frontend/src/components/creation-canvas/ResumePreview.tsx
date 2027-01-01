import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { useTranslations } from 'next-intl';
import type { CanvasResumeFamily } from '@/lib/canvasResume';
import { RESUME_DOCUMENT_STYLES } from '@/lib/canvasResumeRenderer';
import styles from './styles/documents.module.css';

const RESUME_STYLE_ELEMENT_ID = 'canvas-resume-document-styles';
let mountedResumeEditors = 0;

/**
 * The résumé document stylesheet, mounted ONCE for the whole page.
 *
 * It used to be an inline `<style>` beside every rendering: one in the preview, one in
 * the compare pane, and one per template thumbnail — thirteen copies of the same four
 * kilobytes inside a single open editor, multiplied again by every résumé card on the
 * board. Each copy is a stylesheet the browser parses and re-matches against the
 * document on mount, and that cost lands exactly when the board is busiest: right after
 * a template fan-out drops ten résumés onto it.
 *
 * The rules are global class selectors, so one copy styles every résumé on the page.
 * Reference-counted rather than mounted-and-left, so a board with no résumé on it does
 * not carry résumé CSS.
 */
export function ResumeDocumentStyles() {
  useEffect(() => {
    mountedResumeEditors += 1;
    if (!document.getElementById(RESUME_STYLE_ELEMENT_ID)) {
      const element = document.createElement('style');
      element.id = RESUME_STYLE_ELEMENT_ID;
      element.textContent = RESUME_DOCUMENT_STYLES;
      document.head.append(element);
    }
    return () => {
      mountedResumeEditors -= 1;
      if (mountedResumeEditors <= 0) document.getElementById(RESUME_STYLE_ELEMENT_ID)?.remove();
    };
  }, []);
  return null;
}

/** The rendered résumé on its page, scaled, with page numbers in the paged modes. */
export function ResumePreview({ html, page, zoom, mode, onClose, closable = true }: { html: string; page: { width: number; height: number }; zoom: number; mode: CanvasResumeFamily['previewMode']; onClose: () => void; closable?: boolean }) {
  const t = useTranslations('creationCanvas.resumeEditor');
  const documentRef = useRef<HTMLDivElement>(null);
  const [pageCount, setPageCount] = useState(1);
  useEffect(() => {
    const element = documentRef.current;
    if (!element) return;
    const calculate = () => setPageCount(Math.max(1, Math.ceil(element.scrollHeight / (page.height * 96 / 25.4))));
    calculate();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(calculate); observer.observe(element);
    return () => observer.disconnect();
  }, [html, page.height]);
  return <div className={styles.resumePreviewShell}>{closable && <button type="button" className={styles.resumePreviewClose} onClick={onClose} aria-label={t('closePreview')}>×</button>}<div className={styles.resumePreviewViewport} data-page-view={mode}><div className={styles.resumePreviewCanvas} style={{ width: `${page.width * zoom / 100}mm`, minHeight: `${page.height * pageCount * zoom / 100}mm`, '--resume-page-height': `${page.height * zoom / 100}mm` } as CSSProperties}><div ref={documentRef} style={{ width: `${page.width}mm`, minHeight: `${page.height}mm`, transform: `scale(${zoom / 100})`, transformOrigin: 'top left' }} dangerouslySetInnerHTML={{ __html: html }} />{mode !== 'continuous' && Array.from({ length: pageCount }, (_, index) => <span key={index} className={styles.resumePageNumber} style={{ top: `calc(var(--resume-page-height) * ${index + 1} - 22px)` }}>{t('pageNumber', { page: index + 1, count: pageCount })}</span>)}</div></div></div>;
}
