/**
 * THE hiring-object specification — one declaration per kind, read by everything.
 *
 * The second family to use the spec machinery `founderObjects.ts` proved out, and the
 * reason the types moved into `@builderforce/creation-canvas-contract`. Everything a
 * hiring kind needs — the node body, the model-facing field documentation, the
 * registry's `createData`/`MUTABLE_FIELDS`/`CONTEXT_FIELDS` rows, and the empty-shell
 * rule — is DERIVED from the entries below. Adding a hiring kind is adding one entry.
 *
 * ── WHERE A FIELD'S NAME AND FLAGS LIVE ─────────────────────────────────────────
 * In the contract (`canvasSpecVocabulary/hiring.ts`), so the API's canvas tools drop the
 * same fields and run the same empty-shell check as the browser. Every field below is
 * `{ ...specFlags('hiring', kind, name), render, label, hint }`: this file holds only what
 * needs a browser (how it draws, what it is called, what the model is told).
 *
 * ── THE BACKEND THIS IS THE FRONT OF ─────────────────────────────────────────────
 * Every kind here has real tables behind it in `schema/hiring.ts`, registered by
 * `domains/hiring/entities.ts`. The canvas was the only missing layer, which is why the
 * fields below use the domain's own vocabulary — `candidateRef`, `pipelineRef`, `stage`,
 * `source` — rather than inventing a parallel one. Where a field names a row in another
 * domain it is an ID (`postingRef`, `interviewerRef`), never an imported table: the
 * cross-domain rule of PRD 20 §3 applies to canvas objects exactly as it does to
 * services.
 *
 * ── THE RESTRICTED FIELDS, AND WHY THEY ARE MARKED RATHER THAN OMITTED ───────────
 * `candidate.selfIdentification` holds self-identified EEO/diversity data. It is collected
 * because statutory reporting requires it and it is unlawful to use in an evaluation —
 * two rules that a single unmarked JSON field cannot satisfy at once. Marking it
 * `restricted` is what keeps it out of the AI context that ranks the shortlist, out of
 * `canvasExports`, and out of the guest/share surface, enforced by one predicate rather
 * than by every consumer remembering. The field EXISTS so the data has a lawful home;
 * it is restricted so having a home is not the same as being usable.
 *
 * ── WHERE THIS VOCABULARY ENDS ──────────────────────────────────────────────────
 * At `offer.hire`, and deliberately not at `placement`. A `placement` is the FEE — the
 * revenue event an agency recognises — and for an agency that genuinely is the end. For
 * everyone hiring their own staff the funnel ends in a person on the payroll, which is an
 * `employee` and an `employeeLifecycle` in the PEOPLE vocabulary. The transition between
 * the two is declared in `handover.ts` and performed by `offer.hire`; it is owned by
 * neither vocabulary, because a seam owned by one side of it is an import across a
 * bounded context.
 *
 * `consentBasis` / `consentAt` / `retainUntil` are bookkeeping rather than restricted:
 * a recruiter must be able to SEE that a record is held lawfully and when it expires,
 * and an agent must be able to reason about "this pool is about to age out". They are
 * excluded from the empty-shell check because a candidate card whose only populated
 * field is its own consent basis is still a card with no candidate on it.
 */

import { specFlags, type HiringObjectKind } from '@builderforce/creation-canvas-contract';
import {
  registerSpecObjectSet, SOURCES_FIELD, SUMMARY_FIELD,
  type SpecField, type SpecObjectSpec,
} from './specObjects';
// `placement.client` is the fourth of the four counterparty call sites the shared
// resolver joins to `account` — see `COUNTERPARTY_HINT` and `counterpartyAccountField`
// on the founder vocabulary, which owns the `account` kind itself.
import { COUNTERPARTY_HINT, counterpartyAccountField } from './founderObjects';

/** i18n namespace for every hiring label, status, field and column. */
export const HIRING_NAMESPACE = 'creationCanvas.hiring';

/**
 * Compensation is stored as a STRING with its currency inline, for the same reason the
 * founder objects store money that way: a real offer is routinely a range, a band, or
 * "DOE", and forcing those into an integer either loses the qualifier or invents a
 * precision the source never had. An invented salary figure in an offer is a worse
 * error than an absent one.
 */
const MONEY_HINT = 'A human-readable amount including its currency and any qualifier the source actually carried, e.g. "£85,000–95,000" or "$180k base, DOE". Never invent a precise figure.';

/**
 * The consent block, declared once and shared by every kind that holds candidate data.
 *
 * Three fields rather than a boolean because "do we have consent" is not the question a
 * regulator asks. They ask on what lawful basis, from when, and until when — and the
 * answer has to survive the person who collected it leaving.
 */
const CONSENT_FIELDS: readonly SpecField[] = [
  { ...specFlags('hiring', 'candidate', 'consentBasis'), render: 'stat', label: 'consentBasis', hint: 'The lawful basis this record is held under: consent | legitimate-interest | contract | legal-obligation. Never guess one — if it is unknown, leave it empty so the gap is visible.' },
  { ...specFlags('hiring', 'candidate', 'consentAt'), render: 'stat', label: 'consentAt', hint: 'ISO instant the basis was established (consent given, or the legitimate-interest assessment dated).' },
  { ...specFlags('hiring', 'candidate', 'retainUntil'), render: 'stat', label: 'retainUntil', hint: 'ISO date this record must be erased by. A rejected candidate has a MAXIMUM retention — the opposite clock to an employment record — so this is a deadline, not an expiry to ignore.' },
];

export const HIRING_OBJECT_SPECS: readonly SpecObjectSpec[] = [
  // ── Who we are hiring ─────────────────────────────────────────────────────────
  {
    kind: 'candidate',
    icon: '◐',
    group: 'Hiring',
    defaultStatus: 'sourced',
    actions: ['screen', 'advance', 'reject', 'erase'],
    fields: [
      { ...specFlags('hiring', 'candidate', 'headline'), render: 'stat', label: 'headline', hint: 'Current title and employer, as the person states it — "Senior React Engineer, Zalando". Not your summary of them.' },
      { ...specFlags('hiring', 'candidate', 'location'), render: 'stat', label: 'location', hint: 'Where they are, and their work authorisation if it is known and relevant to the role.' },
      { ...specFlags('hiring', 'candidate', 'source'), render: 'stat', label: 'source', hint: 'Where this person came from: inbound | referral | sourced | agency | rehire | silver-medallist. Matches `job_applications.source` so source-of-hire is computable.' },
      { ...specFlags('hiring', 'candidate', 'stage'), render: 'stat', label: 'stage', hint: 'Their current pipeline stage, in the pipeline\'s own words. Free-form on purpose: every tenant renames these.' },
      { ...specFlags('hiring', 'candidate', 'yearsExperience'), render: 'stat', label: 'yearsExperience', hint: 'Total relevant years, as a number. Relevant to THIS role, not total working life.' },
      { ...specFlags('hiring', 'candidate', 'fitScore'), render: 'meter', label: 'fitScore', hint: '0-100 fit against the bound posting. Only set this from a scored shortlist — a fit score with no ranking behind it is a number that looks like evidence.' },
      { ...specFlags('hiring', 'candidate', 'skills'), render: 'chips', label: 'skills', hint: 'Skills the résumé actually evidences. Never add a skill because the job description wanted it.' },
      { ...specFlags('hiring', 'candidate', 'links'), render: 'list', label: 'links', hint: 'Public profiles and work: [{title, url}] — LinkedIn, GitHub, portfolio, published writing.' },
      { ...specFlags('hiring', 'candidate', 'postingRef'), render: 'stat', label: 'postingRef', hint: 'The job posting this candidate is being considered for, by id.' },
      {
        // THE ATTACHMENT THE SCORER NEVER HAD. `resume` is a creative kind — a document
        // somebody wrote — and `canvas_screen_resumes` ranked a pile of them against a
        // posting while the funnel's own person object sat beside it, unlinked: a résumé
        // scored, a candidate unscored, and no way to say the two were the same human.
        //
        // A REF and not an embedded document, for the reason the whole vocabulary holds:
        // one fact in one place. The résumé is the evidence and lives in its own object
        // with its own version history; this names it.
        ...specFlags('hiring', 'candidate', 'resumeRef'),
        render: 'stat',
        label: 'resumeRef',
        hint: 'The `resume` object on this board that evidences this person, by id or by its exact title. Screening writes this when it creates a candidate from a résumé, and reads it to score the person rather than the document. A candidate with no résumé here is scored on the structured fields alone.',
      },
      { ...specFlags('hiring', 'candidate', 'lastTouchAt'), render: 'stat', label: 'lastTouchAt', hint: 'ISO instant of the last interaction, from `candidate_interactions`. The field that makes "who have I gone quiet on" answerable.' },
      ...CONSENT_FIELDS,
      {
        // NOT `demographics`. The academic vocabulary declares a field of that name for
        // the AGGREGATE composition of a research sample — "never individual records",
        // its own hint says — and it is legitimately readable. Restriction is keyed on
        // the field NAME across the whole canvas (see `specRestrictedFields`), so
        // sharing the word would have forced one of two wrong outcomes: restrict a
        // benign aggregate everywhere, or leave a protected characteristic readable
        // here. The same lesson the `interview` rename records, caught by its test.
        ...specFlags('hiring', 'candidate', 'selfIdentification'),
        render: 'rows',
        label: 'selfIdentification',
        columns: ['category', 'response'],
        hint: 'Self-identified EEO/diversity responses, captured directly from the candidate for statutory reporting.',
      },
      { ...specFlags('hiring', 'candidate', 'notes'), render: 'text', label: 'notes', hint: 'What you learned that the structured fields cannot hold. Job-related only — this is a record the candidate can request a copy of.' },
      SUMMARY_FIELD,
    ],
  },
  // ── Where they came from ──────────────────────────────────────────────────────
  {
    kind: 'talentPool',
    icon: '◫',
    group: 'Hiring',
    defaultStatus: 'defining',
    actions: ['search', 'refresh', 'shortlist'],
    fields: [
      { ...specFlags('hiring', 'talentPool', 'criteria'), render: 'text', label: 'criteria', hint: 'The search itself, written so someone else could run it: titles, seniority, skills, geography, exclusions. This is what makes the pool reproducible rather than a snapshot of one afternoon.' },
      { ...specFlags('hiring', 'talentPool', 'channels'), render: 'chips', label: 'channels', hint: 'Where this pool was sourced from: linkedin, github, referrals, past-applicants, community, agency.' },
      { ...specFlags('hiring', 'talentPool', 'poolSize'), render: 'stat', label: 'poolSize', hint: 'How many people the criteria matched. The number that says whether the search is too narrow before anyone is contacted.' },
      { ...specFlags('hiring', 'talentPool', 'members'), render: 'rows', label: 'members', columns: ['name', 'headline', 'location', 'source', 'status'], hint: 'The people found: {name, headline, location, source, status}. Only people actually returned by the search — never illustrative rows.' },
      { ...specFlags('hiring', 'talentPool', 'exclusions'), render: 'chips', label: 'exclusions', hint: 'Who was deliberately left out and why: current employees, off-limits accounts, opted-out, already-rejected-for-this-req.' },
      { ...specFlags('hiring', 'talentPool', 'refreshedAt'), render: 'stat', label: 'refreshedAt', hint: 'ISO instant the search last ran.' },
      SOURCES_FIELD,
      SUMMARY_FIELD,
    ],
  },
  // ── What we are hiring for, and where it was advertised ───────────────────────
  {
    kind: 'jobPosting',
    icon: '▤',
    group: 'Hiring',
    defaultStatus: 'draft',
    actions: ['draft', 'distribute', 'refresh'],
    fields: [
      {
        // ── FO-B3's foundation: the identity, not the title ──────────────────────
        // The `account` card's `partyRef` for a requisition. `applicantCount` below is
        // documented as read from the hiring domain, and the only OTHER way to reach
        // the applications of a card headed "Senior React Engineer" is to match that
        // string against `job_postings.title` — the string-matching defect FO-A1/FO-A2
        // exist to remove, one domain over. Two requisitions titled alike would report
        // each other's applicants, and the number would look like a fact.
        //
        // Bookkeeping rather than `derived`, matching `account.partyRef`: the model may
        // not INVENT one, and `canvas_sync_job_posting` has to be able to write the id
        // it just minted back onto the card in the same turn.
        ...specFlags('hiring', 'jobPosting', 'postingId'),
        render: 'stat',
        label: 'postingId',
        hint: 'The `job_postings` row this card IS, by id. Written by canvas_sync_job_posting and never by hand — an invented id resolves to nothing and a card without one has no applications to count. It is also the pipeline this posting\'s candidates move through, so `shortlist.postingRef` and the ATS board use the same value.',
      },
      { ...specFlags('hiring', 'jobPosting', 'level'), render: 'stat', label: 'level', hint: 'Seniority as this company words it — "Senior (L5)", "Staff", "Graduate".' },
      { ...specFlags('hiring', 'jobPosting', 'location'), render: 'stat', label: 'location', hint: 'Location and working pattern: "Berlin — hybrid, 2 days" or "Remote (EU timezones)". Both, because the second is what candidates filter on.' },
      { ...specFlags('hiring', 'jobPosting', 'employmentType'), render: 'stat', label: 'employmentType', hint: 'permanent | fixed-term | contract | part-time | internship.' },
      { ...specFlags('hiring', 'jobPosting', 'headcount'), render: 'stat', label: 'headcount', hint: 'How many people this requisition is approved for. One posting can be several hires.' },
      { ...specFlags('hiring', 'jobPosting', 'compBand'), render: 'stat', label: 'compBand', hint: MONEY_HINT },
      { ...specFlags('hiring', 'jobPosting', 'hiringManager'), render: 'stat', label: 'hiringManager', hint: 'Who decides. Named, because a requisition with no decision-maker is the single most common cause of a stalled search.' },
      { ...specFlags('hiring', 'jobPosting', 'targetStartDate'), render: 'stat', label: 'targetStartDate', hint: 'ISO date the person is needed by. What makes a time-to-hire target real rather than aspirational.' },
      { ...specFlags('hiring', 'jobPosting', 'mustHaves'), render: 'chips', label: 'mustHaves', hint: 'Requirements a candidate is rejected for lacking. Keep this list short and be able to defend every entry — each one narrows the pool and, if it is not truly required, narrows it discriminatorily.' },
      { ...specFlags('hiring', 'jobPosting', 'niceToHaves'), render: 'chips', label: 'niceToHaves', hint: 'Genuinely optional. If you would still hire someone without it, it belongs here and not above.' },
      { ...specFlags('hiring', 'jobPosting', 'responsibilities'), render: 'list', label: 'responsibilities', hint: 'What the person will actually do: [{title, detail}]. Written from the work, not from the last job description for a similar title.' },
      {
        ...specFlags('hiring', 'jobPosting', 'distribution'),
        render: 'rows',
        label: 'distribution',
        columns: ['board', 'status', 'postedAt', 'url', 'applicants'],
        hint: 'Where this posting was published: {board, status, postedAt, url, applicants}. A projection of what each board itself confirmed, written by canvas_distribute_job_posting and canvas_sync_job_posting from the hiring domain — `posted` only when the board answered with its id for the posting, `failed` otherwise. `applicants` is the count of applications attributed to that board. Never author a row: a publication the board did not confirm cannot be found, updated or closed.',
      },
      { ...specFlags('hiring', 'jobPosting', 'postingUrl'), render: 'stat', label: 'postingUrl', hint: 'The canonical public URL of the posting on the careers site.' },
      { ...specFlags('hiring', 'jobPosting', 'applicantCount'), render: 'stat', label: 'applicantCount', hint: 'Applications received — a COUNT of `job_applications` joined on this card\'s `postingId`, written by canvas_sync_job_posting. Never type it: a hand-entered applicant number is the one figure on a requisition that gets quoted to a hiring manager, and a card with no `postingId` has nothing to count.' },
      SUMMARY_FIELD,
    ],
  },
  // ── Who made the cut ──────────────────────────────────────────────────────────
  {
    kind: 'shortlist',
    icon: '⇅',
    group: 'Hiring',
    defaultStatus: 'notRanked',
    actions: ['rank', 'advance', 'reject'],
    fields: [
      { ...specFlags('hiring', 'shortlist', 'postingRef'), render: 'stat', label: 'postingRef', hint: 'The job posting every candidate here was ranked against, by id — the `postingId` off that `jobPosting` card, which is also its ATS pipeline. A ranking with no posting behind it is an opinion.' },
      { ...specFlags('hiring', 'shortlist', 'method'), render: 'text', label: 'method', hint: 'How the ranking was produced, in one paragraph a rejected candidate could be shown. Name the signals used and the ones deliberately ignored.' },
      {
        ...specFlags('hiring', 'shortlist', 'ranked'),
        render: 'rows',
        label: 'ranked',
        columns: ['rank', 'candidate', 'candidateRef', 'score', 'evidence', 'gaps'],
        hint: 'The ranking: {rank, candidate, candidateRef, score, evidence, gaps}. `candidateRef` is the `candidate` object this row is about, by id — written by the screen, and the join that lets a row be advanced, interviewed or offered to, rather than being a name in a table. `evidence` cites what in the résumé earned the score and `gaps` names what is missing — both required, because a score with no evidence cannot be defended and a gap left unstated becomes an unexplained rejection.',
      },
      {
        ...specFlags('hiring', 'shortlist', 'knockouts'),
        render: 'rows',
        label: 'knockouts',
        columns: ['candidate', 'question', 'answer'],
        hint: 'Screening-question answers that removed someone: {candidate, question, answer}. Only genuine requirements belong here.',
      },
      { ...specFlags('hiring', 'shortlist', 'reviewedCount'), render: 'stat', label: 'reviewedCount', hint: 'How many applications were assessed to produce this list. The denominator that makes the shortlist meaningful.' },
      SUMMARY_FIELD,
    ],
  },
  // ── What they will be put through ─────────────────────────────────────────────
  {
    kind: 'interviewLoop',
    icon: '◷',
    group: 'Hiring',
    defaultStatus: 'notScheduled',
    actions: ['schedule', 'invite', 'reschedule'],
    fields: [
      {
        ...specFlags('hiring', 'interviewLoop', 'stages'),
        render: 'rows',
        label: 'stages',
        columns: ['stage', 'interviewer', 'durationMinutes', 'focus'],
        hint: 'The loop: {stage, interviewer, durationMinutes, focus}. `focus` names the ONE competency that stage exists to assess — two interviewers assessing the same thing is the most common waste in a loop.',
      },
      { ...specFlags('hiring', 'interviewLoop', 'candidateRef'), render: 'stat', label: 'candidateRef', hint: "Who is being interviewed, by id or by the candidate card's exact title. Without it a loop, its scorecards and the offer that follows are three cards about a person none of them names." },
      { ...specFlags('hiring', 'interviewLoop', 'panel'), render: 'chips', label: 'panel', hint: 'Everyone who will meet the candidate. Check this list for who is missing as much as for who is on it.' },
      { ...specFlags('hiring', 'interviewLoop', 'candidateTimezone'), render: 'stat', label: 'candidateTimezone', hint: 'IANA timezone of the candidate, e.g. "Europe/Berlin". Required before a slot is proposed: an offer of 9am in your timezone is 3am in theirs.' },
      { ...specFlags('hiring', 'interviewLoop', 'kit'), render: 'list', label: 'kit', hint: 'The questions each stage asks: [{title, detail}]. A structured kit asked of every candidate is the single highest-impact bias control available, and the only one that also improves signal.' },
      { ...specFlags('hiring', 'interviewLoop', 'bookingUrl'), render: 'stat', label: 'bookingUrl', hint: 'The candidate self-schedule link. Written by the schedule action against the availability solver — never author a URL, it will not resolve.' },
      { ...specFlags('hiring', 'interviewLoop', 'bookingExpiresAt'), render: 'stat', label: 'bookingExpiresAt', hint: 'ISO instant the self-schedule link stops working.' },
      { ...specFlags('hiring', 'interviewLoop', 'scheduledAt'), render: 'stat', label: 'scheduledAt', hint: 'ISO instant the candidate booked, once they have.' },
      SUMMARY_FIELD,
    ],
  },
  // ── What one interviewer thought ──────────────────────────────────────────────
  {
    kind: 'scorecard',
    icon: '★',
    group: 'Hiring',
    defaultStatus: 'notSubmitted',
    actions: ['score', 'submit'],
    fields: [
      { ...specFlags('hiring', 'scorecard', 'candidateRef'), render: 'stat', label: 'candidateRef', hint: "Who was interviewed, by id or by the candidate card's exact title. The join that makes a candidate's scorecards findable from the candidate rather than only from the loop." },
      { ...specFlags('hiring', 'scorecard', 'interviewerRef'), render: 'stat', label: 'interviewerRef', hint: 'Who filled this in, by id. One scorecard is one interviewer — a shared one is a debrief, and a debrief written before everyone has submitted is the anchoring this object exists to prevent.' },
      { ...specFlags('hiring', 'scorecard', 'stage'), render: 'stat', label: 'stage', hint: 'Which stage of the loop this scores.' },
      {
        ...specFlags('hiring', 'scorecard', 'attributes'),
        render: 'rows',
        label: 'attributes',
        columns: ['attribute', 'rating', 'evidence'],
        hint: 'Per-competency assessment: {attribute, rating, evidence}. `evidence` must quote what the candidate actually said or did — a rating with no evidence is a feeling, and feelings are where bias lives.',
      },
      { ...specFlags('hiring', 'scorecard', 'overall'), render: 'meter', label: 'overall', hint: '0-100 overall. Derived from the attributes above, not decided first and justified after.' },
      { ...specFlags('hiring', 'scorecard', 'recommendation'), render: 'verdict', label: 'recommendation', hint: 'strong-hire | hire | no-hire | strong-no-hire, with one sentence of reasoning. Take a position — "maybe" moves the decision to someone with less information than you.' },
      { ...specFlags('hiring', 'scorecard', 'submittedAt'), render: 'stat', label: 'submittedAt', hint: 'ISO instant this was submitted and became visible to the rest of the panel.' },
      SUMMARY_FIELD,
    ],
  },
  // ── What we offered ───────────────────────────────────────────────────────────
  {
    kind: 'offer',
    icon: '✎',
    group: 'Hiring',
    defaultStatus: 'draft',
    // `hire` is THE HANDOVER, and the reason this vocabulary ends in a person rather than
    // in a signed PDF. See `handover.ts`: a signed offer becomes an `employee` and an
    // onboarding `employeeLifecycle`, which are declared in the OTHER vocabulary — so the
    // act is advertised here, where the funnel ends, and the mapping lives in neither.
    actions: ['draft', 'approve', 'send', 'sign', 'hire'],
    fields: [
      { ...specFlags('hiring', 'offer', 'candidateRef'), render: 'stat', label: 'candidateRef', hint: "Who this offer is to, by id or by the candidate card's exact title. `hire` reads it to carry their skills and location onto the employment record; without it the offer names an email address and nothing else." },
      { ...specFlags('hiring', 'offer', 'postingRef'), render: 'stat', label: 'postingRef', hint: 'The job posting this offer fills, by id. `hire` reads its title, location and employment type onto the employment record, so an offer with no posting produces an employee with no job title.' },
      { ...specFlags('hiring', 'offer', 'candidateEmail'), render: 'stat', label: 'candidateEmail', hint: "The candidate's real email — required for `send` to do anything. Never invent one; take it from the candidate's own record or ask." },
      { ...specFlags('hiring', 'offer', 'baseSalary'), render: 'stat', label: 'baseSalary', hint: MONEY_HINT },
      { ...specFlags('hiring', 'offer', 'bonus'), render: 'stat', label: 'bonus', hint: 'Variable compensation, with the basis it is earned on.' },
      { ...specFlags('hiring', 'offer', 'equity'), render: 'stat', label: 'equity', hint: 'Grant size and vesting, in the words the offer letter will use.' },
      { ...specFlags('hiring', 'offer', 'startDate'), render: 'stat', label: 'startDate', hint: 'ISO proposed start date.' },
      { ...specFlags('hiring', 'offer', 'expiresAt'), render: 'stat', label: 'expiresAt', hint: 'ISO instant the offer lapses. Exploding offers damage acceptance rates — set this generously or leave it empty. Bind a `trigger` with comparator "due-within" so the candidate is chased before it lapses.' },
      {
        ...specFlags('hiring', 'offer', 'approvals'),
        render: 'rows',
        label: 'approvals',
        columns: ['approver', 'role', 'status', 'at'],
        hint: 'Who must sign off before this is sent: {approver, role, status, at}. Rows are written by the approve action — never mark an approval the approver did not give.',
      },
      { ...specFlags('hiring', 'offer', 'terms'), render: 'list', label: 'terms', hint: 'Everything else that was agreed: [{title, detail}] — notice period, relocation, remote allowance, probation, contingencies.' },
      { ...specFlags('hiring', 'offer', 'signatureState'), render: 'stat', label: 'signatureState', hint: 'unsigned | sent | signed | declined | expired. Written by the sign flow; a signature is a recorded event with an audit trail, never an asserted field.' },
      { ...specFlags('hiring', 'offer', 'signedAt'), render: 'stat', label: 'signedAt', hint: 'ISO instant the candidate signed.' },
      { ...specFlags('hiring', 'offer', 'signatureRequestId'), render: 'stat', label: 'signatureRequestId', hint: 'The signature_requests row `send` created. `sign` re-reads its progress from this rather than the candidate asserting completion.' },
      SUMMARY_FIELD,
    ],
  },
  // ── The fee ───────────────────────────────────────────────────────────────────
  {
    kind: 'placement',
    icon: '◆',
    group: 'Hiring',
    defaultStatus: 'pending',
    actions: ['record', 'invoice'],
    fields: [
      { ...specFlags('hiring', 'placement', 'candidateRef'), render: 'stat', label: 'candidateRef', hint: 'Who was placed, by id.' },
      { ...specFlags('hiring', 'placement', 'postingRef'), render: 'stat', label: 'postingRef', hint: 'What they were placed into, by id.' },
      { ...specFlags('hiring', 'placement', 'client'), render: 'stat', label: 'client', hint: `The employer paying the placement fee. ${COUNTERPARTY_HINT}` },
      counterpartyAccountField('client'),
      { ...specFlags('hiring', 'placement', 'startedAt'), render: 'stat', label: 'startedAt', hint: 'ISO date they actually started. The event the fee and the guarantee both run from.' },
      { ...specFlags('hiring', 'placement', 'feeAmount'), render: 'stat', label: 'feeAmount', hint: MONEY_HINT },
      { ...specFlags('hiring', 'placement', 'feeBasis'), render: 'stat', label: 'feeBasis', hint: 'How the fee was calculated: "20% of first-year base" or "fixed retainer, 3 instalments".' },
      {
        ...specFlags('hiring', 'placement', 'splits'),
        render: 'rows',
        label: 'splits',
        columns: ['party', 'share', 'amount', 'status'],
        hint: 'How the fee divides: {party, share, amount, status}. READ-ONLY on the board — `placement_splits` is corrected by the service that owns the payout, never by an authored patch, because it is money.',
      },
      { ...specFlags('hiring', 'placement', 'guaranteeDays'), render: 'stat', label: 'guaranteeDays', hint: 'The rebate/replacement period in days. The number that decides whether this revenue is actually yours yet.' },
      { ...specFlags('hiring', 'placement', 'guaranteeEndsAt'), render: 'stat', label: 'guaranteeEndsAt', hint: 'ISO date the guarantee expires and the fee is finally earned.' },
      { ...specFlags('hiring', 'placement', 'invoiceState'), render: 'stat', label: 'invoiceState', hint: 'pending | invoiced | paid | rebated.' },
      SUMMARY_FIELD,
    ],
  },
];

/**
 * English fallbacks the object palette shows before its i18n key resolves, matching how
 * the founder and academic sets read. The palette localizes through
 * `creationCanvas.hiring.label.*`; these are never the translated string.
 */
export const HIRING_LABELS: Record<HiringObjectKind, string> = {
  candidate: 'Candidate',
  talentPool: 'Talent pool',
  jobPosting: 'Job posting',
  shortlist: 'Shortlist',
  interviewLoop: 'Interview loop',
  scorecard: 'Interview scorecard',
  offer: 'Offer',
  placement: 'Placement',
};

/** Blank-object status, as the English fallback matching every set above. */
export const HIRING_STATUSES: Record<string, string> = {
  sourced: 'Sourced',
  defining: 'Defining the search',
  draft: 'Draft',
  notRanked: 'Not ranked',
  notScheduled: 'Not scheduled',
  notSubmitted: 'Not submitted',
  pending: 'Pending',
};


registerSpecObjectSet({
  id: 'hiring',
  namespace: HIRING_NAMESPACE,
  specs: HIRING_OBJECT_SPECS,
});
