/**
 * Growth & marketing entities — owned by the **CMO** (PRD 20 §3.2, migration 0432).
 *
 * The largest domain in the roster, and the one PRD 19 §2 assembled from all
 * three products: hired.video's feed, boosts and creator content; BurnRateOS's
 * ad manager and journeys; Builderforce's campaigns and landing pages.
 *
 * `email_campaigns` carries the `kind` column §3.3 adjudicated — a nurture send,
 * a newsletter and a recruiter sequence blast are one shape with three kinds —
 * which is why one campaign entity appears here instead of three.
 */
import {
  abTestSegments,
  abTestVariants,
  abTests,
  activityFeed,
  adCampaigns,
  adInsights,
  adSets,
  ads,
  affiliateReferrals,
  announcementBanners,
  blogPosts,
  boostCheckouts,
  boosts,
  brandKits,
  contentAudiences,
  contentLocations,
  creatorYoutubeIngests,
  customerJourneys,
  embedWidgetLayout,
  emailCampaigns,
  employerBrandingPages,
  eventCategories,
  eventMatchmaking,
  eventRemindersSent,
  eventWaitlist,
  experiments,
  feedFeatures,
  feedPosts,
  followUpEnrollments,
  journeyTouchpoints,
  landingPageBlocks,
  landingPages,
  learnVideos,
  marketingContentItems,
  marketingEmails,
  marketingHeatmapPages,
  marketingHeatmapScreenshots,
  marketingLeads,
  marketingSessionPrompts,
  marketingSeoPages,
  nurtureFlows,
  pageEmbedVideos,
  podcastOutreach,
  promoProjects,
  referralEntries,
  replayExports,
  replayFunnelSteps,
  replayFunnels,
  replayPageCaptures,
  replayPrescriptions,
  replaySegments,
  replaySites,
  replaySmartEvents,
  siteReleases,
  siteSubscriptions,
  siteUserSessions,
  siteUsers,
  socialCampaignPosts,
  socialCampaigns,
  videos,
  waitlistEntries,
  websitePages,
  youtubeUploads,
} from '../../../infrastructure/database/schema/growth';
import {
  aiBriefCandidates,
  aiBriefDays,
  aiBriefItemSources,
  aiBriefSourceRuns,
} from '../../../infrastructure/database/schema/aiBrief';
import { defineDomainEntities, entity } from '../entityDefinition';

export const GROWTH_ENTITIES = defineDomainEntities('growth', [
  entity(emailCampaigns, { kind: 'campaign', registers: true }),
  entity(landingPages, { kind: 'landing_page', registers: true }),
  entity(blogPosts, { kind: 'blog_post', registers: true }),
  entity(marketingLeads, { kind: 'lead', registers: true }),
  entity(experiments, { kind: 'experiment', registers: true }),
  marketingEmails,
  nurtureFlows,
  followUpEnrollments,
  customerJourneys,
  journeyTouchpoints,
  // Restricted (HOST-G016): the same table carries the PLATFORM's `platform:` demand
  // rows (`marketing/featureInterest.ts`), which no tenant may create, edit, re-key,
  // delete or browse. Tenant waitlists are read and written only through the
  // waitlist service (`marketing/waitlist.ts`, `/growth-ops/waitlist/*`), which
  // excludes the platform namespace; nothing reads this table through the generic
  // entity surface.
  entity(waitlistEntries, { restricted: true }),
  referralEntries,
  podcastOutreach,
  adCampaigns,
  adSets,
  ads,
  boosts,
  abTests,
  abTestVariants,
  abTestSegments,
  landingPageBlocks,
  websitePages,
  marketingSeoPages,
  employerBrandingPages,
  announcementBanners,
  embedWidgetLayout,
  marketingHeatmapPages,
  brandKits,
  marketingContentItems,
  videos,
  learnVideos,
  pageEmbedVideos,
  creatorYoutubeIngests,
  contentAudiences,
  contentLocations,
  feedPosts,
  feedFeatures,
  eventCategories,
  eventWaitlist,
  eventMatchmaking,
  promoProjects,
  /** A campaign published to the workspace's own social accounts. Authored like
   *  any other campaign, so it is writable like any other campaign — the
   *  counters it also carries are stamped by the publish sweep, and `id`,
   *  tenancy and the timestamps are never writable anywhere. */
  socialCampaigns,
  /** Settled money — a boost is paid for before it runs (§5 step 3 narrowed both
   *  checkout tables to order satellites). */
  entity(boostCheckouts, { readOnly: true }),
  /** An affiliate referral is what the ledger pays a commission against. */
  entity(affiliateReferrals, { readOnly: true }),
  /** Observations and sends: captured by a sweep, not authored. */
  entity(activityFeed, { readOnly: true }),
  /** Delivery read back from the ad networks by the `ad-insights` sweep — restated by
   *  the networks themselves, so never writable from a seat surface. */
  entity(adInsights, { readOnly: true }),
  /** What went out, to which account, under which permalink. The same rule the
   *  email ledger keeps: editing a delivery record would rewrite what the world
   *  already saw, and the retry counter that bounds a requeue is only sound
   *  while the publisher is its single writer. */
  entity(socialCampaignPosts, { readOnly: true }),
  /** One resumable YouTube upload (migration 1095). Read-only to the generic
   *  layer for the same reason the delivery ledger is, and one more: the row IS
   *  the resume protocol. `bytes_sent` mirrors what Google acknowledged and
   *  `upload_url` is a live session URI — a generic PATCH over either would
   *  either re-send bytes YouTube already has or point the sweep at a session
   *  that never existed. The sweep is the single writer. */
  entity(youtubeUploads, { readOnly: true }),
  /** A published build, kept so a worse one can be rolled back. Written by the
   *  publish path; `project_sites.r2_prefix` is the pointer to the current one,
   *  so a hand-edited release row would point serving at a build nobody chose. */
  entity(siteReleases, { readOnly: true }),
  /** END USERS of a generated app — a separate identity space from `users`, and
   *  the reason it is read-only here: a generic PATCH over an identity table is
   *  an account takeover in the app the tenant shipped. Sign-up and sign-in own
   *  these rows; a seat surface reads them. */
  entity(siteUsers, { readOnly: true }),
  entity(siteUserSessions, { readOnly: true }),
  /** What an end user of a generated app is PAYING for. Read-only for the same
   *  reason `purchase_orders` is: a generic PATCH over a subscription row hands
   *  out paid access for free, and the billing webhook that moves `status` and
   *  `current_period_end` is only sound while it is the single writer. */
  entity(siteSubscriptions, { readOnly: true }),
  entity(marketingSessionPrompts, { readOnly: true }),
  entity(marketingHeatmapScreenshots, { readOnly: true }),
  entity(eventRemindersSent, { readOnly: true }),
  /** An Insights site (PRD 33 §3.2). Read-only to the generic layer: its key, origins
   *  and settings are written by `replaySiteAdmin`, which mints the `bfr_` key and
   *  invalidates the ingest resolution cache — a generic PATCH would do neither. */
  entity(replaySites, { readOnly: true }),
  /** Insights definitions keyed by site (no tenant column; they inherit the site's
   *  tenant through a cascading key), so the generic layer can neither list nor edit
   *  them. Their writers are the S4c/S4e/S4f services. */
  entity(replaySegments, { readOnly: true }),
  entity(replaySmartEvents, { readOnly: true }),
  entity(replayFunnels, { readOnly: true }),
  entity(replayFunnelSteps, { readOnly: true, order: 'ord' }),
  entity(replayPrescriptions, { readOnly: true }),
  entity(replayPageCaptures, { readOnly: true }),
  /** An MP4 export job (S4b). Read-only: its status moves only through the runner's
   *  capability-token callbacks in `replayVideoExport`, which also meter the units. */
  entity(replayExports, { readOnly: true }),
  /** The Daily AI Brief's global working state (no tenant column, so the generic layer can neither list nor edit
   *  it). Each has a single writer in `infrastructure/aiBrief/`: the day lease and its backoff, the pending
   *  candidates, the per-source read log and the per-item source pairs. A hand edit of any would be a false
   *  statement about what the pipeline did. */
  entity(aiBriefDays, { readOnly: true }),
  entity(aiBriefCandidates, { readOnly: true }),
  entity(aiBriefSourceRuns, { readOnly: true, order: 'fetched_at' }),
  entity(aiBriefItemSources, { readOnly: true, order: 'first_seen_at' }),
]);
