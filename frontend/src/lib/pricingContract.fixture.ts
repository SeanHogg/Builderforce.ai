import type { PricingContract, PricingContractPlan } from './pricingContract';

/**
 * A `GET /api/pricing` document for tests. The numbers are deliberately NOT the
 * real plan numbers: a test that passes only because it types today's limits would
 * fail the moment a plan changes, which is the exact coupling the contract removes.
 */
function plan(
  tier: PricingContractPlan['tier'],
  prices: PricingContractPlan['prices'],
  numbers: Record<string, number>,
  flags: Record<string, boolean>,
): PricingContractPlan {
  return {
    tier,
    prices,
    limits: [
      ...Object.entries(numbers).map(([key, value]) => ({ key, value, unit: 'count' })),
      ...Object.entries(flags).map(([key, value]) => ({ key, value, unit: 'flag' })),
    ],
  };
}

const MiB = 1024 * 1024;
const GiB = 1024 * MiB;

// regression: one byte format everywhere (2026-12-16). Storage is binary, as the plan table stores it.
export const FIXTURE_NUMBERS = {
  free: { credits: 0, containers: 0, storageBytes: 12 * MiB, retentionDays: 11, cloudRuns: 7, autoPer5h: 31 },
  pro: { credits: 777, containers: 123, storageBytes: 3 * GiB, retentionDays: 222, cloudRuns: 4444, autoPer5h: 91 },
  teams: { credits: 333, containers: 66, storageBytes: 5 * GiB, retentionDays: 999, cloudRuns: -1, autoPer5h: 191 },
} as const;

export const FIXTURE_CREDIT_EXAMPLES = { imageCredits: 9, videoSecondCredits: 11, typicalChatTurnCredits: 2 } as const;

const numbersFor = (n: (typeof FIXTURE_NUMBERS)[keyof typeof FIXTURE_NUMBERS]): Record<string, number> => ({
  aiCreditsMonthlyPerSeat: n.credits,
  containerMinutesMonthlyPerSeat: n.containers,
  dataStorageBytesPerSeat: n.storageBytes,
  historyRetentionDays: n.retentionDays,
  cloudRunsMonthly: n.cloudRuns,
  autoRequestsPer5Hours: n.autoPer5h,
});

export function pricingContractFixture(): PricingContract {
  return {
    effectiveFrom: '2026-01-01',
    creditExamples: FIXTURE_CREDIT_EXAMPLES,
    plans: [
      plan('free', { monthlyCents: 0, yearlyCents: 0, perSeat: false, minimumSeats: 1 }, numbersFor(FIXTURE_NUMBERS.free), { approvalWorkflows: false, teamApprovalInbox: false }),
      plan('pro', { monthlyCents: 1717, yearlyCents: 14141, perSeat: false, minimumSeats: 1 }, numbersFor(FIXTURE_NUMBERS.pro), { approvalWorkflows: true, teamApprovalInbox: false }),
      plan('teams', { monthlyCents: 1313, yearlyCents: 12121, perSeat: true, minimumSeats: 4 }, numbersFor(FIXTURE_NUMBERS.teams), { approvalWorkflows: true, teamApprovalInbox: true }),
    ],
  };
}
