/**
 * The free Diagnostics & Tools registry. Each entry is data + a pure
 * compute/score function. Add a tool here and it is instantly listable,
 * runnable (public compute), and savable (account) with no new page — the
 * generic runner renders it. See toolTypes.ts for the contract.
 */
import type { Tool } from './toolTypes.js';
import { CAREER_TOOLS } from './careerTools.js';
import { STARTUP_FINANCE_TOOLS } from './startupFinanceTools.js';
import { tierName, doraQuickCheck } from './dora.js';
import { aiCostEstimatorPricePerMTok, aiCostEstimator, techDebtEstimator, buildBuyAgent } from './estimators.js';
import { cobitGovernance, deliveryRisk, incidentReadiness, securityPosture } from './governance.js';
import { agenticMaturity, aiDevMaturity, ticketRoleCoverage } from './maturity.js';
export { tierName, aiCostEstimatorPricePerMTok, agenticMaturity };

// ─────────────────────────────────────────────────────────────────────────────

export const TOOLS: Tool[] = [
  agenticMaturity,
  ticketRoleCoverage,
  aiDevMaturity,
  doraQuickCheck,
  aiCostEstimator,
  cobitGovernance,
  deliveryRisk,
  incidentReadiness,
  securityPosture,
  techDebtEstimator,
  buildBuyAgent,
  // The career analyzers ported from hired.video. Adapters only — every reading
  // is an `application/career` function the recruiter/hr agents already call.
  ...CAREER_TOOLS,
  // The founder's free finance calculators ported from BurnRateOS (PRD 19 B1):
  // runway, burn, break-even, churn and pricing. The runway one runs the same
  // contract formula the Finance seat prints.
  ...STARTUP_FINANCE_TOOLS,
];

export function getTool(id: string): Tool | undefined {
  return TOOLS.find((t) => t.id === id);
}
