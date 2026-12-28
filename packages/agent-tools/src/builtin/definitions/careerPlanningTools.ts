import { named } from './named.js';
import { B, N, obj, S, SA } from '../builtinToolSchema.js';

export const careerPlanningTools = named({
  'hr.coach': {
    description: 'Turn a person\'s own résumé into interview rehearsal material: a STAR scaffold per strong bullet with the elements the bullet CANNOT supply listed as missing (rather than invented), plus the drills. Pass jobDescription to add the gap-answer drill. Coach one story at a time and never write the story for them — a story in your words collapses on the first follow-up, in the room, where you are not.',
    parameters: obj({ resumeText: S, jobDescription: S, focus: S }, ['resumeText']),
    mutates: false,
  },
  'hr.value_proposition': {
    description: 'Position one person against one named company and role: what aligns with the stated need, the surplus that differentiates them, the gaps to raise before the interviewer does, and the four-part structure to write. Write it in the person\'s voice, under 120 words, using only the returned evidence — then ask them which sentence is not true.',
    parameters: obj({ resumeText: S, company: S, role: S, jobDescription: S }, ['resumeText', 'company', 'role']),
    mutates: false,
  },
  'hr.salary_analyze': {
    description: 'Model an annual base-salary band for a discipline, seniority, region and work mode, and place a current or offered figure inside it. IMPORTANT: this is an inspectable MODEL (anchor × seniority × region × mode), not a salary survey — no market-data source is connected. It returns its own assumptions and basis; relay that honestly and never present the midpoint as "the market rate". For total compensation across offers, use hr.comp_analyze.',
    parameters: obj({ discipline: S, seniority: S, location: S, workMode: S, currency: S, currentBase: N }, ['discipline']),
    mutates: false,
  },
  'hr.comp_analyze': {
    description: 'Compare offers on TOTAL effective compensation — base, bonus, equity amortised over its vest, employer retirement contribution and benefits, MINUS the annual cost of taking the job (commute, relocation, parking), with a per-working-day rate. This is arithmetic on the person\'s own numbers, so unlike the salary band it is not a model. Always read back `notCounted`: tax, equity risk and currency conversion routinely reverse the ranking.',
    parameters: obj({
      offers: {
        type: 'array',
        items: obj({
          label: S, currency: S, base: N, bonusAnnual: N, equityTotal: N, equityVestYears: N,
          retirementAnnual: N, benefitsAnnual: N, costsAnnual: N, paidDaysOff: N, notes: S,
        }, ['label', 'base']),
      },
    }, ['offers']),
    mutates: false,
  },
  'hr.career360_suggest_targets': {
    description: 'Career 360, step one: rank the declared destination roles by what this person\'s résumé can already EVIDENCE, returning readiness, the skills they have, the ones they lack, and how far the move is (ready now / one gap away / a season away / a genuine change). Say plainly that the ranking reads the résumé, so a skill they have but never wrote down is invisible here — and the fix for that is to write it down.',
    parameters: obj({ resumeText: S, limit: N }, ['resumeText']),
    mutates: false,
  },
  'hr.career360_select_target': {
    description: 'Career 360, step two: the gap-closing plan for ONE chosen destination. Each step names the artifact that closes it — a résumé revision, a practice set, a portfolio build, a listing update, applications — so the plan can be BUILT rather than described. Pass a targetId from hr.career360_suggest_targets (or hr.career360_state to see the catalogue).',
    parameters: obj({ resumeText: S, targetId: S }, ['resumeText', 'targetId']),
    mutates: false,
  },
  'hr.employer_research': {
    description: 'The brief for researching an employer: the six questions that change a decision, why each matters, and where to look. It returns QUESTIONS rather than answers on purpose — this tool has no data source, and a confident paragraph about a company assembled from memory is one the person repeats in an interview to someone who works there. Answer them by calling the web search and page-read tools, and cite what you actually read.',
    parameters: obj({ company: S, role: S }, ['company']),
    mutates: false,
  },
  'hr.runway': {
    description: 'Personal runway: how many WEEKS the money lasts given savings, monthly expenses, any income still arriving, and one-off inflows/outflows on known months. Returns the month-by-month projection, the net burn and a pressure band. This is the number that governs every other career decision — under about 13 weeks, taking contract work while interviewing usually beats holding out. Lead with the weeks, not the currency.',
    parameters: obj({
      savings: N, monthlyExpenses: N, monthlyIncome: N, currency: S,
      expectedInflows: { type: 'array', items: obj({ label: S, amount: N, inMonths: N }, ['label', 'amount', 'inMonths']) },
      expectedOutflows: { type: 'array', items: obj({ label: S, amount: N, inMonths: N }, ['label', 'amount', 'inMonths']) },
    }, ['savings', 'monthlyExpenses']),
    mutates: false,
  },
  'hr.compare_work_options': {
    description: 'Answer "do I take the contract now, or hold out for the salaried role?" by converting both into WEEKS OF RUNWAY. Each option carries what it pays monthly, when the first payment actually lands, how long it lasts, and how much of the job search it consumes. The comparison people get wrong is not the rate — it is the start date: a bigger number arriving after the balance hits zero is worth nothing.',
    parameters: obj({
      savings: N, monthlyExpenses: N, monthlyIncome: N, currency: S,
      options: {
        type: 'array',
        items: obj({ label: S, kind: S, monthlyAmount: N, startsInMonths: N, durationMonths: N, searchTimeCost: N, notes: S }, ['label', 'kind', 'monthlyAmount', 'startsInMonths']),
      },
    }, ['savings', 'monthlyExpenses', 'options']),
    mutates: false,
  },
  'listing.draft_from_resume': {
    description: 'Draft a "list my services / hire me" listing from a résumé the person already has: the discipline, skills, seniority and target roles are DERIVED from the document, and the two prose fields (headline, bio) come back as briefs for you to write and them to approve. Use this so nobody out of work has to retype facts the platform already holds. Show the proposed fields and drafted words together and get approval before calling listing.update.',
    parameters: obj({ resumeText: S, seeking: S }, ['resumeText']),
    mutates: false,
  },
  'listing.profile_blocks': {
    mutates: false,
  },
  'listing.readiness': {
    description: 'Grade a listing SEPARATELY per demand channel — services and employment — because the two sides filter on different fields and a listing can be excellent for contract work and invisible to employers. Returns what is BLOCKING discovery on each channel and what would merely improve it. Fix everything blocking before anything improving: polishing a bio under a blocking item is wasted work.',
    parameters: obj({
      seeking: S, headline: S, bio: S, discipline: S, skills: SA, published: B, hourlyRateCents: N,
      location: S, timezone: S, avatarUrl: S, resumeTitle: S, targetRoles: SA, seniority: S,
      desiredSalaryMinCents: N, workMode: S, noticePeriodDays: N,
    }, ['seeking']),
    mutates: false,
  },
});
