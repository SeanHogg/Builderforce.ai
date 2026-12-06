import { TenantPlan } from '../shared/types';

/**
 * Hard limits enforced per plan.
 *
 * These are the authoritative values — reference them everywhere limits are
 * checked (API guards, quota warnings, frontend display). Do not duplicate
 * these numbers inline.
 *
 * This module is DATA only: the shape ({@link PlanLimits}) and one row per plan
 * ({@link PLAN_LIMITS}). Resolving a tenant's effective limit lives in
 * `limitResolver.ts`; the logged-out guest allowances live in `guestLimits.ts`.
 */
export interface PlanLimits {
  /** Active + archived durable Creation Sessions; -1 = unlimited. */
  maxCreationSessions: number;
  /** Members (including owner) allowed in one Creation Session. */
  maxCreationSessionCollaborators: number;
  /** Private/tenant reusable Creation Session templates. */
  maxCreationSessionTemplates: number;
  /** Retained revision snapshots per Creation Session. */
  maxCreationSessionHistory: number;
  /** Rows a Canvas Dataset may profile/process in one request. */
  maxCreationDatasetRows: number;
  /** Simultaneously present editors/runners/owners in a Creation Session. */
  maxCreationRealtimeEditors: number;
  /** Stored artifact bytes attributable to one Creation Session. */
  maxCreationArtifactBytes: number;
  /** Maximum number of registered AgentHosts (0 = blocked, -1 = unlimited) */
  maxAgentHosts: number;
  /** Maximum number of projects */
  maxProjects: number;
  /** Maximum number of active seats (team members); -1 = unlimited */
  maxSeats: number;
  /** Token budget per calendar day (input + output combined). CHAT/text only —
   *  image generation is metered separately against {@link imageCreditsDailyLimit}
   *  so heavy image use can't starve the text budget (and vice-versa). */
  tokenDailyLimit: number;
  /**
   * Monthly AI-token allowance surfaced by the sidebar consumption meter
   * (`GET /api/consumption`). This is the "50K free / mo"-style number every
   * member sees; -1 = unlimited. The daily limit ({@link tokenDailyLimit}) is the
   * burst guard; this is the headline monthly quota the meter fills against.
   */
  tokenMonthlyLimit: number;
  /**
   * Monthly data-ingestion allowance in BYTES, surfaced by the consumption meter
   * as its second meter ("Data ingestion"); -1 = unlimited. Meters data PROCESSED
   * through system integrations (repo content imports) — the real cost driver of
   * "link 100 repos" — so free-vs-paid caps processing volume, NOT object count
   * or visibility. Filled against the ingestion ledger (ingestion_usage_log).
   */
  ingestionMonthlyBytes: number;
  /**
   * Monthly error-event allowance (COUNT of ingested error events), surfaced by the
   * consumption meter as "Error events"; -1 = unlimited. Meters the Quality pillar's
   * inbound volume (SDK / OTLP / Sentry-PostHog-LogRocket webhooks) so free-vs-paid
   * caps high-cardinality telemetry. Filled against error_events
   * (application/quality/errorEventsLedger.ts).
   */
  errorEventsMonthly: number;
  /**
   * Monthly product-feedback allowance (COUNT of accepted feedback submissions),
   * surfaced by the consumption meter as "Feedback"; -1 = unlimited. Meters the
   * Feedback pillar's inbound volume across EVERY channel — the embeddable
   * snippet, the in-app panel and the Sentry/PostHog provider webhooks — because
   * each accepted request can open a backlog ticket, which costs storage, board
   * space and a human's triage attention. The per-collector rolling-24h
   * `daily_limit` is an ABUSE ceiling on one key; this is the plan-scoped,
   * month-to-date quota. Filled against feedback_submissions
   * (application/feedback/feedbackLedger.ts).
   */
  feedbackSubmissionsMonthly: number;
  /**
   * Monthly outbound-fetch allowance (COUNT of Brain `/fetch-url` requests that
   * hit the wire), surfaced by the consumption meter as "Outbound fetches"; -1 =
   * unlimited. Meters the arbitrary-URL GET proxy so free-vs-paid caps sustained
   * outbound volume (the per-tenant rate limit caps burst). Filled against
   * outbound_fetch_log (application/web/outboundFetchLedger.ts).
   */
  outboundFetchesMonthly: number;
  /**
   * Monthly cloud-agent RUN allowance (COUNT of distinct cloud executions),
   * surfaced by the consumption meter as "Cloud runs"; -1 = unlimited. This is the
   * platform-COMPUTE meter: a cloud run executes on our infra even when the tenant
   * brings their own model (BYO tokens are $0 to us but the orchestration isn't),
   * so free-vs-paid caps cloud usage independently of token volume. On-prem / VSIX
   * runs execute on the user's machine and never consume this. Filled by counting
   * distinct `execution_id` on cloud-surface usage rows
   * (application/runtime/cloudRunLedger.ts).
   */
  cloudRunsMonthly: number;
  /**
   * Cloud-agent runs one tenant may have LIVE at once (pending / submitted / running);
   * -1 = unlimited. A burst guard on human dispatch, independent of the monthly
   * {@link cloudRunsMonthly} allowance: it stops a double-click, a script or a runaway
   * client from fanning out dozens of simultaneous billable runs.
   */
  maxConcurrentCloudRuns: number;
  /**
   * Monthly Stage Sandbox allowance (COUNT of dispatched disposable-container
   * runs), surfaced by the consumption meter as "Sandbox runs"; -1 = unlimited.
   * A run is dispatched at most once per Stage press per unique build (the
   * payload hash dedupes re-stages of an unchanged board), and only for
   * `runtime`/`media` listings — the two harnesses a container can drive.
   * Below `cloudRunsMonthly` on purpose: a container-second is dearer than an
   * LLM turn, and a Stage press is a check, not a product. Filled by counting
   * dispatched rows in `stage_sandbox_runs`
   * (application/marketplace/stageSandboxLedger.ts).
   */
  stageSandboxRunsMonthly: number;
  /** Image-generation credits per calendar day (1 credit = 1 returned image);
   *  -1 = unlimited. Independent of the text token budget. */
  imageCreditsDailyLimit: number;
  /** Seconds of generated video per UTC day; -1 = unlimited. Its own budget,
   *  like images: a cloud clip is paid per second at the vendor, so the unit the
   *  tenant spends is the unit we pay for. Free gets a taste (a few 5s clips on
   *  the cheapest model), paid plans get real headroom on better models. */
  videoSecondsDailyLimit: number;
  /**
   * Upper bound on a single request's `max_tokens` (output cap). Guards against
   * a misconfigured client requesting a huge generation that bills a full
   * 128K-token output in one shot. Requests above this are clamped down, not
   * rejected. -1 = no cap.
   */
  maxTokensPerRequest: number;
  /**
   * Tenant-data storage allowance in BYTES per seat (the sum of the registry in
   * `application/storage/tenantStorageRegistry.ts`); the tenant's cap is this x its
   * seats (see `resolveDataStorageBytes`). -1 = unlimited. Append-only writers are
   * refused with 402 `storage_cap_reached` at the cap.
   */
  dataStorageBytesPerSeat: number;
  /**
   * How long tenant history (`brain_chat_messages`, `creation_session_events`,
   * `replay_recordings`) is kept, in days. Read per tenant by `retentionPurge`.
   */
  historyRetentionDays: number;
  /** Container minutes per seat per month (consumed by the container-minutes meter). */
  containerMinutesMonthlyPerSeat: number;
  /** AI credits per seat per month (consumed by the credit ledger). */
  aiCreditsMonthlyPerSeat: number;
  /** Whether approval workflow gates are available */
  approvalWorkflows: boolean;
  /** Whether fleet mesh (agentHost-to-agentHost routing) is available */
  fleetMesh: boolean;
  /** Whether full telemetry + audit trail is available */
  fullTelemetry: boolean;
  /** Whether custom agent roles (.builderforce/agents/) are synced from Builderforce */
  customAgentRoles: boolean;
  /**
   * Whether personas can carry a psychometric profile (trait-vector personality
   * that changes how the agent reasons/executes). Pro feature.
   */
  psychometricPersona: boolean;
  /** Whether the shared team approval inbox is available */
  teamApprovalInbox: boolean;
  /** Whether per-seat cost controls are available */
  seatCostControls: boolean;
  /**
   * Whether voice cloning (enrol a cloned voice + synthesize with it) is available.
   * Any paid plan. Gated at the create/enrol path in studioVoiceCloneRoutes via the
   * shared feature gate.
   */
  voiceCloning: boolean;
  /** Whether the premium exec insight lenses (forecasting/anomalies + the
   *  CTO/CFO/PMO analytical lenses) are available. Any paid plan. */
  advancedInsights: boolean;
  /**
   * Whether the workspace may teach and run its OWN model — the `evermind` canvas kind
   * and the adapter studio behind it. Any paid plan.
   *
   * It is the first CANVAS OBJECT gated by a plan feature, and it exists because the
   * registry had already marked it as needing an entitlement and nothing asked: the
   * `capability` field was stamped onto six kinds, read by one function, and that
   * function was called by nothing but its own unit test. See
   * `CANVAS_CAPABILITY_FEATURES` below for the map the palette now resolves through.
   */
  evermindTraining: boolean;
  /**
   * Whether a run may hold a LIVE container preview — a dev server started inside the
   * run's container and served through the public preview ingress, so a phone can load
   * the work in progress by scanning a QR.
   *
   * Paid because it is the platform's most expensive consumption shape: unlike a run,
   * which starts, works and exits, a preview PINS a container instance open for as long
   * as an editor tab is open, against a fixed `max_instances` budget
   * (`application/runtime/previewSessions.ts` holds the numbers and the reasoning). Any
   * paid plan — the capacity guard, not the plan tier, is what bounds the spend.
   */
  livePreview: boolean;
  /**
   * Whether the tenant's published sites are served WITHOUT the "Made with
   * Builderforce.ai" badge. Free sites carry it: the badge on live public sites is
   * the free tier's contribution to growth (the Framer/Webflow model), and dropping
   * it is one of the reasons to upgrade. See `application/ide/siteAttribution.ts`.
   */
  removeBranding: boolean;
  /**
   * Whether a movie can be rendered on the SERVER (the ffmpeg render container),
   * so the tab can close while it renders. Every plan can export in the browser;
   * the offline render is a paid convenience. See `presentation/routes/videoRoutes.ts`.
   */
  serverVideoRender: boolean;
  /**
   * Insights — session replay, heatmaps, live visitors (PRD 33). FALSE on every plan:
   * this is a marketplace CAPABILITY, not a plan tier. A workspace gets it by holding
   * a live licence for the `session-replay` capability listing (`CAPABILITY_FEATURES`
   * in `capabilityFeatures.ts`, read by `heldCapabilityFeatures`). Recording volume is
   * metered separately (5,000 free a month, then prepaid packs — D4).
   */
  sessionReplay: boolean;
}

export const PLAN_LIMITS: Record<TenantPlan, PlanLimits> = {
  [TenantPlan.FREE]: {
    maxCreationSessions: 10,
    maxCreationSessionCollaborators: 3,
    maxCreationSessionTemplates: 3,
    maxCreationSessionHistory: 50,
    maxCreationDatasetRows: 500,
    maxCreationRealtimeEditors: 3,
    maxCreationArtifactBytes: 100_000_000,
    maxAgentHosts: 1,
    maxProjects: 5,
    maxSeats: 1,
    tokenDailyLimit: 10_000,
    tokenMonthlyLimit: 50_000,
    ingestionMonthlyBytes: 50_000_000, // 50 MB/mo — a handful of repo imports
    errorEventsMonthly: 10_000, // 10K error events/mo
    feedbackSubmissionsMonthly: 200, // 200 requests/mo — a real pilot, not a firehose
    outboundFetchesMonthly: 500, // 500 Brain URL fetches/mo
    cloudRunsMonthly: 25, // 25 cloud-agent runs/mo — enough to try it, then upgrade
    maxConcurrentCloudRuns: 2,
    stageSandboxRunsMonthly: 15, // 15 sandbox runs/mo
    imageCreditsDailyLimit: 10,
    videoSecondsDailyLimit: 15,
    maxTokensPerRequest: 4_096,
    dataStorageBytesPerSeat: 50_000_000,
    historyRetentionDays: 90,
    containerMinutesMonthlyPerSeat: 0,
    aiCreditsMonthlyPerSeat: 0,
    approvalWorkflows: false,
    fleetMesh: false,
    fullTelemetry: false,
    customAgentRoles: false,
    psychometricPersona: false,
    teamApprovalInbox: false,
    seatCostControls: false,
    voiceCloning: false,
    advancedInsights: false,
    evermindTraining: false,
    livePreview: false,
    removeBranding: false,
    serverVideoRender: false,
    sessionReplay: false,
  },
  [TenantPlan.PRO]: {
    maxCreationSessions: 500,
    maxCreationSessionCollaborators: 25,
    maxCreationSessionTemplates: 100,
    maxCreationSessionHistory: 500,
    maxCreationDatasetRows: 50_000,
    maxCreationRealtimeEditors: 25,
    maxCreationArtifactBytes: 10_000_000_000,
    maxAgentHosts: 3,
    maxProjects: -1,
    maxSeats: 1,
    tokenDailyLimit: 1_000_000,
    tokenMonthlyLimit: 5_000_000,
    ingestionMonthlyBytes: 5_000_000_000, // 5 GB/mo
    errorEventsMonthly: 1_000_000, // 1M error events/mo
    feedbackSubmissionsMonthly: 20_000, // 20K requests/mo
    outboundFetchesMonthly: 50_000, // 50K Brain URL fetches/mo
    cloudRunsMonthly: 2_000, // 2K cloud-agent runs/mo
    maxConcurrentCloudRuns: 5,
    stageSandboxRunsMonthly: 500, // 500 sandbox runs/mo
    imageCreditsDailyLimit: 1_000,
    videoSecondsDailyLimit: 120,
    maxTokensPerRequest: 16_384,
    dataStorageBytesPerSeat: 1_000_000_000,
    historyRetentionDays: 365,
    containerMinutesMonthlyPerSeat: 500,
    aiCreditsMonthlyPerSeat: 500,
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
  },
  [TenantPlan.TEAMS]: {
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
    tokenMonthlyLimit: -1,
    ingestionMonthlyBytes: -1, // unlimited
    errorEventsMonthly: -1, // unlimited
    feedbackSubmissionsMonthly: -1, // unlimited
    outboundFetchesMonthly: -1, // unlimited
    cloudRunsMonthly: -1, // unlimited
    maxConcurrentCloudRuns: 20,
    stageSandboxRunsMonthly: -1, // unlimited
    imageCreditsDailyLimit: 5_000,
    videoSecondsDailyLimit: 600,
    maxTokensPerRequest: 64_000,
    dataStorageBytesPerSeat: 1_000_000_000,
    historyRetentionDays: 730,
    containerMinutesMonthlyPerSeat: 300,
    aiCreditsMonthlyPerSeat: 450,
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
  },
};

/** Returns the limits for the tenant's effective plan. */
export function getLimits(plan: TenantPlan): PlanLimits {
  return PLAN_LIMITS[plan];
}
