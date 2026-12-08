/**
 * CONNECTED SOCIAL ACCOUNTS, PAID ADVERTISING and MEASUREMENT built-in tools.
 *
 * The same read/write split as email (`mailboxTools.ts`), drawn in the same place. Reading a
 * feed and drafting a campaign are safe to do speculatively; `social.publish` and
 * `social_campaign.publish` speak in public as the brand and cannot be taken back, so they are
 * absent from CLOUD_AGENT_PLATFORM_TOOLS and go through the manager-gated route rather than
 * calling the service directly.
 *
 * Publishing is deliberately NOT a `connectors.call` on the X or LinkedIn manifest: that would
 * leave every caller to know each network's own posting shape, and would skip the campaign
 * ledger that makes a post idempotent and reportable.
 *
 * Paid ads are the sharper case: `ads.create_campaign`, `ads.update_campaign` and `ads.sync` all
 * move money or the ledger money is judged by. A wrong budget is worse than a wrong post — a post
 * can be deleted, while a campaign keeps spending until somebody notices. The same rule holds one
 * level down (ad sets, where most networks keep the daily budget; ads), and the targeting
 * vocabulary is ONE (`adTargeting.ts`) so an agent says the same words the canvas form does.
 *
 * Measurement is entirely read-only, so all of it is safe for an autonomous run: it is the half of
 * a campaign the paying network cannot report — an ad platform knows what it charged, only these
 * know whether anything came of it.
 */

import { argPatch, patchNum, patchStr, queryPath } from '../builtinToolPatch';
import { replayRoute, type BuiltinTool } from '../builtinToolContext';
import { idArg } from '../builtinToolIds';
import { B, N, num, obj, S, str } from '../builtinToolSchema';

/** The account-addressing fields every ads write may carry (`connectionId`, or `network` when there is one). */
const ACCOUNT = { connectionId: patchStr, network: patchStr } as const;
/** `launch: true` is the only value that starts spending; anything else leaves the record PAUSED. */
const launchFlag = (a: Record<string, unknown>) => (a.launch === true ? { launch: true } : {});

export const SOCIAL_ADS_TOOLS: BuiltinTool[] = [
  // ---- CONNECTED SOCIAL ACCOUNTS + SOCIAL CAMPAIGNS ------------------------
  {
    tool: 'social.list_accounts', mutates: false,
    description: 'List the social accounts connected to this workspace (X, LinkedIn, Facebook Pages, Instagram, TikTok, YouTube, Reddit, Pinterest, Threads, Bluesky, Google Business Profile) with the network, the connection name, whether it is `ready` to publish, and `missingFields` naming anything still needed (a Page id, an author URN, an Instagram account id). Call this FIRST when asked to read a feed or post to "our socials" — it is what tells you which accounts exist and whether you must ask. `publishMode` says what each network accepts: `text` posts anything, `media` REFUSES a text-only post (Instagram, TikTok, Pinterest, YouTube), and `none` is read-and-measure only. YouTube posts go out as a campaign: the video is uploaded in the background and the post shows its upload progress until it is published.',
    parameters: obj({}),
    run: async (ctx) => {
      if (!ctx.env) throw new Error('reading social accounts needs the platform environment');
      const { listSocialAccounts } = await import('../../social/socialService');
      return { accounts: await listSocialAccounts(ctx.db, ctx.env, ctx.tenantId) };
    },
  },
  {
    tool: 'social.read_feed', mutates: false,
    description: 'READ the workspace\'s own recent social posts, merged newest-first across every connected account, with engagement (likes, comments, shares, views) and a permalink each. Use it to answer "how are our posts doing", to find the best-performing message before writing more, or to check whether something already went out. Narrow with `networks` (comma list such as "x,linkedin"), `accounts` (connection ids) or `q` (free text). Per-account failures come back in `errors` rather than blanking the feed — an account listed there needs reconnecting.',
    parameters: obj({ networks: S, accounts: S, q: S, limit: N }, []),
    run: async (ctx, a) => {
      if (!ctx.env) throw new Error('reading a social feed needs the platform environment');
      const { readSocialFeed, socialFeedQueryFrom } = await import('../../social/socialService');
      // The SAME parser the REST route uses — a second copy is how "networks=x" comes
      // to mean one thing on the canvas and another to an agent.
      const query = socialFeedQueryFrom({
        networks: a.networks != null ? str(a.networks) : null,
        accounts: a.accounts != null ? str(a.accounts) : null,
        q: a.q != null ? str(a.q) : null,
        limit: a.limit != null ? num(a.limit) : null,
      });
      return readSocialFeed(ctx.db, ctx.env, ctx.tenantId, query, 'agent');
    },
  },
  {
    tool: 'social.publish', mutates: true,
    description: 'Publish ONE post to ONE connected social account. THIS IS PUBLIC AND CANNOT BE UNDONE — confirm with the user before calling it, and never call it to "test". Name the account with `connectionId`, or with `network` when the workspace has exactly one account on that network. Instagram and TikTok require `mediaUrls` (public https URLs they fetch themselves); the others accept text alone. To post the same announcement everywhere, build a social campaign instead so the per-account ledger and idempotency apply.',
    parameters: obj({ text: S, connectionId: S, network: S, linkUrl: S, mediaUrls: { type: 'array', items: { type: 'string' } } }, ['text']),
    run: (ctx, a) => replayRoute(ctx, 'POST', '/api/social/publish', {
      text: str(a.text),
      ...argPatch(a, { ...ACCOUNT, linkUrl: patchStr }),
      ...(Array.isArray(a.mediaUrls) ? { mediaUrls: a.mediaUrls.map(String) } : {}),
    }),
  },
  {
    tool: 'social_campaign.create', mutates: true,
    description: 'Draft a social campaign — one announcement, published to every connected account. Creating it does NOT publish it; the draft is reviewable and editable until social_campaign.publish. Omit `connectionIds` to target every ready account. Use `variants` for per-network copy ({"x":"280 characters","linkedin":"a paragraph"}) — an absent network falls back to `body`, so only write a variant where the wording should actually differ. Pass `scheduledAt` (ISO) to publish later. The returned campaign carries `blockers` naming anything that would stop it.',
    parameters: obj({
      name: S, body: S, linkUrl: S, scheduledAt: S, projectId: N,
      mediaUrls: { type: 'array', items: { type: 'string' } },
      connectionIds: { type: 'array', items: { type: 'string' } },
      variants: { type: 'object' },
    }, ['name', 'body']),
    run: (ctx, a) => replayRoute(ctx, 'POST', '/api/social/campaigns', {
      name: str(a.name),
      body: str(a.body),
      ...argPatch(a, { linkUrl: patchStr }),
      ...(Array.isArray(a.mediaUrls) ? { mediaUrls: a.mediaUrls.map(String) } : {}),
      ...(Array.isArray(a.connectionIds) ? { connectionIds: a.connectionIds.map(String) } : {}),
      ...(a.variants != null ? { variants: a.variants } : {}),
      ...(a.scheduledAt != null ? { scheduledAt: str(a.scheduledAt) } : {}),
      ...(a.projectId != null ? { projectId: idArg(a.projectId, 'projectId') } : {}),
    }),
  },
  {
    tool: 'social_campaign.publish', mutates: true,
    description: 'PUBLISH a social campaign to every account it targets. THIS IS PUBLIC AND CANNOT BE UNDONE — confirm with the user first. Each account is published at most once, so a retry is safe; a campaign with more targets than one batch finishes on the background sweep. Networks that need media and have none are SKIPPED rather than failed. Returns what published, what failed, and each post\'s permalink.',
    parameters: obj({ campaignId: N }, ['campaignId']),
    run: (ctx, a) => replayRoute(ctx, 'POST', `/api/social/campaigns/${idArg(a.campaignId, 'campaignId')}/publish`),
  },
  {
    tool: 'social_campaign.list', mutates: false,
    description: 'List this workspace\'s social campaigns with their status, per-account posts and permalinks. The counters are maintained by the publisher, so they are what actually went out rather than what was intended.',
    parameters: obj({ projectId: N }, []),
    run: (ctx, a) => replayRoute(ctx, 'GET', a.projectId != null ? `/api/social/campaigns?projectId=${idArg(a.projectId, 'projectId')}` : '/api/social/campaigns'),
  },

  // ---- PAID ADVERTISING -----------------------------------------------------
  {
    tool: 'ads.list_accounts', mutates: false,
    description: 'List the ad accounts connected to this workspace (Google Ads, Meta, LinkedIn, TikTok, X, Reddit, Pinterest, Snapchat) with the network, whether it is `ready` to spend, `missingFields` naming anything still needed (an ad account id, a customer id), and `objectives` listing what that network can actually buy. Call this FIRST when asked about paid media — it is what tells you which accounts exist and whether you must ask which one.',
    parameters: obj({}),
    run: async (ctx) => {
      if (!ctx.env) throw new Error('reading ad accounts needs the platform environment');
      const { listAdAccounts } = await import('../../advertising/adsService');
      return { accounts: await listAdAccounts(ctx.db, ctx.env, ctx.tenantId) };
    },
  },
  {
    tool: 'ads.list_campaigns', mutates: false,
    description: 'READ what is actually running right now, live from every connected ad network, with each campaign\'s status, objective, daily and total budget (in cents of the account currency) and schedule. This is the truth from the networks, as opposed to what our ledger last recorded — use it before changing anything. Narrow with `networks` (comma list such as "meta,google") or `accounts` (connection ids). Per-account failures come back in `errors` rather than blanking the list; an account listed there needs reconnecting.',
    parameters: obj({ networks: S, accounts: S }, []),
    run: async (ctx, a) => {
      if (!ctx.env) throw new Error('reading ad campaigns needs the platform environment');
      const { readAdCampaigns, adCampaignQueryFrom } = await import('../../advertising/adsService');
      // The SAME parser the REST route uses — a second copy is how "networks=meta"
      // comes to mean one thing on the canvas and another to an agent.
      const query = adCampaignQueryFrom({
        networks: a.networks != null ? str(a.networks) : null,
        accounts: a.accounts != null ? str(a.accounts) : null,
      });
      return readAdCampaigns(ctx.db, ctx.env, ctx.tenantId, query, 'agent');
    },
  },
  {
    tool: 'ads.insights', mutates: false,
    description: 'READ the daily paid-media ledger — spend, impressions, clicks and conversions per campaign per day — plus totals with cost-per-click, cost-per-conversion and click-through rate derived from them. Money is in CENTS of the account currency. This reads our own stored ledger rather than the networks, so it is fast and still answers when a grant has expired; `ads.sync` is what refreshes it. Defaults to the last 28 days; narrow with `since`/`until` (YYYY-MM-DD) or `networks`.',
    parameters: obj({ since: S, until: S, networks: S }, []),
    run: (ctx, a) => replayRoute(ctx, 'GET', queryPath('/api/ads/insights', a, { since: patchStr, until: patchStr, networks: patchStr })),
  },
  {
    tool: 'ads.create_campaign', mutates: true,
    description: 'Create a paid campaign on ONE ad network. THIS SPENDS REAL MONEY — confirm the network, the objective and the budget with the user before calling it, and never call it to "test". It is created PAUSED unless you pass `launch: true`, so writing it down is not the same act as starting to spend. Budgets are decimals in the account currency (`dailyBudget: 50` is fifty dollars), and one of dailyBudget or totalBudget is required. `objective` must be one of awareness, traffic, engagement, leads, conversions, app_installs, video_views — call ads.list_accounts first to see which the target network supports, because it will refuse one it cannot serve.',
    parameters: obj({
      name: S, objective: S, connectionId: S, network: S,
      dailyBudget: N, totalBudget: N, startsAt: S, endsAt: S,
      launch: { type: 'boolean' },
    }, ['name', 'objective']),
    run: (ctx, a) => replayRoute(ctx, 'POST', '/api/ads/campaigns', {
      name: str(a.name),
      objective: str(a.objective),
      ...argPatch(a, { ...ACCOUNT, dailyBudget: patchNum, totalBudget: patchNum, startsAt: patchStr, endsAt: patchStr }),
      ...launchFlag(a),
    }),
  },
  {
    tool: 'ads.update_campaign', mutates: true,
    description: 'Change a live paid campaign — rename it, re-budget it, PAUSE it or resume it. THIS MOVES MONEY: setting `status: "active"` starts spending and changing a budget changes the rate. Pausing is the safe direction and is what to reach for when a campaign is underperforming or the user asks you to stop something. Identify the campaign by the network\'s own id (`externalId` from ads.list_campaigns) plus the account (`connectionId`, or `network` when the workspace has one account there). Budgets are decimals in the account currency.',
    parameters: obj({
      externalId: S, connectionId: S, network: S, name: S, status: S,
      dailyBudget: N, totalBudget: N,
    }, ['externalId']),
    run: (ctx, a) => replayRoute(ctx, 'PATCH', `/api/ads/campaigns/${encodeURIComponent(str(a.externalId))}`,
      argPatch(a, { ...ACCOUNT, name: patchStr, status: patchStr, dailyBudget: patchNum, totalBudget: patchNum })),
  },

  // ---- THE TWO LEVELS BENEATH A CAMPAIGN ------------------------------------
  {
    tool: 'ads.list_ad_sets', mutates: false,
    description: 'READ the ad sets on one ad account — the level BENEATH a campaign, where the audience and (on most networks) the daily budget live. Each comes back with its `targeting` in the shared vocabulary (countries, ageMin/ageMax, genders, interests, placements, devices), the network\'s own spec verbatim in `nativeTargeting` for audiences that vocabulary cannot name, plus status, bid and budget in CENTS. Pass `campaignId` (the network\'s own campaign id from ads.list_campaigns) for just one campaign\'s sets. Identify the account with `connectionId`, or `network` when the workspace has one account there.',
    parameters: obj({ connectionId: S, network: S, campaignId: S }, []),
    run: (ctx, a) => replayRoute(ctx, 'GET', queryPath('/api/ads/adsets', a, { ...ACCOUNT, campaignId: patchStr })),
  },
  {
    tool: 'ads.create_ad_set', mutates: true,
    description: 'Create an ad set under an existing campaign — this is how an AUDIENCE is named. THIS SPENDS REAL MONEY: on most networks the daily budget lives here, not on the campaign. Created PAUSED unless you pass `launch: true`. `objective` is the PARENT campaign\'s objective carried down (several networks declare it at this level) and must be one that network supports. `targeting` is an object using ONLY these keys: countries (ISO 3166-1 alpha-2, e.g. ["US","GB"]), ageMin, ageMax (whole numbers 13-65), genders (["male"] or ["female"] — omit for everyone), interests (phrases), placements (feed, search, stories, video, audience_network), devices (mobile, desktop, tablet). A dimension the network cannot place is REFUSED BY NAME rather than dropped, so read the refusal instead of retrying without it. Budgets and bids are decimals in the account currency.',
    parameters: obj({
      campaignId: S, name: S, objective: S, connectionId: S, network: S,
      targeting: { type: 'object' }, dailyBudget: N, bid: N,
      startsAt: S, endsAt: S, launch: B,
    }, ['campaignId', 'name', 'objective']),
    run: (ctx, a) => replayRoute(ctx, 'POST', '/api/ads/adsets', {
      campaignId: str(a.campaignId),
      name: str(a.name),
      objective: str(a.objective),
      ...argPatch(a, { ...ACCOUNT, dailyBudget: patchNum, bid: patchNum, startsAt: patchStr, endsAt: patchStr }),
      ...(a.targeting != null ? { targeting: a.targeting } : {}),
      ...launchFlag(a),
    }),
  },
  {
    tool: 'ads.update_ad_set', mutates: true,
    description: 'Change an ad set — rename it, re-budget it, RE-TARGET it, pause it or resume it. THIS MOVES MONEY: `status: "active"` starts spending, and the budget here is usually the one that governs. `targeting` REPLACES the whole spec rather than merging into it (every network replaces here), so send every dimension you still want — omitting one DROPS it and widens the audience. Identify the set by the network\'s own id (`externalId` from ads.list_ad_sets) plus the account.',
    parameters: obj({
      externalId: S, connectionId: S, network: S, name: S, status: S,
      targeting: { type: 'object' }, dailyBudget: N, bid: N,
    }, ['externalId']),
    run: (ctx, a) => replayRoute(ctx, 'PATCH', `/api/ads/adsets/${encodeURIComponent(str(a.externalId))}`, {
      ...argPatch(a, { ...ACCOUNT, name: patchStr, status: patchStr, dailyBudget: patchNum, bid: patchNum }),
      ...(a.targeting != null ? { targeting: a.targeting } : {}),
    }),
  },
  {
    tool: 'ads.list_ads', mutates: false,
    description: 'READ the ads — the creatives a person actually sees — on one ad account, optionally only those inside one ad set (`adSetId`, the network\'s own id from ads.list_ad_sets). Each comes back with its headline, body, call to action and the destination URL AS IT WENT LIVE, which is UTM-tagged and therefore not byte-for-byte what was submitted.',
    parameters: obj({ connectionId: S, network: S, adSetId: S }, []),
    run: (ctx, a) => replayRoute(ctx, 'GET', queryPath('/api/ads/ads', a, { ...ACCOUNT, adSetId: patchStr })),
  },
  {
    tool: 'ads.create_ad', mutates: true,
    description: 'Create one ad inside an ad set. THIS SPENDS REAL MONEY once launched; created PAUSED unless you pass `launch: true`. Do NOT tag `destinationUrl` yourself — utm_source, utm_medium, utm_campaign and utm_content are stamped server-side from the campaign\'s own stored tag before any network sees the URL, and the tag actually applied comes back as `utmCampaign`. A utm_* parameter you wrote deliberately is kept rather than overwritten. Networks that can only promote EXISTING content (Pinterest, X) need `creativeRef` — the id of the post or pin — instead of new copy; ads.list_accounts says which ones.',
    parameters: obj({
      adSetId: S, name: S, connectionId: S, network: S,
      headline: S, body: S, callToAction: S, destinationUrl: S, creativeRef: S, launch: B,
    }, ['adSetId', 'name']),
    run: (ctx, a) => replayRoute(ctx, 'POST', '/api/ads/ads', {
      adSetId: str(a.adSetId),
      name: str(a.name),
      ...argPatch(a, { ...ACCOUNT, headline: patchStr, body: patchStr, callToAction: patchStr, destinationUrl: patchStr, creativeRef: patchStr }),
      ...launchFlag(a),
    }),
  },
  {
    tool: 'ads.update_ad', mutates: true,
    description: 'Rename an ad, PAUSE it or resume it. THIS MOVES MONEY when resuming. Deliberately narrow: on every one of these networks a live ad\'s copy and destination are IMMUTABLE — a changed creative is re-reviewed, so it is a NEW ad (ads.create_ad), not an edit. Identify it by the network\'s own id (`externalId` from ads.list_ads) plus the account.',
    parameters: obj({ externalId: S, connectionId: S, network: S, name: S, status: S }, ['externalId']),
    run: (ctx, a) => replayRoute(ctx, 'PATCH', `/api/ads/ads/${encodeURIComponent(str(a.externalId))}`,
      argPatch(a, { ...ACCOUNT, name: patchStr, status: patchStr })),
  },
  {
    tool: 'ads.sync', mutates: true,
    description: 'Pull campaigns and daily delivery from every connected ad network into the workspace ledger now, instead of waiting for the scheduled sweep. Safe to repeat — each day is upserted, never appended, so spend cannot compound. Re-reads a trailing window because networks RESTATE history as conversions attribute late. Use it when the user says the numbers look stale, or right after a change you want reflected.',
    parameters: obj({}),
    run: (ctx) => replayRoute(ctx, 'POST', '/api/ads/sync'),
  },

  // ---- MEASUREMENT (site + product analytics) --------------------------------
  {
    tool: 'measurement.list_properties', mutates: false,
    description: 'List the analytics properties connected to this workspace (Google Analytics 4, Google Search Console, Plausible, PostHog) with whether each is `ready`, and — importantly — `measures` and `dimensions` naming what that platform can actually report. Search Console has no concept of a session and PostHog has no organic search position, so check this before promising a number that cannot exist.',
    parameters: obj({}),
    run: async (ctx) => {
      if (!ctx.env) throw new Error('reading analytics properties needs the platform environment');
      const { listAnalyticsProperties } = await import('../../analytics/analyticsService');
      return { properties: await listAnalyticsProperties(ctx.db, ctx.env, ctx.tenantId) };
    },
  },
  {
    tool: 'measurement.overview', mutates: false,
    description: 'READ site and product analytics over a window — totals plus a daily series, per connected property. Each property answers for ITSELF and the numbers are deliberately NOT summed across platforms: adding GA4 sessions to Plausible visits would describe nothing. A measure a platform does not report is ABSENT rather than zero, so a missing key means "cannot know", not "none". Defaults to the last 28 days (four whole weeks, so weekly seasonality does not read as a trend); pass `days`, or `since`/`until` as YYYY-MM-DD.',
    parameters: obj({ days: N, since: S, until: S, properties: S }, []),
    run: (ctx, a) => replayRoute(ctx, 'GET', queryPath('/api/measurement/overview', a, { days: patchNum, since: patchStr, until: patchStr, properties: patchStr })),
  },
  {
    tool: 'measurement.breakdown', mutates: false,
    description: 'READ one analytics property cut by a dimension: `channel` (the one attribution needs — it says whether paid spend produced any of these sessions), `campaign`, `page`, `query` (Search Console only) or `country`. Pair it with ads.insights to answer "did the spend work": ads.insights gives what was charged, this gives what arrived. Name the property with `property` (connection id) or `source` (ga4, search_console, plausible, posthog) when there is one of that kind. A platform that cannot serve the dimension says so and names the ones it can.',
    parameters: obj({ dimension: S, property: S, source: S, days: N, since: S, until: S, limit: N }, []),
    run: (ctx, a) => replayRoute(ctx, 'GET', queryPath(
      '/api/measurement/breakdown', a,
      { property: patchStr, source: patchStr, days: patchNum, since: patchStr, until: patchStr, limit: patchNum },
      { dimension: a.dimension != null ? str(a.dimension) : 'channel' },
    )),
  },
];
