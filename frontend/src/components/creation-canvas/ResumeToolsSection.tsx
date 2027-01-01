import { useTranslations } from 'next-intl';
import type { CanvasResumeDocument, CanvasResumeRevision } from '@/lib/canvasResume';
import { resumeFieldRewritePrompt, resumeTailorPrompt, type ResumeAiField } from '@/lib/canvasResumeAts';
import { applyResumeBulletConsolidation } from '@/lib/canvasResumeConsolidate';
import type { ResumeTools } from './useResumeTools';
import styles from './styles/documents.module.css';

export interface ResumeToolsSectionProps {
  active: CanvasResumeRevision;
  tools: ResumeTools;
  editable: boolean;
  onTailor?: (prompt: string) => void;
  /** Writes the active version's document with the chosen duplicate bullets merged. */
  onConsolidate: (document: CanvasResumeDocument) => void;
}

/** The Tools section: rewrite one field, tailor to a job, merge duplicate bullets. */
export function ResumeToolsSection({ active, tools, editable, onTailor, onConsolidate }: ResumeToolsSectionProps) {
  const t = useTranslations('creationCanvas.resumeEditor');
  const { aiField, aiDirection, jobDescription, ats, bulletSuggestions, excludedSuggestions } = tools;
  const selected = bulletSuggestions.filter((suggestion) => !excludedSuggestions.includes(suggestion.id));
  return <div className={styles.resumeSectionBody}>
    <details className={styles.resumeAtsPanel}>
      <summary>{t('aiWritingTools')}</summary>
      <label><span>{t('aiTargetField')}</span><select value={aiField} onChange={(event) => tools.setAiField(event.target.value as ResumeAiField)}>
        <option value="basics.summary">{t('aiFieldSummary')}</option>
        <option value="basics.label">{t('aiFieldHeadline')}</option>
      </select></label>
      <label><span>{t('aiDirection')}</span><textarea value={aiDirection} placeholder={t('aiDirectionPlaceholder')} onChange={(event) => tools.setAiDirection(event.target.value)} /></label>
      <button type="button" disabled={!onTailor || !active.document} onClick={() => onTailor?.(resumeFieldRewritePrompt(active, aiField, aiDirection))}>
        {aiField === 'basics.summary' ? t('rewriteSelectedField') : t('createResumeHook')}
      </button>
    </details>
    <details className={styles.resumeAtsPanel}>
      <summary>{t('tailorForJob')}</summary>
      <label><span>{t('jobDescription')}</span><textarea value={jobDescription} placeholder={t('jobDescriptionPlaceholder')} onChange={(event) => tools.setJobDescription(event.target.value)} /></label>
      {ats && <div className={styles.resumeAtsResults}>
        <strong>{t('atsScore', { score: ats.score })}</strong>
        <div><span>{t('matchedKeywords')}</span>{ats.matchedKeywords.slice(0, 20).map((keyword) => <i key={keyword} data-match>{keyword}</i>)}</div>
        <div><span>{t('missingKeywords')}</span>{ats.missingKeywords.slice(0, 20).map((keyword) => <i key={keyword}>{keyword}</i>)}</div>
      </div>}
      <button type="button" disabled={!onTailor || !active.document || jobDescription.trim().length < 40} onClick={() => {
        if (!active.document || !ats) return;
        onTailor?.(resumeTailorPrompt(active, jobDescription, ats));
      }}>{t('askRecruiterToTailor')}</button>
    </details>
    <details className={styles.resumeAtsPanel}>
      <summary>{t('consolidateBullets')}</summary>
      {bulletSuggestions.length ? <div className={styles.resumeBulletSuggestions}>{bulletSuggestions.map((suggestion) => <article key={suggestion.id}><label><input type="checkbox" checked={!excludedSuggestions.includes(suggestion.id)} onChange={() => tools.toggleSuggestion(suggestion.id)} /><strong>{suggestion.bullet}</strong></label><small>{t('duplicateBulletsFound', { count: suggestion.duplicates.length })}</small>{suggestion.duplicates.map((duplicate, index) => <del key={`${suggestion.id}-${index}`}>{duplicate}</del>)}</article>)}</div> : <p className={styles.resumeEmptyAnalysis}>{t('noDuplicateBullets')}</p>}
      <button type="button" disabled={!editable || active.kind === 'original' || !active.document || !selected.length} onClick={() => {
        if (!active.document) return;
        onConsolidate(applyResumeBulletConsolidation(active.document, selected));
        tools.clearExcluded();
      }}>{t('applyConsolidation', { count: selected.length })}</button>
    </details>
  </div>;
}
