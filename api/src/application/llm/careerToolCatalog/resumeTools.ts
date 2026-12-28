import { resumeTools as definitions } from '@builderforce/agent-tools/builtin/definitions';
/**
 * The pure `recruiter.*` / `hr.profile_audit` résumé rows — they run entirely on text the
 * caller supplies (no tenant, no network, no clock), so they are guest-safe.
 */
import {
  auditProfile, buildInterviewKit, compareResumeToJob, consolidateResumes, extractSkills,
  optimizeResume, roastResume, resumeSentiment, screenCandidate, scoreResume, summarizeResume,
  tailorResume, type InterviewType,
} from '../../career';
import { parseResume } from '@builderforce/creation-canvas-contract';
import type { BuiltinTool } from '../builtinToolContext';
import { str, num } from '../builtinToolSchema';
import { requireResume, requireText, strArray } from './helpers';

export const RESUME_TOOLS: BuiltinTool[] = [
  {
    ...definitions['recruiter.parse_resume'],
    run: async (_ctx, a) => parseResume(requireResume(a.resumeText)),
  },
  {
    ...definitions['recruiter.score_resume'],
    run: async (_ctx, a) => scoreResume(requireResume(a.resumeText)),
  },
  {
    ...definitions['hr.profile_audit'],
    run: async (_ctx, a) => {
      const profile = {
        headline: str(a.headline).trim() || null,
        bio: str(a.bio).trim() || null,
        skills: strArray(a.skills),
        discipline: str(a.discipline).trim() || null,
        location: str(a.location).trim() || null,
      };
      if (!profile.headline && !profile.bio) throw new Error('Pass at least a headline or a bio to audit.');
      return auditProfile(profile);
    },
  },
  {
    ...definitions['recruiter.optimize_resume'],
    run: async (_ctx, a) => optimizeResume(requireResume(a.resumeText), str(a.jobDescription)),
  },
  {
    ...definitions['recruiter.tailor_resume'],
    run: async (_ctx, a) => tailorResume(requireResume(a.resumeText), requireText(a.jobDescription, 'jobDescription', 60)),
  },
  {
    ...definitions['recruiter.match_job'],
    run: async (_ctx, a) => compareResumeToJob(requireResume(a.resumeText), requireText(a.jobDescription, 'jobDescription', 60)),
  },
  {
    ...definitions['recruiter.roast_resume'],
    run: async (_ctx, a) => roastResume(requireResume(a.resumeText)),
  },
  {
    ...definitions['recruiter.summarize_resume'],
    run: async (_ctx, a) => summarizeResume(requireResume(a.resumeText)),
  },
  {
    ...definitions['recruiter.resume_sentiment'],
    run: async (_ctx, a) => resumeSentiment(requireResume(a.resumeText)),
  },
  {
    ...definitions['recruiter.consolidate_resumes'],
    run: async (_ctx, a) => {
      const texts = strArray(a.resumeTexts).filter((t) => t.length >= 40);
      if (texts.length < 2) throw new Error('Pass at least two résumé texts to consolidate. With one, call recruiter.optimize_resume instead.');
      return consolidateResumes(texts);
    },
  },
  {
    ...definitions['recruiter.extract_skills'],
    run: async (_ctx, a) => extractSkills(requireText(a.text, 'text', 40), str(a.source) === 'job' ? 'job' : 'resume'),
  },
  {
    ...definitions['recruiter.interview_questions'],
    run: async (_ctx, a) => buildInterviewKit({
      jobDescription: requireText(a.jobDescription, 'jobDescription', 60),
      role: str(a.role),
      type: (['behavioral', 'technical', 'situational', 'leadership', 'screening'].includes(str(a.type)) ? str(a.type) : 'behavioral') as InterviewType,
      count: a.count == null ? undefined : num(a.count),
      resumeText: str(a.resumeText) || undefined,
    }),
  },
  {
    ...definitions['recruiter.screen_candidate'],
    run: async (_ctx, a) => screenCandidate(
      requireResume(a.resumeText),
      requireText(a.jobDescription, 'jobDescription', 40),
      str(a.requirements),
    ),
  },
  {
    ...definitions['recruiter.build_packet'],
    run: async (_ctx, a) => {
      const resumeText = requireResume(a.resumeText);
      const jobDescription = requireText(a.jobDescription, 'jobDescription', 60);
      return {
        summary: summarizeResume(resumeText),
        match: compareResumeToJob(resumeText, jobDescription),
        screening: screenCandidate(resumeText, jobDescription, str(a.requirements)),
        interview: buildInterviewKit({ jobDescription, role: str(a.role), resumeText }),
        instruction: 'Present the packet in this order: what they bring, how it matches, what the stated criteria say, and the questions that would resolve the remaining doubt. The screening verdict is a recommendation against stated criteria only — say so when reporting it.',
      };
    },
  },
];
