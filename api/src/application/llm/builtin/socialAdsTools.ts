import { socialAdsTools as definitions } from '@builderforce/agent-tools/builtin/definitions';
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
import { num, str } from '../builtinToolSchema';

/** The account-addressing fields every ads write may carry (`connectionId`, or `network` when there is one). */
const ACCOUNT = { connectionId: patchStr, network: patchStr } as const;
/** `launch: true` is the only value that starts spending; anything else leaves the record PAUSED. */
const launchFlag = (a: Record<string, unknown>) => (a.launch === true ? { launch: true } : {});

export const SOCIAL_ADS_TOOLS: BuiltinTool[] = [
  // ---- CONNECTED SOCIAL ACCOUNTS + SOCIAL CAMPAIGNS ------------------------
  {
    ...definitions['social.list_accounts'],
    run: async (ctx) => {
      if (!ctx.env) throw new Error('reading social accounts needs the platform environment');
      const { listSocialAccounts } = await import('../../social/socialService');
      return { accounts: await listSocialAccounts(ctx.db, ctx.env, ctx.tenantId) };
    },
  },
  {
    ...definitions['social.read_feed'],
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
    ...definitions['social.publish'],
    run: (ctx, a) => replayRoute(ctx, 'POST', '/api/social/publish', {
      text: str(a.text),
      ...argPatch(a, { ...ACCOUNT, linkUrl: patchStr }),
      ...(Array.isArray(a.mediaUrls) ? { mediaUrls: a.mediaUrls.map(String) } : {}),
    }),
  },
  {
    ...definitions['social_campaign.create'],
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
    ...definitions['social_campaign.publish'],
    run: (ctx, a) => replayRoute(ctx, 'POST', `/api/social/campaigns/${idArg(a.campaignId, 'campaignId')}/publish`),
  },
  {
    ...definitions['social_campaign.list'],
    run: (ctx, a) => replayRoute(ctx, 'GET', a.projectId != null ? `/api/social/campaigns?projectId=${idArg(a.projectId, 'projectId')}` : '/api/social/campaigns'),
  },

  // ---- PAID ADVERTISING -----------------------------------------------------
  {
    ...definitions['ads.list_accounts'],
    run: async (ctx) => {
      if (!ctx.env) throw new Error('reading ad accounts needs the platform environment');
      const { listAdAccounts } = await import('../../advertising/adsService');
      return { accounts: await listAdAccounts(ctx.db, ctx.env, ctx.tenantId) };
    },
  },
  {
    ...definitions['ads.list_campaigns'],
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
    ...definitions['ads.insights'],
    run: (ctx, a) => replayRoute(ctx, 'GET', queryPath('/api/ads/insights', a, { since: patchStr, until: patchStr, networks: patchStr })),
  },
  {
    ...definitions['ads.create_campaign'],
    run: (ctx, a) => replayRoute(ctx, 'POST', '/api/ads/campaigns', {
      name: str(a.name),
      objective: str(a.objective),
      ...argPatch(a, { ...ACCOUNT, dailyBudget: patchNum, totalBudget: patchNum, startsAt: patchStr, endsAt: patchStr }),
      ...launchFlag(a),
    }),
  },
  {
    ...definitions['ads.update_campaign'],
    run: (ctx, a) => replayRoute(ctx, 'PATCH', `/api/ads/campaigns/${encodeURIComponent(str(a.externalId))}`,
      argPatch(a, { ...ACCOUNT, name: patchStr, status: patchStr, dailyBudget: patchNum, totalBudget: patchNum })),
  },

  // ---- THE TWO LEVELS BENEATH A CAMPAIGN ------------------------------------
  {
    ...definitions['ads.list_ad_sets'],
    run: (ctx, a) => replayRoute(ctx, 'GET', queryPath('/api/ads/adsets', a, { ...ACCOUNT, campaignId: patchStr })),
  },
  {
    ...definitions['ads.create_ad_set'],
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
    ...definitions['ads.update_ad_set'],
    run: (ctx, a) => replayRoute(ctx, 'PATCH', `/api/ads/adsets/${encodeURIComponent(str(a.externalId))}`, {
      ...argPatch(a, { ...ACCOUNT, name: patchStr, status: patchStr, dailyBudget: patchNum, bid: patchNum }),
      ...(a.targeting != null ? { targeting: a.targeting } : {}),
    }),
  },
  {
    ...definitions['ads.list_ads'],
    run: (ctx, a) => replayRoute(ctx, 'GET', queryPath('/api/ads/ads', a, { ...ACCOUNT, adSetId: patchStr })),
  },
  {
    ...definitions['ads.create_ad'],
    run: (ctx, a) => replayRoute(ctx, 'POST', '/api/ads/ads', {
      adSetId: str(a.adSetId),
      name: str(a.name),
      ...argPatch(a, { ...ACCOUNT, headline: patchStr, body: patchStr, callToAction: patchStr, destinationUrl: patchStr, creativeRef: patchStr }),
      ...launchFlag(a),
    }),
  },
  {
    ...definitions['ads.update_ad'],
    run: (ctx, a) => replayRoute(ctx, 'PATCH', `/api/ads/ads/${encodeURIComponent(str(a.externalId))}`,
      argPatch(a, { ...ACCOUNT, name: patchStr, status: patchStr })),
  },
  {
    ...definitions['ads.sync'],
    run: (ctx) => replayRoute(ctx, 'POST', '/api/ads/sync'),
  },

  // ---- MEASUREMENT (site + product analytics) --------------------------------
  {
    ...definitions['measurement.list_properties'],
    run: async (ctx) => {
      if (!ctx.env) throw new Error('reading analytics properties needs the platform environment');
      const { listAnalyticsProperties } = await import('../../analytics/analyticsService');
      return { properties: await listAnalyticsProperties(ctx.db, ctx.env, ctx.tenantId) };
    },
  },
  {
    ...definitions['measurement.overview'],
    run: (ctx, a) => replayRoute(ctx, 'GET', queryPath('/api/measurement/overview', a, { days: patchNum, since: patchStr, until: patchStr, properties: patchStr })),
  },
  {
    ...definitions['measurement.breakdown'],
    run: (ctx, a) => replayRoute(ctx, 'GET', queryPath(
      '/api/measurement/breakdown', a,
      { property: patchStr, source: patchStr, days: patchNum, since: patchStr, until: patchStr, limit: patchNum },
      { dimension: a.dimension != null ? str(a.dimension) : 'channel' },
    )),
  },
];
