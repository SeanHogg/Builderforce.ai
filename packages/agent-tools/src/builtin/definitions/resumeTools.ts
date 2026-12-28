import { named } from './named.js';
import { N, obj, S, SA } from '../builtinToolSchema.js';

export const resumeTools = named({
  'recruiter.parse_resume': {
    description: 'Parse résumé TEXT into structured data: sections, bullets (with whether each is quantified and how it opens), date ranges normalised to YYYY-MM, contact details, and every recognised skill. Call this first when you need to reason about a specific line of someone\'s résumé rather than the whole document. Accepts plain text, Markdown, or a PDF/Word text dump — it never rejects, it reports what it could read.',
    parameters: obj({ resumeText: S }, ['resumeText']),
    mutates: false,
  },
  'recruiter.score_resume': {
    description: 'Score a résumé 0–100 overall plus five categories (ATS readability, content depth, keyword coverage, formatting, impact language), with the COUNT behind each score, the strengths, the weaknesses and prioritised recommendations. Every number is a measurement over the document — not a model opinion — so it is stable across calls and the person can check it. Use this before offering any advice about a résumé.',
    parameters: obj({ resumeText: S }, ['resumeText']),
    mutates: false,
  },
  'hr.profile_audit': {
    description: 'Grade a public "hire me" profile 0–100 from the fields you pass (headline, bio, skills, discipline, location), with every check weighted and explained and the thin fields named. For the signed-in person\'s own live listing use listing.audit instead — it reads the stored listing.',
    parameters: obj({ headline: S, bio: S, skills: SA, discipline: S, location: S }),
    mutates: false,
  },
  'recruiter.optimize_resume': {
    description: 'Score a résumé and return the prioritised, ANCHORED edit list — each edit quotes the exact existing text it applies to, why it fails, and what a replacement must preserve. Pass jobDescription to also get the keywords that posting names and the résumé lacks. It deliberately does not write the replacement prose: you do that, in conversation with the person, because only they know what they actually did.',
    parameters: obj({ resumeText: S, jobDescription: S }, ['resumeText']),
    mutates: false,
  },
  'recruiter.tailor_resume': {
    description: 'Build the tailoring plan for one résumé against one job posting: the match score, every bullet ranked by how much of the posting\'s vocabulary it already carries, and the ordered moves (which bullet to lead with, which to quantify, which keyword to work in, which gap to declare honestly). After applying the moves, author the result as a canvas `resume` object so it can be edited and exported. Never add a skill the person has not confirmed — a tailored résumé that overstates is a trap they have to defend in the interview.',
    parameters: obj({ resumeText: S, jobDescription: S }, ['resumeText', 'jobDescription']),
    mutates: false,
  },
  'recruiter.match_job': {
    description: 'Score how well a résumé matches a job posting 0–100, with matched skills, missing skills, the posting\'s repeated context terms the résumé lacks, the transferable surplus, and per-area coverage. Use this to answer "is it worth me applying?" — and report the missing skills honestly rather than talking someone into or out of an application.',
    parameters: obj({ resumeText: S, jobDescription: S }, ['resumeText', 'jobDescription']),
    mutates: false,
  },
  'recruiter.roast_resume': {
    description: 'The blunt critique: every hit QUOTES the person\'s real text and says what that line costs them, plus the strongest thing the document does. Use only when someone asks for honest or harsh feedback. Deliver it bluntly but without contempt, and never invent a flaw that is not in the returned hits.',
    parameters: obj({ resumeText: S }, ['resumeText']),
    mutates: false,
  },
  'recruiter.summarize_resume': {
    description: 'Assemble the evidence a recruiter-ready summary paragraph should be written from: the existing summary if there is one, the top skills by frequency, the years the dates span, and the strongest quantified bullets. Call this BEFORE proposing a new headline or summary so the words you write are anchored in what the document actually says.',
    parameters: obj({ resumeText: S }, ['resumeText']),
    mutates: false,
  },
  'recruiter.resume_sentiment': {
    description: 'Score the TONE of a résumé 0–100 (positive / neutral / negative) with the signal counts and the specific lines that read as passive or hedged. Use when someone worries their résumé reads as flat, apologetic, or junior despite the substance being strong.',
    parameters: obj({ resumeText: S }, ['resumeText']),
    mutates: false,
  },
  'recruiter.consolidate_resumes': {
    description: 'Merge two or more résumés into one master. Returns the near-duplicate bullets grouped so you can keep the strongest phrasing, and — the important half — every bullet that exists in only ONE source, which is exactly what a hand-merge silently loses. Nothing is discarded on your behalf.',
    parameters: obj({ resumeTexts: SA }, ['resumeTexts']),
    mutates: false,
  },
  'recruiter.extract_skills': {
    description: 'Pull every distinct skill out of a résumé or a job description, grouped the way a skills section is written so the output is paste-ready. Also returns `unrecognisedTerms`: repeated words the lexicon does not know, which are usually the posting\'s domain vocabulary and are worth reading. Set source to "job" when extracting from a posting.',
    parameters: obj({ text: S, source: S }, ['text']),
    mutates: false,
  },
  'recruiter.interview_questions': {
    description: 'Generate an interview question set derived from what the POSTING actually emphasises — not a canned list. Each question carries why it is being asked and the rubric a strong answer must satisfy. Pass resumeText as well and the hardest questions target the specific gap between that résumé and that posting, which is the part a candidate most needs rehearsed. type: behavioral | technical | situational | leadership | screening.',
    parameters: obj({ jobDescription: S, role: S, type: S, count: N, resumeText: S }, ['jobDescription']),
    mutates: false,
  },
  'recruiter.screen_candidate': {
    description: 'Screen a candidate\'s résumé against a posting\'s STATED acceptance criteria (one per line — the same field job postings already store). Returns a row per requirement with the evidence found or its absence, and a recommendation: advance | hold | reject | insufficient_criteria. With no criteria supplied it refuses to recommend rather than guessing. Judge only what the posting asked for: never infer seniority from graduation years, availability from location, or fit from anything unstated.',
    parameters: obj({ resumeText: S, jobDescription: S, requirements: S }, ['resumeText', 'jobDescription']),
    mutates: false,
  },
  'recruiter.build_packet': {
    description: 'Assemble the full candidate packet for one person against one posting in a single call: the summary evidence, the match, the screening verdict against stated criteria, and the interview kit aimed at the gap. Use this when preparing a hiring decision or a full application, instead of making four separate calls.',
    parameters: obj({ resumeText: S, jobDescription: S, requirements: S, role: S }, ['resumeText', 'jobDescription']),
    mutates: false,
  },
});
