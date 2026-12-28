import { careerPlanningTools as definitions } from '@builderforce/agent-tools/builtin/definitions';
/**
 * The pure `hr.*` coaching / compensation / runway rows and the pure `listing.*` rows —
 * text and numbers in, measurement out. Guest-safe, like {@link ./resumeTools}.
 */
import {
  analyzeSalary, buildCoachingPlan, compareOffers, compareOptions, computeRunway,
  draftListingFromResume, employerResearchBrief, listingReadiness, planForTarget, profileBlocks,
  PROFILE_VENDORS, suggestTargets, valueProposition, normalizeSeeking, normalizeWorkMode,
  type OfferInput, type ProfileVendor, type WorkOption,
} from '../../career';
import type { BuiltinTool } from '../builtinToolContext';
import { num, obj, S, SA, str, type Json } from '../builtinToolSchema';
import { requireResume, requireText, toCareerListing } from './helpers';

export const PLANNING_TOOLS: BuiltinTool[] = [
  {
    ...definitions['hr.coach'],
    run: async (_ctx, a) => buildCoachingPlan({
      resumeText: requireResume(a.resumeText),
      jobDescription: str(a.jobDescription) || undefined,
      focus: str(a.focus) || undefined,
    }),
  },
  {
    ...definitions['hr.value_proposition'],
    run: async (_ctx, a) => valueProposition({
      resumeText: requireResume(a.resumeText),
      company: requireText(a.company, 'company', 2),
      role: requireText(a.role, 'role', 2),
      jobDescription: str(a.jobDescription) || undefined,
    }),
  },
  {
    ...definitions['hr.salary_analyze'],
    run: async (_ctx, a) => analyzeSalary({
      discipline: requireText(a.discipline, 'discipline', 2),
      seniority: str(a.seniority) || undefined,
      location: str(a.location) || undefined,
      workMode: (normalizeWorkMode(a.workMode) ?? undefined),
      currency: str(a.currency) || undefined,
      currentBase: a.currentBase == null ? undefined : num(a.currentBase),
    }),
  },
  {
    ...definitions['hr.comp_analyze'],
    run: async (_ctx, a) => {
      const raw = Array.isArray(a.offers) ? (a.offers as Json[]) : [];
      if (!raw.length) throw new Error('Pass at least one offer. Each needs a `label` and a `base`; every other field is optional but changes the answer.');
      const offers: OfferInput[] = raw.map((o) => ({
        label: str(o.label) || 'Offer',
        currency: str(o.currency) || undefined,
        base: num(o.base) || 0,
        bonusAnnual: o.bonusAnnual == null ? undefined : num(o.bonusAnnual),
        equityTotal: o.equityTotal == null ? undefined : num(o.equityTotal),
        equityVestYears: o.equityVestYears == null ? undefined : num(o.equityVestYears),
        retirementAnnual: o.retirementAnnual == null ? undefined : num(o.retirementAnnual),
        benefitsAnnual: o.benefitsAnnual == null ? undefined : num(o.benefitsAnnual),
        costsAnnual: o.costsAnnual == null ? undefined : num(o.costsAnnual),
        paidDaysOff: o.paidDaysOff == null ? undefined : num(o.paidDaysOff),
        notes: str(o.notes) || undefined,
      }));
      return compareOffers(offers);
    },
  },
  {
    ...definitions['hr.career360_suggest_targets'],
    run: async (_ctx, a) => suggestTargets(requireResume(a.resumeText), a.limit == null ? 6 : num(a.limit)),
  },
  {
    ...definitions['hr.career360_select_target'],
    run: async (_ctx, a) => planForTarget(requireResume(a.resumeText), requireText(a.targetId, 'targetId', 2)),
  },
  {
    ...definitions['hr.employer_research'],
    run: async (_ctx, a) => employerResearchBrief(requireText(a.company, 'company', 2), str(a.role) || undefined),
  },
  {
    ...definitions['hr.runway'],
    run: async (_ctx, a) => {
      const flows = (v: unknown): Array<{ label: string; amount: number; inMonths: number }> =>
        Array.isArray(v) ? (v as Json[]).map((f) => ({ label: str(f.label), amount: num(f.amount) || 0, inMonths: Math.max(1, Math.round(num(f.inMonths) || 1)) })) : [];
      return computeRunway({
        savings: num(a.savings) || 0,
        monthlyExpenses: num(a.monthlyExpenses) || 0,
        monthlyIncome: a.monthlyIncome == null ? undefined : num(a.monthlyIncome),
        currency: str(a.currency) || undefined,
        expectedInflows: flows(a.expectedInflows),
        expectedOutflows: flows(a.expectedOutflows),
      });
    },
  },
  {
    ...definitions['hr.compare_work_options'],
    run: async (_ctx, a) => {
      const raw = Array.isArray(a.options) ? (a.options as Json[]) : [];
      if (!raw.length) throw new Error('Pass at least one work option. Each needs a label, kind ("services" or "employment"), a monthly amount and when the first payment lands.');
      const options: WorkOption[] = raw.map((o) => ({
        label: str(o.label) || 'Option',
        kind: str(o.kind) === 'employment' ? 'employment' : 'services',
        monthlyAmount: num(o.monthlyAmount) || 0,
        startsInMonths: Math.max(0, num(o.startsInMonths) || 0),
        durationMonths: o.durationMonths == null ? undefined : num(o.durationMonths),
        searchTimeCost: o.searchTimeCost == null ? undefined : num(o.searchTimeCost),
        notes: str(o.notes) || undefined,
      }));
      return compareOptions({
        savings: num(a.savings) || 0,
        monthlyExpenses: num(a.monthlyExpenses) || 0,
        monthlyIncome: a.monthlyIncome == null ? undefined : num(a.monthlyIncome),
        currency: str(a.currency) || undefined,
      }, options);
    },
  },
  {
    ...definitions['listing.draft_from_resume'],
    run: async (_ctx, a) => draftListingFromResume(requireResume(a.resumeText), normalizeSeeking(a.seeking ?? 'both')),
  },
  {
    ...definitions['listing.profile_blocks'],
    description: `Render one listing as paste-ready blocks for an external profile (${PROFILE_VENDORS.join(', ')}), respecting each vendor's headline and summary limits and flagging anything that had to be truncated. Pass the listing fields, or call listing.get_mine first. The value is not the copying — it is that all seven destinations keep saying the SAME thing, because a recruiter opens more than one.`,
    parameters: obj({
      vendor: S, headline: S, bio: S, skills: SA, seeking: S, workMode: S, targetRoles: SA,
    }, ['vendor']),
    run: async (_ctx, a) => {
      const vendor = str(a.vendor).toLowerCase() as ProfileVendor;
      if (!(PROFILE_VENDORS as readonly string[]).includes(vendor)) {
        throw new Error(`Unknown vendor "${str(a.vendor)}". Supported: ${PROFILE_VENDORS.join(', ')}.`);
      }
      return profileBlocks(toCareerListing(a), vendor);
    },
  },
  {
    ...definitions['listing.readiness'],
    run: async (_ctx, a) => listingReadiness(toCareerListing(a)),
  },
];
