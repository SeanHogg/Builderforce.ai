import { TenantPlan } from '../shared/types';
import type { PlanLimits } from './planLimitTable';

/**
 * The plan limits existing paid subscribers keep until their next renewal
 * (`tenants.limits_effective_from`). FROZEN: this table is a snapshot of the limits
 * in force before the zero-cost plan change, so editing `PLAN_LIMITS` never moves a
 * grandfathered subscriber. Only a deliberate change to the grandfathering policy
 * touches this file.
 *
 * Changed once since the freeze, 2026-12-16 (operator decision): the byte allowances moved from decimal to binary
 * bytes (1 GB = 1024^3) so every size renders through the one formatter (@builderforce/format-bytes). Grandfathered
 * allowances grow by about 5–7% and never shrink.
 *
 * Free is not here: it has no subscription, so there is nothing to grandfather.
 * The axes retired by the credit model (monthly token, image and video allowances,
 * sandbox runs) have no field in {@link PlanLimits}; their replacement is the AI-credit
 * wallet, which a grandfathered subscriber draws at the values below.
 */
export type GrandfatheredPlan = TenantPlan.PRO | TenantPlan.TEAMS;

const LEGACY_PRO: PlanLimits = Object.freeze({
  maxCreationSessions: 500,
  maxCreationSessionCollaborators: 25,
  maxCreationSessionTemplates: 100,
  maxCreationSessionHistory: 500,
  maxCreationDatasetRows: 50_000,
  maxCreationRealtimeEditors: 25,
  maxCreationArtifactBytes: 10 * 1024 * 1024 * 1024,
  maxAgentHosts: 3,
  maxProjects: -1,
  maxSeats: 1,
  tokenDailyLimit: 1_000_000,
  ingestionMonthlyBytes: 5 * 1024 * 1024 * 1024,
  errorEventsMonthly: 1_000_000,
  feedbackSubmissionsMonthly: 20_000,
  outboundFetchesMonthly: 50_000,
  cloudRunsMonthly: 2_000,
  maxConcurrentCloudRuns: 5,
  maxTokensPerRequest: 16_384,
  dataStorageBytesPerSeat: 1024 * 1024 * 1024,
  historyRetentionDays: 365,
  containerMinutesMonthlyPerSeat: 500,
  aiCreditsMonthlyPerSeat: 500,
  autoRequestsPer5Hours: 600,
  approvalWorkflows: true,
  fleetMesh: true,
  fullTelemetry: true,
  customAgentRoles: true,
  psychometricPersona: true,
  teamApprovalInbox: false,
  seatCostControls: false,
  voiceCloning: true,
  advancedInsights: true,
  evermindTraining: true,
  livePreview: true,
  removeBranding: true,
  serverVideoRender: true,
  sessionReplay: false,
  scheduledRuns: true,
});

const LEGACY_TEAMS: PlanLimits = Object.freeze({
  maxCreationSessions: -1,
  maxCreationSessionCollaborators: -1,
  maxCreationSessionTemplates: -1,
  maxCreationSessionHistory: 5_000,
  maxCreationDatasetRows: 1_000_000,
  maxCreationRealtimeEditors: 100,
  maxCreationArtifactBytes: -1,
  maxAgentHosts: -1,
  maxProjects: -1,
  maxSeats: -1,
  tokenDailyLimit: 5_000_000,
  ingestionMonthlyBytes: -1,
  errorEventsMonthly: -1,
  feedbackSubmissionsMonthly: -1,
  outboundFetchesMonthly: -1,
  cloudRunsMonthly: -1,
  maxConcurrentCloudRuns: 20,
  maxTokensPerRequest: 64_000,
  dataStorageBytesPerSeat: 1024 * 1024 * 1024,
  historyRetentionDays: 730,
  containerMinutesMonthlyPerSeat: 300,
  aiCreditsMonthlyPerSeat: 450,
  autoRequestsPer5Hours: 1500,
  approvalWorkflows: true,
  fleetMesh: true,
  fullTelemetry: true,
  customAgentRoles: true,
  psychometricPersona: true,
  teamApprovalInbox: true,
  seatCostControls: true,
  voiceCloning: true,
  advancedInsights: true,
  evermindTraining: true,
  livePreview: true,
  removeBranding: true,
  serverVideoRender: true,
  sessionReplay: false,
  scheduledRuns: true,
});

export const LEGACY_PLAN_LIMITS: Readonly<Record<GrandfatheredPlan, PlanLimits>> = Object.freeze({
  [TenantPlan.PRO]: LEGACY_PRO,
  [TenantPlan.TEAMS]: LEGACY_TEAMS,
});
