/**
 * THE career-object specification — the job search as objects, one declaration per kind.
 *
 * Every field's NAME and FLAGS (`derived`, `bookkeeping`, `deadline`, computed) live in the
 * contract (`canvasSpecVocabulary/career.ts`) and arrive through
 * `{ ...specFlags('career', kind, name), render, label, hint }`: this file holds only what
 * needs a browser — render style, label, hint and the `derive` closures.
 *
 * ── THE GAP THIS CLOSES ──────────────────────────────────────────────────────────
 * Twenty-five career tools ship in `careerToolCatalog.ts` and every one of them COMPUTES
 * an answer: weeks-to-zero with the projection behind it, an anchored tailoring plan
 * against one posting, a question set with the rubric each is scored against, the whole
 * application pipeline. Measured 2026-08-19, the canvas had nowhere to put a single one
 * of them, so every answer landed as prose in a `document` and stopped being an object
 * the next turn could reason over — the exact defect `founderObjects.ts` was written to
 * fix one seat across, reproduced for the seat with the most visitors and the least
 * company behind them.
 *
 * `career.ts` in the contract argues why these seven are their own vocabulary and not
 * additions to `HIRING_OBJECT_KINDS`; that argument is not repeated here. What this file
 * owns is the SHAPE of each card and, more importantly, which numbers are DERIVED.
 *
 * ── WHY SO MUCH OF THIS IS `derive` AND SO LITTLE IS AUTHORED ────────────────────
 * A job search is the one domain where the person reading the board is also the person
 * whose morale is at stake, and every stored total is an invitation to a number that
 * disagrees with the rows beneath it. "Nine applications, three still open" computed
 * from the list is a fact; typed beside the list it is a fact until somebody edits one
 * row. So `applicationPipeline` stores its applications and computes every count,
 * `interviewPrep` computes its own rehearsal coverage, and `runway` computes the weeks
 * AND the pressure band from the money — because a card that says "critical" while the
 * projection under it shows eleven months is worse than a card that says nothing.
 *
 * ── THE ONE THING THAT IS NOT COMPUTED, AND WHY ──────────────────────────────────
 * `job.compensation` is a STRING with its currency and qualifier inline, for the reason
 * `hiringObjects.ts` gives for the employer side: a real posting says "£85,000–95,000",
 * "$180k base, DOE", or nothing at all, and forcing that into a number either loses the
 * qualifier or invents a precision the posting never had. An invented salary is the one
 * error on this card a person would carry into a negotiation.
 */

import {
  CAREER_APPLICATION_STAGES, TIMECARD_STATUSES, careerRunwayBand, isOpenApplicationStage, specFlags,
  type CareerObjectKind,
} from '@builderforce/creation-canvas-contract';
import {
  deriveDaysBetween, deriveNumber, deriveRows, derivePercent,
  registerSpecObjectSet, SOURCES_FIELD, SUMMARY_FIELD, specRefKey,
  type SpecDeriveBoard, type SpecField, type SpecObjectSpec,
} from './specObjects';
import { specVerdict } from './specVerdict';

/** i18n namespace for every career label, status, field and column. */
export const CAREER_NAMESPACE = 'creationCanvas.career';

const ISO_DATE = 'An ISO date (YYYY-MM-DD) or full instant.';

/**
 * Money, as the source actually stated it.
 *
 * Deliberately identical in spirit to `hiringObjects.ts`'s `MONEY_HINT`, and deliberately
 * not imported from it: that constant documents what an EMPLOYER may offer, this one
 * documents what a POSTING advertised, and the day one of them gains a rule about bands
 * or approval the other must not inherit it.
 */
const ADVERTISED_MONEY_HINT = 'The compensation exactly as the posting states it, including currency and any qualifier — "£85,000–95,000", "$180k base + equity, DOE", or empty when the posting does not say. Never infer a figure from the title, the company or a salary guide: a number nobody advertised is one the person will quote back in a negotiation.';

/** The stage vocabulary, restated for the model in the order it happens. */
const STAGE_HINT = `Where this application actually is: ${CAREER_APPLICATION_STAGES.join(' | ')}. \`drafting\` means composed and NOT sent — the most common state on any real job board and the one a pipeline must be able to show. \`noReply\` is a decision the seeker makes after chasing, not a state the employer sets.`;

/** Rows of an application list, from wherever they were read. */
const applications = (data: Record<string, unknown>): Record<string, unknown>[] => deriveRows(data.applications);

/**
 * Every `jobApplication` card on the board, plus the rows authored directly on this
 * pipeline.
 *
 * BOTH, because the two arrive by different routes and a pipeline that counted only one
 * would be wrong for whichever route the person happened to use: `builtin_proposals_mine`
 * hydrates the `applications` rows in one call, while a person working card-by-card
 * makes a `jobApplication` per posting and never fills the table. Deduplicated on the
 * posting reference so a board with both does not double-count — first row wins, matching
 * `makeSpecDeriveBoard`'s own rule for two cards claiming one name.
 */
function pipelineRows(data: Record<string, unknown>, board: SpecDeriveBoard): Record<string, unknown>[] {
  const rows = [...applications(data)];
  const seen = new Set(rows.map((row) => specRefKey(row.jobRef ?? row.job ?? row.title)).filter(Boolean));
  for (const card of board.ofKind('jobApplication')) {
    const key = specRefKey(card.jobRef ?? card.title);
    if (key && seen.has(key)) continue;
    if (key) seen.add(key);
    rows.push(card);
  }
  return rows;
}

/** The shared "how many of these are still alive" count, so the pipeline's headline and
 *  its response rate cannot disagree about what "open" means. */
const openCount = (rows: readonly Record<string, unknown>[]): number =>
  rows.filter((row) => isOpenApplicationStage(row.stage)).length;

export const CAREER_OBJECT_SPECS: readonly SpecObjectSpec[] = [
  // ── The posting somebody else opened ───────────────────────────────────────────
  {
    kind: 'job',
    icon: '⌖',
    group: 'Career',
    defaultStatus: 'researching',
    actions: ['research', 'match', 'apply'],
    fields: [
      { ...specFlags('career', 'job', 'employer'), render: 'stat', label: 'employer', hint: 'The company hiring, as they name themselves. If the posting is through an agency, name the AGENCY here and the end client in `summary` — applying to the same role twice through two agencies is how a candidate gets withdrawn from both.' },
      { ...specFlags('career', 'job', 'location'), render: 'stat', label: 'location', hint: 'Where the work happens, plus the arrangement: "London, hybrid 3 days" or "Remote (EU timezones)". "Remote" alone is the field most often wrong by the time of the offer, so record the qualifier the posting used.' },
      { ...specFlags('career', 'job', 'compensation'), render: 'stat', label: 'compensation', hint: ADVERTISED_MONEY_HINT },
      { ...specFlags('career', 'job', 'postingUrl'), render: 'reference', label: 'postingUrl', hint: 'Where the posting lives. Postings are taken down mid-search, so this is also the field that says whether the role still exists.' },
      { ...specFlags('career', 'job', 'postedAt'), render: 'stat', label: 'postedAt', hint: `When it was advertised. ${ISO_DATE} A posting over about six weeks old is usually either filled or stalled, which changes whether it is worth an afternoon.` },
      { ...specFlags('career', 'job', 'closesAt'), render: 'stat', label: 'closesAt', hint: `The stated closing date, if there is one. ${ISO_DATE}` },
      { ...specFlags('career', 'job', 'requirements'), render: 'list', label: 'requirements', hint: 'What the posting actually asks for, one entry per requirement, in ITS words rather than a paraphrase. `builtin_recruiter_extract_skills` with source="job" produces this, and the wording matters: the phrase the posting repeats is the phrase a screen searches for.' },
      { ...specFlags('career', 'job', 'matchScore'), render: 'meter', label: 'matchScore', hint: '0-100 from `builtin_recruiter_match_job` — how much of what this posting names the résumé already evidences. A measurement over two documents, not an opinion, so it is stable across calls and the person can check it.' },
      { ...specFlags('career', 'job', 'matchedSkills'), render: 'chips', label: 'matchedSkills', hint: 'Skills the posting names that the résumé evidences. From `builtin_recruiter_match_job`.' },
      { ...specFlags('career', 'job', 'missingSkills'), render: 'chips', label: 'missingSkills', hint: 'Skills the posting names that the résumé does NOT evidence. Report these honestly: a gap somebody genuinely has is information they need before spending an afternoon, not something to talk them out of.' },
      { ...specFlags('career', 'job', 'verdict'), render: 'verdict', label: 'verdict', hint: 'strong | worth applying | stretch | poor fit, with the one sentence that justifies it. From `builtin_recruiter_match_job`. One verdict — a list of three is a report, and this field is a decision about how to spend an evening.' },
      SOURCES_FIELD,
      SUMMARY_FIELD,
    ],
  },

  // ── One application, and the lifecycle it borrows ──────────────────────────────
  {
    kind: 'jobApplication',
    icon: '➤',
    group: 'Career',
    defaultStatus: 'drafting',
    actions: ['submit', 'follow-up', 'withdraw'],
    fields: [
      { ...specFlags('career', 'jobApplication', 'jobRef'), render: 'stat', label: 'jobRef', hint: 'The `job` card this application answers, by its title. Everything about the ROLE lives there and is never copied here — one fact in one place, so correcting the salary on the posting does not leave nine applications quoting the old one.' },
      {
        ...specFlags('career', 'jobApplication', 'proposalRef'), render: 'stat', label: 'proposalRef', hint: 'The `job_proposals` row this projects, by id. THE LIFECYCLE LIVES THERE: `stage`, `submittedAt` and `lastResponseAt` below are hydrated from it by `builtin_proposals_mine` and are not the seeker\'s to assert. Empty for an application made off-platform, which is most of them.',
      },
      { ...specFlags('career', 'jobApplication', 'stage'), render: 'stat', label: 'stage', hint: STAGE_HINT },
      { ...specFlags('career', 'jobApplication', 'submittedAt'), render: 'stat', label: 'submittedAt', hint: `When it actually went. ${ISO_DATE} Empty while drafting — a submission date on an unsent application is the one field that makes a pipeline lie.` },
      { ...specFlags('career', 'jobApplication', 'lastResponseAt'), render: 'stat', label: 'lastResponseAt', hint: `The last time THEY replied — not the last time you chased. ${ISO_DATE} This is what the silence is measured from.` },
      { ...specFlags('career', 'jobApplication', 'followUpAt'), render: 'stat', label: 'followUpAt', hint: `When to chase next. ${ISO_DATE} Bind a \`trigger\` to it and the board warns before the week goes by; this is the single most-missed date in any job search.` },
      { ...specFlags('career', 'jobApplication', 'channel'), render: 'stat', label: 'channel', hint: 'How it was sent: platform | company site | email | referral | agency | job board. `referral` converts at several times the rate of the rest, which is why it is worth recording rather than remembering.' },
      { ...specFlags('career', 'jobApplication', 'contact'), render: 'stat', label: 'contact', hint: 'The named human on the other end, and their role, if there is one. A person is who follows up; a careers@ address is who does not.' },
      { ...specFlags('career', 'jobApplication', 'resumeRef'), render: 'stat', label: 'resumeRef', hint: 'Which `resume` variant went — by its title. This is the answer to the question every seeker asks in week three and almost nobody can answer: which version did they see?' },
      { ...specFlags('career', 'jobApplication', 'coverLetterRef'), render: 'stat', label: 'coverLetterRef', hint: 'Which `coverLetter` went, by its title. Empty when none was sent, which is itself worth knowing when comparing what got replies.' },
      { ...specFlags('career', 'jobApplication', 'offerTerms'), render: 'rows', label: 'offerTerms', columns: ['component', 'amount', 'notes'], hint: 'What they actually offered, once they do: {component, amount, notes} — base, bonus, equity, pension, signing, notice, start date. Rows rather than one number because an offer is compared component by component; `hr.compare_offers` reads exactly this shape.' },
      {
        ...specFlags('career', 'jobApplication', 'daysSinceResponse'), render: 'stat', label: 'daysSinceResponse',
        hint: 'Days of silence since they last replied — or since submission when they never have. Counted, never typed.',
        derive: (data) => {
          const from = data.lastResponseAt || data.submittedAt;
          if (!from) return undefined;
          const days = deriveDaysBetween(from, new Date().toISOString());
          return days == null || days < 0 ? undefined : days;
        },
      },
      SUMMARY_FIELD,
    ],
  },

  // ── The shortlist, transposed ──────────────────────────────────────────────────
  {
    kind: 'applicationPipeline',
    icon: '☰',
    group: 'Career',
    defaultStatus: 'notTracked',
    actions: ['refresh', 'review', 'chase'],
    fields: [
      { ...specFlags('career', 'applicationPipeline', 'seeking'), render: 'stat', label: 'seeking', hint: 'What this search is for: employment | contract | either, plus the role in a few words. A pipeline mixing two searches cannot tell you the response rate of either.' },
      { ...specFlags('career', 'applicationPipeline', 'weeklyTarget'), render: 'stat', label: 'weeklyTarget', hint: 'Applications a week this search is paced at. Paired with `runway`: the number is a consequence of the weeks remaining, not an ambition set independently of them.' },
      {
        ...specFlags('career', 'applicationPipeline', 'applications'), render: 'rows', label: 'applications',
        columns: ['role', 'employer', 'stage', 'submittedAt', 'lastResponseAt', 'jobRef'],
        hint: 'One row per application: {role, employer, stage, submittedAt, lastResponseAt, jobRef}. `builtin_proposals_mine` returns exactly this. A row here and a `jobApplication` card naming the same `jobRef` are ONE application — the counts below deduplicate, so working either way is safe.',
      },
      {
        ...specFlags('career', 'applicationPipeline', 'total'), render: 'stat', label: 'total',
        hint: 'Applications in this search, counting the cards on the board as well as the rows above. Counted, never typed.',
        derive: (data, board) => pipelineRows(data, board).length || undefined,
      },
      {
        ...specFlags('career', 'applicationPipeline', 'open'), render: 'stat', label: 'open',
        hint: 'Still live — anything not accepted, declined, withdrawn or written off. Counted from the same deduplicated set as `total`.',
        derive: (data, board) => {
          const rows = pipelineRows(data, board);
          return rows.length ? openCount(rows) : undefined;
        },
      },
      {
        ...specFlags('career', 'applicationPipeline', 'responseRate'), render: 'meter', label: 'responseRate',
        hint: 'Share of SUBMITTED applications that got any reply at all, 0-100. Drafts are excluded from the denominator — counting unsent applications against yourself is the arithmetic that makes a search feel worse than it is. Under about 10% is a document problem, not a volume problem.',
        derive: (data, board) => {
          const rows = pipelineRows(data, board).filter((row) => String(row.stage ?? '') !== 'drafting');
          const replied = rows.filter((row) => row.lastResponseAt || ['shortlisted', 'interviewing', 'offered', 'accepted'].includes(String(row.stage ?? ''))).length;
          return derivePercent(replied, rows.length || undefined);
        },
      },
      {
        ...specFlags('career', 'applicationPipeline', 'interviewRate'), render: 'meter', label: 'interviewRate',
        hint: 'Share of submitted applications that reached an interview, 0-100. The number that separates "my CV is not landing" from "my interviews are not converting" — two completely different weeks of work.',
        derive: (data, board) => {
          const rows = pipelineRows(data, board).filter((row) => String(row.stage ?? '') !== 'drafting');
          const reached = rows.filter((row) => ['interviewing', 'offered', 'accepted'].includes(String(row.stage ?? ''))).length;
          return derivePercent(reached, rows.length || undefined);
        },
      },
      {
        ...specFlags('career', 'applicationPipeline', 'longestSilence'), render: 'stat', label: 'longestSilence',
        hint: 'Days since the quietest OPEN application last heard anything. The one number that says who to chase this morning. Counted, never typed.',
        derive: (data, board) => {
          const now = new Date().toISOString();
          let worst: number | undefined;
          for (const row of pipelineRows(data, board)) {
            if (!isOpenApplicationStage(row.stage)) continue;
            const days = deriveDaysBetween(row.lastResponseAt || row.submittedAt, now);
            if (days == null || days < 0) continue;
            if (worst === undefined || days > worst) worst = days;
          }
          return worst;
        },
      },
      { ...specFlags('career', 'applicationPipeline', 'bottleneck'), render: 'verdict', label: 'bottleneck', hint: 'Where this search is losing, named, with the number behind it: not enough applications, applications not converting to replies, or interviews not converting to offers. One of the three — they need different work, and treating a conversion problem as a volume problem is how somebody sends four hundred applications.' },
      SUMMARY_FIELD,
    ],
  },

  // ── The letter ─────────────────────────────────────────────────────────────────
  {
    kind: 'coverLetter',
    icon: '✉',
    group: 'Career',
    defaultStatus: 'draft',
    actions: ['draft', 'tailor', 'export'],
    fields: [
      { ...specFlags('career', 'coverLetter', 'jobRef'), render: 'stat', label: 'jobRef', hint: 'The `job` this letter answers, by title. A letter with no posting behind it is a template, and a template is what a reader recognises in the first line.' },
      { ...specFlags('career', 'coverLetter', 'addressedTo'), render: 'stat', label: 'addressedTo', hint: 'The named person, if one can be found, and their role. "Dear Hiring Manager" is what you write when the research failed — record that it failed rather than writing it as though it were the plan.' },
      { ...specFlags('career', 'coverLetter', 'hook'), render: 'text', label: 'hook', hint: 'The opening sentence, which is the only one guaranteed to be read. It must say something true about THIS employer that could not be said about any other — the test is whether swapping the company name would break it.' },
      { ...specFlags('career', 'coverLetter', 'body'), render: 'text', label: 'body', hint: 'The letter itself. Three short paragraphs: what they need, the specific thing you did that maps to it (with the number), and what you want next. Never restate the résumé — the reader has it.' },
      { ...specFlags('career', 'coverLetter', 'evidence'), render: 'rows', label: 'evidence', columns: ['requirement', 'claim', 'proof'], hint: 'The mapping the letter is built from: {requirement, claim, proof}. `requirement` is the posting\'s words, `proof` is the specific thing that happened. A claim with no proof is the row to cut, not to soften.' },
      { ...specFlags('career', 'coverLetter', 'referees'), render: 'list', label: 'referees', hint: 'Who has agreed to vouch, and for what: {title, detail}. AUTHORED TEXT, deliberately — the platform holds no record of a referee, and a private individual\'s contact details do not belong on a board that may have no access control at all. Ask before naming anybody.' },
      {
        ...specFlags('career', 'coverLetter', 'wordCount'), render: 'stat', label: 'wordCount',
        hint: 'Words in the body. Counted, never typed. Over about 350 and it stops being read; this is the field that says so before somebody sends it.',
        derive: (data) => {
          const text = typeof data.body === 'string' ? data.body : '';
          return text.trim().split(/\s+/).filter(Boolean).length || undefined;
        },
      },
      SUMMARY_FIELD,
    ],
  },

  // ── The rehearsal, persisted ───────────────────────────────────────────────────
  {
    kind: 'interviewPrep',
    icon: '❍',
    group: 'Career',
    defaultStatus: 'notPrepared',
    actions: ['generate', 'rehearse', 'export'],
    fields: [
      { ...specFlags('career', 'interviewPrep', 'jobRef'), render: 'stat', label: 'jobRef', hint: 'The `job` this rehearses for, by title. A generic question set is a podcast; the value here is that the questions come from what THIS posting emphasises.' },
      { ...specFlags('career', 'interviewPrep', 'interviewType'), render: 'stat', label: 'interviewType', hint: 'behavioral | technical | situational | leadership | screening. Decides which question set `builtin_recruiter_interview_questions` builds — a screening call and a system-design round need nothing in common.' },
      { ...specFlags('career', 'interviewPrep', 'scheduledAt'), render: 'stat', label: 'scheduledAt', hint: `When the interview is. ${ISO_DATE} A deadline: the rehearsal is worth nothing the day after.` },
      { ...specFlags('career', 'interviewPrep', 'panel'), render: 'rows', label: 'panel', columns: ['name', 'role', 'focus'], hint: 'Who is in the room: {name, role, focus}. Knowing that one of the three is the person you would report to changes which answer you lead with.' },
      {
        ...specFlags('career', 'interviewPrep', 'questions'), render: 'rows', label: 'questions',
        columns: ['question', 'category', 'difficulty', 'lookFor', 'answer'],
        hint: 'The set, from `builtin_recruiter_interview_questions`: {question, category, difficulty, lookFor, answer}. `lookFor` is the rubric a strong answer must satisfy and is the tool\'s, not yours. `answer` is the person\'s OWN drafted answer and starts empty — writing it for them produces something they cannot deliver.',
      },
      { ...specFlags('career', 'interviewPrep', 'riskAreas'), render: 'chips', label: 'riskAreas', hint: 'Skills the posting names that the résumé does not evidence — the exposed flank, and where the hard questions will land. From the same call that builds the questions.' },
      { ...specFlags('career', 'interviewPrep', 'questionsToAsk'), render: 'list', label: 'questionsToAsk', hint: 'What to ask THEM: {title, detail}. Six questions that change whether you would accept, not six that perform interest. `builtin_hr_employer_research` returns the ones worth answering first.' },
      { ...specFlags('career', 'interviewPrep', 'stories'), render: 'rows', label: 'stories', columns: ['label', 'situation', 'action', 'result'], hint: 'The rehearsed set: {label, situation, action, result}. Four or five stories cover most behavioural rounds, which is why they are prepared once here rather than re-invented per interview.' },
      {
        ...specFlags('career', 'interviewPrep', 'rehearsed'), render: 'meter', label: 'rehearsed',
        hint: 'Share of questions with an answer drafted, 0-100. Counted from the rows, never typed — the whole point of the card is that it says how far through the preparation actually is.',
        derive: (data) => {
          const rows = deriveRows(data.questions);
          const answered = rows.filter((row) => String(row.answer ?? '').trim().length > 0).length;
          return derivePercent(answered, rows.length || undefined);
        },
      },
      SUMMARY_FIELD,
    ],
  },

  // ── The clock ──────────────────────────────────────────────────────────────────
  {
    kind: 'runway',
    icon: '◔',
    group: 'Career',
    defaultStatus: 'notCalculated',
    actions: ['calculate', 'compare', 'refresh'],
    fields: [
      { ...specFlags('career', 'runway', 'currency'), render: 'stat', label: 'currency', hint: 'ISO code for every amount on this card. One currency per card: a runway mixing two is a number nobody can check.' },
      { ...specFlags('career', 'runway', 'savings'), render: 'stat', label: 'savings', hint: 'Cash available NOW — savings, notice pay, anything already banked. Not an investment that takes three weeks to sell, unless the plan is genuinely to sell it.' },
      { ...specFlags('career', 'runway', 'monthlyExpenses'), render: 'stat', label: 'monthlyExpenses', hint: 'Everything that leaves the account in a normal month, including the annual bills divided by twelve. This is the number people under-state, and it is the denominator of everything below.' },
      { ...specFlags('career', 'runway', 'monthlyIncome'), render: 'stat', label: 'monthlyIncome', hint: 'Money still arriving monthly — benefits, a partner\'s contribution, residual income, a retainer. Empty means none, which is different from zero being unknown.' },
      { ...specFlags('career', 'runway', 'expectedInflows'), render: 'rows', label: 'expectedInflows', columns: ['label', 'amount', 'inMonths'], hint: 'One-off amounts landing on a known month: {label, amount, inMonths}. A final invoice or a tax refund moves the cliff, and moving the cliff is the whole point of recording it.' },
      { ...specFlags('career', 'runway', 'expectedOutflows'), render: 'rows', label: 'expectedOutflows', columns: ['label', 'amount', 'inMonths'], hint: 'Known one-off costs: {label, amount, inMonths} — an insurance renewal, a tax bill. The ones people forget are the ones that arrive in month four.' },
      { ...specFlags('career', 'runway', 'projection'), render: 'rows', label: 'projection', columns: ['month', 'balance', 'note'], hint: 'Month-by-month balance from `builtin_hr_runway`: {month, balance, note}. Held so the cliff is VISIBLE rather than implied by a single number — the shape is what makes the decision obvious.' },
      {
        ...specFlags('career', 'runway', 'netMonthlyBurn'), render: 'stat', label: 'netMonthlyBurn',
        hint: 'Expenses minus income. Computed from the two fields above, never typed — a stored burn that disagrees with the two numbers printed beside it is the drift this card exists to avoid.',
        derive: (data) => {
          const out = deriveNumber(data.monthlyExpenses);
          if (out === undefined) return undefined;
          const inbound = deriveNumber(data.monthlyIncome) ?? 0;
          return Math.round((out - inbound) * 100) / 100;
        },
      },
      {
        ...specFlags('career', 'runway', 'weeksRemaining'), render: 'stat', label: 'weeksRemaining',
        hint: 'Whole weeks until the balance reaches zero. LEAD WITH THIS, not the currency — it is the number that governs every other career decision, and under about 13 weeks taking contract work while interviewing usually beats holding out. Empty when income covers the outgoings, which is not the same as zero.',
        derive: (data) => {
          const savings = deriveNumber(data.savings);
          const out = deriveNumber(data.monthlyExpenses);
          if (savings === undefined || out === undefined) return undefined;
          const burn = out - (deriveNumber(data.monthlyIncome) ?? 0);
          if (burn <= 0) return undefined;
          const inflow = deriveRows(data.expectedInflows).reduce((sum, row) => sum + (deriveNumber(row.amount) ?? 0), 0);
          const outflow = deriveRows(data.expectedOutflows).reduce((sum, row) => sum + (deriveNumber(row.amount) ?? 0), 0);
          const available = savings + inflow - outflow;
          return Math.max(0, Math.floor((available / burn) * 4.345));
        },
      },
      {
        ...specFlags('career', 'runway', 'pressure'), render: 'verdict', label: 'pressure',
        hint: 'The urgency band the rest of the search is paced against: none | comfortable | planning | urgent | critical. Graded from the weeks by the SAME thresholds `application/career/runway.ts` uses, so a card authored offline lands where the tool would have put it.',
        // The band is a TOKEN the model reasons over (see the hint), and the English
        // catalog keeps it verbatim so the prompt is unchanged; every other locale reads
        // its own word for it instead of "critical".
        derive: (data, board) => {
          const band = careerRunwayBand(specCareerWeeks(data, board));
          return band ? specVerdict(`pressure.${band}`) : undefined;
        },
      },
      { ...specFlags('career', 'runway', 'assumptions'), render: 'list', label: 'assumptions', hint: 'What this projection takes for granted: {title, detail}. Every runway is wrong in a way its owner knows about, and writing it down is what stops the number being quoted as certainty.' },
      SUMMARY_FIELD,
    ],
  },

  // ── The hours, and what they are worth ────────────────────────────────────────
  {
    kind: 'timecard',
    icon: '◵',
    group: 'Career',
    defaultStatus: 'notLogged',
    actions: ['log', 'submit', 'export'],
    fields: [
      { ...specFlags('career', 'timecard', 'timecardRef'), render: 'stat', label: 'timecardRef', hint: 'The `timecards` row this projects, by id. THE LIFECYCLE LIVES THERE: `state`, `submittedAt` and `approvedAt` are hydrated from it and are not the card\'s to assert — submitting is an act against the row, and a card that could set its own status to approved would be a person approving their own invoice.' },
      { ...specFlags('career', 'timecard', 'engagement'), render: 'stat', label: 'engagement', hint: 'Who the work was for, and under which engagement. The card is per PERIOD per engagement, because that is the grain the client approves at.' },
      { ...specFlags('career', 'timecard', 'periodStart'), render: 'stat', label: 'periodStart', hint: `The first day of the period. ${ISO_DATE}` },
      { ...specFlags('career', 'timecard', 'periodEnd'), render: 'stat', label: 'periodEnd', hint: `The last day of the period. ${ISO_DATE} A period that has not closed cannot be submitted, which is why both dates are on the card rather than a single "week of".` },
      { ...specFlags('career', 'timecard', 'state'), render: 'stat', label: 'state', hint: `Where this timecard is: ${TIMECARD_STATUSES.join(' | ')}. Read from the row; never written here.` },
      {
        ...specFlags('career', 'timecard', 'entries'), render: 'rows', label: 'entries',
        columns: ['date', 'description', 'minutes', 'billable'],
        hint: 'The work, line by line: {date, description, minutes, billable}. `billable` is true/false — non-billable time is still RECORDED, because the hours somebody spent and the hours somebody pays for are two different facts and only tracking the second is how a rate quietly becomes a fiction.',
      },
      { ...specFlags('career', 'timecard', 'rate'), render: 'stat', label: 'rate', hint: 'The agreed rate for this engagement, with its currency and its unit — "£65/hour", "$800/day". Taken from the engagement, never guessed: an invented rate is the one error on this card that ends in an argument about money.' },
      { ...specFlags('career', 'timecard', 'currency'), render: 'stat', label: 'currency', hint: 'ISO code for every amount on this card.' },
      { ...specFlags('career', 'timecard', 'submittedAt'), render: 'stat', label: 'submittedAt', hint: `When it went for approval. ${ISO_DATE}` },
      { ...specFlags('career', 'timecard', 'approvedAt'), render: 'stat', label: 'approvedAt', hint: `When it was approved. ${ISO_DATE}` },
      { ...specFlags('career', 'timecard', 'dueAt'), render: 'stat', label: 'dueAt', hint: `When payment is due under the engagement's terms. ${ISO_DATE} Bind a \`trigger\` to it and the board warns before an invoice ages rather than after.` },
      { ...specFlags('career', 'timecard', 'rejectReason'), render: 'verdict', label: 'rejectReason', hint: 'Why it was sent back, in the approver\'s words. Kept on the card because the correction is made against it, and a rejection whose reason lives only in an email is one that gets re-made.' },
      {
        ...specFlags('career', 'timecard', 'totalHours'), render: 'stat', label: 'totalHours',
        hint: 'Every hour recorded in the period, billable or not. Counted from the entries, never typed.',
        derive: (data) => {
          const minutes = deriveRows(data.entries).reduce((sum, row) => sum + (deriveNumber(row.minutes) ?? 0), 0);
          return minutes > 0 ? Math.round((minutes / 60) * 100) / 100 : undefined;
        },
      },
      {
        ...specFlags('career', 'timecard', 'billableHours'), render: 'stat', label: 'billableHours',
        hint: 'The hours that will be invoiced. Counted from the entries marked billable — the number the client is agreeing to when they approve.',
        derive: (data) => {
          const minutes = deriveRows(data.entries)
            .filter((row) => row.billable === true || String(row.billable ?? '').trim().toLowerCase() === 'true')
            .reduce((sum, row) => sum + (deriveNumber(row.minutes) ?? 0), 0);
          return minutes > 0 ? Math.round((minutes / 60) * 100) / 100 : undefined;
        },
      },
      {
        ...specFlags('career', 'timecard', 'billableShare'), render: 'meter', label: 'billableShare',
        hint: 'Billable hours as a share of hours worked, 0-100. The number that separates a rate that is too low from a week with too much unpaid work in it — two problems that feel identical and need opposite fixes.',
        derive: (data) => {
          const rows = deriveRows(data.entries);
          const total = rows.reduce((sum, row) => sum + (deriveNumber(row.minutes) ?? 0), 0);
          const billable = rows
            .filter((row) => row.billable === true || String(row.billable ?? '').trim().toLowerCase() === 'true')
            .reduce((sum, row) => sum + (deriveNumber(row.minutes) ?? 0), 0);
          return derivePercent(billable, total || undefined);
        },
      },
      SUMMARY_FIELD,
    ],
  },
];

/**
 * The weeks a `runway` card is currently showing.
 *
 * Declared as a function so the `pressure` derivation reads the SAME arithmetic
 * `weeksRemaining` publishes rather than a second copy of it — a band computed from a
 * different sum than the number printed above it is the one inconsistency this card
 * cannot survive. Kept below the specs because it reads one of them.
 */
function specCareerWeeks(data: Record<string, unknown>, board: SpecDeriveBoard): unknown {
  const spec = CAREER_OBJECT_SPECS.find((entry) => entry.kind === 'runway');
  const field = spec?.fields.find((entry) => entry.name === 'weeksRemaining');
  return field?.derive?.(data, board);
}

/** English fallbacks the palette shows before `creationCanvas.career.label.*` resolves. */
export const CAREER_LABELS: Record<CareerObjectKind, string> = {
  job: 'Job',
  jobApplication: 'Application',
  applicationPipeline: 'Application pipeline',
  coverLetter: 'Cover letter',
  interviewPrep: 'Interview prep',
  runway: 'Runway',
  timecard: 'Timecard',
};

/**
 * Blank-object status fallbacks under `creationCanvas.career.status.*`.
 *
 * Every one of them asserts the LEAST, for the reason the founder set's `drafting`
 * comment gives one layer up: a blank `jobApplication` that reads "Submitted" would make
 * the card lie about the single fact it exists to carry, and on this seat that lie is
 * somebody believing they applied.
 */
export const CAREER_STATUSES: Record<string, string> = {
  researching: 'Researching',
  drafting: 'Drafting',
  draft: 'Draft',
  notTracked: 'Not tracked',
  notPrepared: 'Not prepared',
  notCalculated: 'Not calculated',
  // A blank timecard is `notLogged`, never `draft`: `draft` is a real state of a real
  // `timecards` row and claiming it on a card with no hours on it would put a
  // submittable-looking timecard in front of somebody who has recorded nothing.
  notLogged: 'No hours logged',
};

/** Fields that carry the seeker's own money or their own drafted answers, for the test
 *  that proves none of them is silently derived away from the person who owns them. */
export const CAREER_AUTHORED_MONEY_FIELDS: readonly SpecField['name'][] = ['savings', 'monthlyExpenses', 'monthlyIncome'];

registerSpecObjectSet({
  id: 'career',
  namespace: CAREER_NAMESPACE,
  specs: CAREER_OBJECT_SPECS,
});
