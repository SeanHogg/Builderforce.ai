import { useMemo, useState } from 'react';
import type { CanvasResumeRevision } from '@/lib/canvasResume';
import { analyzeResumeAgainstJob, type ResumeAiField, type ResumeAtsAnalysis } from '@/lib/canvasResumeAts';
import { suggestResumeBulletConsolidation, type ResumeBulletSuggestion } from '@/lib/canvasResumeConsolidate';

export interface ResumeTools {
  aiField: ResumeAiField;
  setAiField: (field: ResumeAiField) => void;
  aiDirection: string;
  setAiDirection: (direction: string) => void;
  jobDescription: string;
  setJobDescription: (description: string) => void;
  /** The active version against the job description; `null` until there is one. */
  ats: ResumeAtsAnalysis | null;
  bulletSuggestions: ResumeBulletSuggestion[];
  excludedSuggestions: readonly string[];
  toggleSuggestion: (id: string) => void;
  clearExcluded: () => void;
}

/**
 * What the Tools section holds. The editor calls this, not the section, so a pasted job
 * description is still there after a look at the document.
 */
export function useResumeTools(active: CanvasResumeRevision | null): ResumeTools {
  const [aiField, setAiField] = useState<ResumeAiField>('basics.summary');
  const [aiDirection, setAiDirection] = useState('');
  const [jobDescription, setJobDescription] = useState('');
  const [excludedSuggestions, setExcludedSuggestions] = useState<string[]>([]);
  const document = active?.document;
  const ats = useMemo(() => document && jobDescription.trim() ? analyzeResumeAgainstJob(document, jobDescription) : null, [document, jobDescription]);
  const bulletSuggestions = useMemo(() => document ? suggestResumeBulletConsolidation(document) : [], [document]);
  return {
    aiField, setAiField, aiDirection, setAiDirection, jobDescription, setJobDescription, ats, bulletSuggestions, excludedSuggestions,
    toggleSuggestion: (id) => setExcludedSuggestions((current) => current.includes(id) ? current.filter((entry) => entry !== id) : [...current, id]),
    clearExcluded: () => setExcludedSuggestions([]),
  };
}
