import { named } from './named.js';
import { B, N, obj, S } from '../builtinToolSchema.js';

export const socialAdsTools = named({
  'social.list_accounts': {
    description: 'List the social accounts connected to this workspace (X, LinkedIn, Facebook Pages, Instagram, TikTok, YouTube, Reddit, Pinterest, Threads, Bluesky, Google Business Profile) with the network, the connection name, whether it is `ready` to publish, and `missingFields` naming anything still needed (a Page id, an author URN, an Instagram account id). Call this FIRST when asked to read a feed or post to "our socials" — it is what tells you which accounts exist and whether you must ask. `publishMode` says what each network accepts: `text` posts anything, `media` REFUSES a text-only post (Instagram, TikTok, Pinterest, YouTube), and `none` is read-and-measure only. YouTube posts go out as a campaign: the video is uploaded in the background and the post shows its upload progress until it is published.',
    parameters: obj({}),
    mutates: false,
  },
  'social.read_feed': {
    description: 'READ the workspace\'s own recent social posts, merged newest-first across every connected account, with engagement (likes, comments, shares, views) and a permalink each. Use it to answer "how are our posts doing", to find the best-performing message before writing more, or to check whether something already went out. Narrow with `networks` (comma list such as "x,linkedin"), `accounts` (connection ids) or `q` (free text). Per-account failures come back in `errors` rather than blanking the feed — an account listed there needs reconnecting.',
    parameters: obj({ networks: S, accounts: S, q: S, limit: N }, []),
    mutates: false,
  },
  'social.publish': {
    description: 'Publish ONE post to ONE connected social account. THIS IS PUBLIC AND CANNOT BE UNDONE — confirm with the user before calling it, and never call it to "test". Name the account with `connectionId`, or with `network` when the workspace has exactly one account on that network. Instagram and TikTok require `mediaUrls` (public https URLs they fetch themselves); the others accept text alone. To post the same announcement everywhere, build a social campaign instead so the per-account ledger and idempotency apply.',
    parameters: obj({ text: S, connectionId: S, network: S, linkUrl: S, mediaUrls: { type: 'array', items: { type: 'string' } } }, ['text']),
    mutates: true,
  },
  'social_campaign.create': {
    description: 'Draft a social campaign — one announcement, published to every connected account. Creating it does NOT publish it; the draft is reviewable and editable until social_campaign.publish. Omit `connectionIds` to target every ready account. Use `variants` for per-network copy ({"x":"280 characters","linkedin":"a paragraph"}) — an absent network falls back to `body`, so only write a variant where the wording should actually differ. Pass `scheduledAt` (ISO) to publish later. The returned campaign carries `blockers` naming anything that would stop it.',
    parameters: obj({
      name: S, body: S, linkUrl: S, scheduledAt: S, projectId: N,
      mediaUrls: { type: 'array', items: { type: 'string' } },
      connectionIds: { type: 'array', items: { type: 'string' } },
      variants: { type: 'object' },
    }, ['name', 'body']),
    mutates: true,
  },
  'social_campaign.publish': {
    description: 'PUBLISH a social campaign to every account it targets. THIS IS PUBLIC AND CANNOT BE UNDONE — confirm with the user first. Each account is published at most once, so a retry is safe; a campaign with more targets than one batch finishes on the background sweep. Networks that need media and have none are SKIPPED rather than failed. Returns what published, what failed, and each post\'s permalink.',
    parameters: obj({ campaignId: N }, ['campaignId']),
    mutates: true,
  },
  'social_campaign.list': {
    description: 'List this workspace\'s social campaigns with their status, per-account posts and permalinks. The counters are maintained by the publisher, so they are what actually went out rather than what was intended.',
    parameters: obj({ projectId: N }, []),
    mutates: false,
  },
  'ads.list_accounts': {
    description: 'List the ad accounts connected to this workspace (Google Ads, Meta, LinkedIn, TikTok, X, Reddit, Pinterest, Snapchat) with the network, whether it is `ready` to spend, `missingFields` naming anything still needed (an ad account id, a customer id), and `objectives` listing what that network can actually buy. Call this FIRST when asked about paid media — it is what tells you which accounts exist and whether you must ask which one.',
    parameters: obj({}),
    mutates: false,
  },
  'ads.list_campaigns': {
    description: 'READ what is actually running right now, live from every connected ad network, with each campaign\'s status, objective, daily and total budget (in cents of the account currency) and schedule. This is the truth from the networks, as opposed to what our ledger last recorded — use it before changing anything. Narrow with `networks` (comma list such as "meta,google") or `accounts` (connection ids). Per-account failures come back in `errors` rather than blanking the list; an account listed there needs reconnecting.',
    parameters: obj({ networks: S, accounts: S }, []),
    mutates: false,
  },
  'ads.insights': {
    description: 'READ the daily paid-media ledger — spend, impressions, clicks and conversions per campaign per day — plus totals with cost-per-click, cost-per-conversion and click-through rate derived from them. Money is in CENTS of the account currency. This reads our own stored ledger rather than the networks, so it is fast and still answers when a grant has expired; `ads.sync` is what refreshes it. Defaults to the last 28 days; narrow with `since`/`until` (YYYY-MM-DD) or `networks`.',
    parameters: obj({ since: S, until: S, networks: S }, []),
    mutates: false,
  },
  'ads.create_campaign': {
    description: 'Create a paid campaign on ONE ad network. THIS SPENDS REAL MONEY — confirm the network, the objective and the budget with the user before calling it, and never call it to "test". It is created PAUSED unless you pass `launch: true`, so writing it down is not the same act as starting to spend. Budgets are decimals in the account currency (`dailyBudget: 50` is fifty dollars), and one of dailyBudget or totalBudget is required. `objective` must be one of awareness, traffic, engagement, leads, conversions, app_installs, video_views — call ads.list_accounts first to see which the target network supports, because it will refuse one it cannot serve.',
    parameters: obj({
      name: S, objective: S, connectionId: S, network: S,
      dailyBudget: N, totalBudget: N, startsAt: S, endsAt: S,
      launch: { type: 'boolean' },
    }, ['name', 'objective']),
    mutates: true,
  },
  'ads.update_campaign': {
    description: 'Change a live paid campaign — rename it, re-budget it, PAUSE it or resume it. THIS MOVES MONEY: setting `status: "active"` starts spending and changing a budget changes the rate. Pausing is the safe direction and is what to reach for when a campaign is underperforming or the user asks you to stop something. Identify the campaign by the network\'s own id (`externalId` from ads.list_campaigns) plus the account (`connectionId`, or `network` when the workspace has one account there). Budgets are decimals in the account currency.',
    parameters: obj({
      externalId: S, connectionId: S, network: S, name: S, status: S,
      dailyBudget: N, totalBudget: N,
    }, ['externalId']),
    mutates: true,
  },
  'ads.list_ad_sets': {
    description: 'READ the ad sets on one ad account — the level BENEATH a campaign, where the audience and (on most networks) the daily budget live. Each comes back with its `targeting` in the shared vocabulary (countries, ageMin/ageMax, genders, interests, placements, devices), the network\'s own spec verbatim in `nativeTargeting` for audiences that vocabulary cannot name, plus status, bid and budget in CENTS. Pass `campaignId` (the network\'s own campaign id from ads.list_campaigns) for just one campaign\'s sets. Identify the account with `connectionId`, or `network` when the workspace has one account there.',
    parameters: obj({ connectionId: S, network: S, campaignId: S }, []),
    mutates: false,
  },
  'ads.create_ad_set': {
    description: 'Create an ad set under an existing campaign — this is how an AUDIENCE is named. THIS SPENDS REAL MONEY: on most networks the daily budget lives here, not on the campaign. Created PAUSED unless you pass `launch: true`. `objective` is the PARENT campaign\'s objective carried down (several networks declare it at this level) and must be one that network supports. `targeting` is an object using ONLY these keys: countries (ISO 3166-1 alpha-2, e.g. ["US","GB"]), ageMin, ageMax (whole numbers 13-65), genders (["male"] or ["female"] — omit for everyone), interests (phrases), placements (feed, search, stories, video, audience_network), devices (mobile, desktop, tablet). A dimension the network cannot place is REFUSED BY NAME rather than dropped, so read the refusal instead of retrying without it. Budgets and bids are decimals in the account currency.',
    parameters: obj({
      campaignId: S, name: S, objective: S, connectionId: S, network: S,
      targeting: { type: 'object' }, dailyBudget: N, bid: N,
      startsAt: S, endsAt: S, launch: B,
    }, ['campaignId', 'name', 'objective']),
    mutates: true,
  },
  'ads.update_ad_set': {
    description: 'Change an ad set — rename it, re-budget it, RE-TARGET it, pause it or resume it. THIS MOVES MONEY: `status: "active"` starts spending, and the budget here is usually the one that governs. `targeting` REPLACES the whole spec rather than merging into it (every network replaces here), so send every dimension you still want — omitting one DROPS it and widens the audience. Identify the set by the network\'s own id (`externalId` from ads.list_ad_sets) plus the account.',
    parameters: obj({
      externalId: S, connectionId: S, network: S, name: S, status: S,
      targeting: { type: 'object' }, dailyBudget: N, bid: N,
    }, ['externalId']),
    mutates: true,
  },
  'ads.list_ads': {
    description: 'READ the ads — the creatives a person actually sees — on one ad account, optionally only those inside one ad set (`adSetId`, the network\'s own id from ads.list_ad_sets). Each comes back with its headline, body, call to action and the destination URL AS IT WENT LIVE, which is UTM-tagged and therefore not byte-for-byte what was submitted.',
    parameters: obj({ connectionId: S, network: S, adSetId: S }, []),
    mutates: false,
  },
  'ads.create_ad': {
    description: 'Create one ad inside an ad set. THIS SPENDS REAL MONEY once launched; created PAUSED unless you pass `launch: true`. Do NOT tag `destinationUrl` yourself — utm_source, utm_medium, utm_campaign and utm_content are stamped server-side from the campaign\'s own stored tag before any network sees the URL, and the tag actually applied comes back as `utmCampaign`. A utm_* parameter you wrote deliberately is kept rather than overwritten. Networks that can only promote EXISTING content (Pinterest, X) need `creativeRef` — the id of the post or pin — instead of new copy; ads.list_accounts says which ones.',
    parameters: obj({
      adSetId: S, name: S, connectionId: S, network: S,
      headline: S, body: S, callToAction: S, destinationUrl: S, creativeRef: S, launch: B,
    }, ['adSetId', 'name']),
    mutates: true,
  },
  'ads.update_ad': {
    description: 'Rename an ad, PAUSE it or resume it. THIS MOVES MONEY when resuming. Deliberately narrow: on every one of these networks a live ad\'s copy and destination are IMMUTABLE — a changed creative is re-reviewed, so it is a NEW ad (ads.create_ad), not an edit. Identify it by the network\'s own id (`externalId` from ads.list_ads) plus the account.',
    parameters: obj({ externalId: S, connectionId: S, network: S, name: S, status: S }, ['externalId']),
    mutates: true,
  },
  'ads.sync': {
    description: 'Pull campaigns and daily delivery from every connected ad network into the workspace ledger now, instead of waiting for the scheduled sweep. Safe to repeat — each day is upserted, never appended, so spend cannot compound. Re-reads a trailing window because networks RESTATE history as conversions attribute late. Use it when the user says the numbers look stale, or right after a change you want reflected.',
    parameters: obj({}),
    mutates: true,
  },
  'measurement.list_properties': {
    description: 'List the analytics properties connected to this workspace (Google Analytics 4, Google Search Console, Plausible, PostHog) with whether each is `ready`, and — importantly — `measures` and `dimensions` naming what that platform can actually report. Search Console has no concept of a session and PostHog has no organic search position, so check this before promising a number that cannot exist.',
    parameters: obj({}),
    mutates: false,
  },
  'measurement.overview': {
    description: 'READ site and product analytics over a window — totals plus a daily series, per connected property. Each property answers for ITSELF and the numbers are deliberately NOT summed across platforms: adding GA4 sessions to Plausible visits would describe nothing. A measure a platform does not report is ABSENT rather than zero, so a missing key means "cannot know", not "none". Defaults to the last 28 days (four whole weeks, so weekly seasonality does not read as a trend); pass `days`, or `since`/`until` as YYYY-MM-DD.',
    parameters: obj({ days: N, since: S, until: S, properties: S }, []),
    mutates: false,
  },
  'measurement.breakdown': {
    description: 'READ one analytics property cut by a dimension: `channel` (the one attribution needs — it says whether paid spend produced any of these sessions), `campaign`, `page`, `query` (Search Console only) or `country`. Pair it with ads.insights to answer "did the spend work": ads.insights gives what was charged, this gives what arrived. Name the property with `property` (connection id) or `source` (ga4, search_console, plausible, posthog) when there is one of that kind. A platform that cannot serve the dimension says so and names the ones it can.',
    parameters: obj({ dimension: S, property: S, source: S, days: N, since: S, until: S, limit: N }, []),
    mutates: false,
  },
});
