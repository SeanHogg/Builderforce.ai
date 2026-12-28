import { named } from './named.js';
import { B, N, obj, S, SA } from '../builtinToolSchema.js';

export const marketplaceTools = named({
  'listing.get_mine': {
    description: 'Read the signed-in person\'s own "list my services / hire me" listing, including their career intent (what they are seeking, target roles, seniority, salary expectation, work mode, notice period) and their marketplace stats. Call this before advising on their listing or drafting an application, so you are working from what is actually published rather than what they remember publishing.',
    parameters: obj({}),
    mutates: false,
  },
  'listing.update': {
    description: 'Update the signed-in person\'s listing. This is ONE listing serving two kinds of demand: set `seeking` to "services" (project/contract work), "employment" (full-time roles), "both", or "not_looking". The career fields — targetRoles, seniority, desiredSalaryMin/MaxCents, workMode ("remote"|"hybrid"|"onsite"), noticePeriodDays, openToRelocation — are what an employment search matches on; without them a strong profile never surfaces for a job. Send only the fields you are changing after the person has approved the exact wording of anything public.',
    parameters: obj({
      headline: S, bio: S, discipline: S, skills: SA, hourlyRateCents: N, currency: S,
      visibility: S, availability: S, published: B, location: S, timezone: S, slug: S, displayName: S,
      seeking: S, targetRoles: SA, seniority: S, desiredSalaryMinCents: N, desiredSalaryMaxCents: N,
      workMode: S, noticePeriodDays: N, openToRelocation: B,
    }),
    mutates: true,
  },
  'listing.set_available_for_hire': {
    description: 'Turn the "available for hire" opt-in on or off. This is the gate on the whole supply side: with it off the person cannot bid on a posting or apply to a role, and their listing is unpublished from browse (the profile itself is kept, not discarded). Turning it on also provisions their public profile. Confirm with the person before switching it off — it removes them from every search.',
    parameters: obj({ available: B }, ['available']),
    mutates: true,
  },
  'listing.audit': {
    description: 'Grade the signed-in person\'s live public listing 0–100 against the fields that actually drive discovery, with each check weighted and explained. Use it to answer "why is nobody contacting me?". For the per-channel view of what is blocking services versus employment discovery specifically, use listing.readiness.',
    parameters: obj({}),
    mutates: false,
  },
  'hr.career360_state': {
    description: 'Career 360 state: the signed-in person\'s listing, the destinations they have declared as targets, and the full catalogue of destinations the planner can reason about. Call this to orient before suggesting targets, so the plan starts from what they have already said they want rather than from scratch.',
    parameters: obj({}),
    mutates: false,
  },
  'jobs.search': {
    description: 'Search OPEN postings on the marketplace — both project/contract gigs and full-time roles (postingType "fte"). Filter by free text, discipline or skill. This is the demand side of "hire me": use it to find work for the person you are helping, then jobs.get for the detail and recruiter.match_job to decide whether applying is worth their afternoon.',
    parameters: obj({ q: S, discipline: S, skill: S }),
    mutates: false,
  },
  'jobs.get': {
    description: 'Read one job posting in full — description, requirements, skills, rate range, posting type — plus whether the signed-in person has already applied to it (`myProposal`). Check that field before drafting an application: applying twice to the same posting is the most common self-inflicted wound in a job search.',
    parameters: obj({ jobId: S }, ['jobId']),
    mutates: false,
  },
  'proposals.submit': {
    description: 'Apply. Submits the signed-in person\'s proposal to a posting — a bid on a gig, or a job application on a full-time ("fte") posting: both are the same object on this platform, which is why the pipeline (submitted → shortlisted → accepted → declined) is the same too. Requires "available for hire" to be on. NEVER submit without showing the person the exact cover note first and getting explicit approval: this is outward-facing and it goes out under their name.',
    parameters: obj({ jobId: S, coverNote: S, rateCents: N }, ['jobId', 'coverNote']),
    mutates: true,
  },
  'proposals.mine': {
    description: 'List every proposal and application the signed-in person has submitted, with its current stage. THIS IS THE APPLICATION PIPELINE — the job search as one list instead of forty browser tabs. Use it to answer "where am I up to?", to spot what has gone quiet, and to decide what to follow up before sending anything new.',
    parameters: obj({}),
    mutates: false,
  },
  'proposals.withdraw': {
    description: 'Withdraw one of the signed-in person\'s own submitted proposals or applications. Confirm before calling: withdrawing is visible to the employer and cannot be undone by re-applying to the same posting.',
    parameters: obj({ proposalId: S }, ['proposalId']),
    mutates: true,
  },
  'recruiter.source_candidates': {
    description: 'Search the talent directory for people who have opted in to being hired, filtered by free text, discipline, skill or rate range. Each result carries their listing and reputation. Pair with recruiter.screen_candidate to evaluate a shortlist against a posting\'s stated criteria — and screen only on what the posting stated.',
    parameters: obj({ q: S, discipline: S, skill: S, minRate: N, maxRate: N, page: N, pageSize: N }),
    mutates: false,
  },
});
