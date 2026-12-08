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
import { N, obj, S, SA, str, num } from '../builtinToolSchema';
import { requireResume, requireText, strArray } from './helpers';

export const RESUME_TOOLS: BuiltinTool[] = [
  {
    tool: 'recruiter.parse_resume',
    mutates: false,
    description: 'Parse résumé TEXT into structured data: sections, bullets (with whether each is quantified and how it opens), date ranges normalised to YYYY-MM, contact details, and every recognised skill. Call this first when you need to reason about a specific line of someone\'s résumé rather than the whole document. Accepts plain text, Markdown, or a PDF/Word text dump — it never rejects, it reports what it could read.',
    parameters: obj({ resumeText: S }, ['resumeText']),
    run: async (_ctx, a) => parseResume(requireResume(a.resumeText)),
  },
  {
    tool: 'recruiter.score_resume',
    mutates: false,
    description: 'Score a résumé 0–100 overall plus five categories (ATS readability, content depth, keyword coverage, formatting, impact language), with the COUNT behind each score, the strengths, the weaknesses and prioritised recommendations. Every number is a measurement over the document — not a model opinion — so it is stable across calls and the person can check it. Use this before offering any advice about a résumé.',
    parameters: obj({ resumeText: S }, ['resumeText']),
    run: async (_ctx, a) => scoreResume(requireResume(a.resumeText)),
  },
  {
    tool: 'hr.profile_audit',
    mutates: false,
    description: 'Grade a public "hire me" profile 0–100 from the fields you pass (headline, bio, skills, discipline, location), with every check weighted and explained and the thin fields named. For the signed-in person\'s own live listing use listing.audit instead — it reads the stored listing.',
    parameters: obj({ headline: S, bio: S, skills: SA, discipline: S, location: S }),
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
    tool: 'recruiter.optimize_resume',
    mutates: false,
    description: 'Score a résumé and return the prioritised, ANCHORED edit list — each edit quotes the exact existing text it applies to, why it fails, and what a replacement must preserve. Pass jobDescription to also get the keywords that posting names and the résumé lacks. It deliberately does not write the replacement prose: you do that, in conversation with the person, because only they know what they actually did.',
    parameters: obj({ resumeText: S, jobDescription: S }, ['resumeText']),
    run: async (_ctx, a) => optimizeResume(requireResume(a.resumeText), str(a.jobDescription)),
  },
  {
    tool: 'recruiter.tailor_resume',
    mutates: false,
    description: 'Build the tailoring plan for one résumé against one job posting: the match score, every bullet ranked by how much of the posting\'s vocabulary it already carries, and the ordered moves (which bullet to lead with, which to quantify, which keyword to work in, which gap to declare honestly). After applying the moves, author the result as a canvas `resume` object so it can be edited and exported. Never add a skill the person has not confirmed — a tailored résumé that overstates is a trap they have to defend in the interview.',
    parameters: obj({ resumeText: S, jobDescription: S }, ['resumeText', 'jobDescription']),
    run: async (_ctx, a) => tailorResume(requireResume(a.resumeText), requireText(a.jobDescription, 'jobDescription', 60)),
  },
  {
    tool: 'recruiter.match_job',
    mutates: false,
    description: 'Score how well a résumé matches a job posting 0–100, with matched skills, missing skills, the posting\'s repeated context terms the résumé lacks, the transferable surplus, and per-area coverage. Use this to answer "is it worth me applying?" — and report the missing skills honestly rather than talking someone into or out of an application.',
    parameters: obj({ resumeText: S, jobDescription: S }, ['resumeText', 'jobDescription']),
    run: async (_ctx, a) => compareResumeToJob(requireResume(a.resumeText), requireText(a.jobDescription, 'jobDescription', 60)),
  },
  {
    tool: 'recruiter.roast_resume',
    mutates: false,
    description: 'The blunt critique: every hit QUOTES the person\'s real text and says what that line costs them, plus the strongest thing the document does. Use only when someone asks for honest or harsh feedback. Deliver it bluntly but without contempt, and never invent a flaw that is not in the returned hits.',
    parameters: obj({ resumeText: S }, ['resumeText']),
    run: async (_ctx, a) => roastResume(requireResume(a.resumeText)),
  },
  {
    tool: 'recruiter.summarize_resume',
    mutates: false,
    description: 'Assemble the evidence a recruiter-ready summary paragraph should be written from: the existing summary if there is one, the top skills by frequency, the years the dates span, and the strongest quantified bullets. Call this BEFORE proposing a new headline or summary so the words you write are anchored in what the document actually says.',
    parameters: obj({ resumeText: S }, ['resumeText']),
    run: async (_ctx, a) => summarizeResume(requireResume(a.resumeText)),
  },
  {
    tool: 'recruiter.resume_sentiment',
    mutates: false,
    description: 'Score the TONE of a résumé 0–100 (positive / neutral / negative) with the signal counts and the specific lines that read as passive or hedged. Use when someone worries their résumé reads as flat, apologetic, or junior despite the substance being strong.',
    parameters: obj({ resumeText: S }, ['resumeText']),
    run: async (_ctx, a) => resumeSentiment(requireResume(a.resumeText)),
  },
  {
    tool: 'recruiter.consolidate_resumes',
    mutates: false,
    description: 'Merge two or more résumés into one master. Returns the near-duplicate bullets grouped so you can keep the strongest phrasing, and — the important half — every bullet that exists in only ONE source, which is exactly what a hand-merge silently loses. Nothing is discarded on your behalf.',
    parameters: obj({ resumeTexts: SA }, ['resumeTexts']),
    run: async (_ctx, a) => {
      const texts = strArray(a.resumeTexts).filter((t) => t.length >= 40);
      if (texts.length < 2) throw new Error('Pass at least two résumé texts to consolidate. With one, call recruiter.optimize_resume instead.');
      return consolidateResumes(texts);
    },
  },
  {
    tool: 'recruiter.extract_skills',
    mutates: false,
    description: 'Pull every distinct skill out of a résumé or a job description, grouped the way a skills section is written so the output is paste-ready. Also returns `unrecognisedTerms`: repeated words the lexicon does not know, which are usually the posting\'s domain vocabulary and are worth reading. Set source to "job" when extracting from a posting.',
    parameters: obj({ text: S, source: S }, ['text']),
    run: async (_ctx, a) => extractSkills(requireText(a.text, 'text', 40), str(a.source) === 'job' ? 'job' : 'resume'),
  },
  {
    tool: 'recruiter.interview_questions',
    mutates: false,
    description: 'Generate an interview question set derived from what the POSTING actually emphasises — not a canned list. Each question carries why it is being asked and the rubric a strong answer must satisfy. Pass resumeText as well and the hardest questions target the specific gap between that résumé and that posting, which is the part a candidate most needs rehearsed. type: behavioral | technical | situational | leadership | screening.',
    parameters: obj({ jobDescription: S, role: S, type: S, count: N, resumeText: S }, ['jobDescription']),
    run: async (_ctx, a) => buildInterviewKit({
      jobDescription: requireText(a.jobDescription, 'jobDescription', 60),
      role: str(a.role),
      type: (['behavioral', 'technical', 'situational', 'leadership', 'screening'].includes(str(a.type)) ? str(a.type) : 'behavioral') as InterviewType,
      count: a.count == null ? undefined : num(a.count),
      resumeText: str(a.resumeText) || undefined,
    }),
  },
  {
    tool: 'recruiter.screen_candidate',
    mutates: false,
    description: 'Screen a candidate\'s résumé against a posting\'s STATED acceptance criteria (one per line — the same field job postings already store). Returns a row per requirement with the evidence found or its absence, and a recommendation: advance | hold | reject | insufficient_criteria. With no criteria supplied it refuses to recommend rather than guessing. Judge only what the posting asked for: never infer seniority from graduation years, availability from location, or fit from anything unstated.',
    parameters: obj({ resumeText: S, jobDescription: S, requirements: S }, ['resumeText', 'jobDescription']),
    run: async (_ctx, a) => screenCandidate(
      requireResume(a.resumeText),
      requireText(a.jobDescription, 'jobDescription', 40),
      str(a.requirements),
    ),
  },
  {
    tool: 'recruiter.build_packet',
    mutates: false,
    description: 'Assemble the full candidate packet for one person against one posting in a single call: the summary evidence, the match, the screening verdict against stated criteria, and the interview kit aimed at the gap. Use this when preparing a hiring decision or a full application, instead of making four separate calls.',
    parameters: obj({ resumeText: S, jobDescription: S, requirements: S, role: S }, ['resumeText', 'jobDescription']),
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
