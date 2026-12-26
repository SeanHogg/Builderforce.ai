import type { MetadataRoute } from 'next';
import { BRIEF_PATHS } from '@builderforce/ai-brief-contract';
import { BLOG_POSTS } from '@/lib/blogData';
import { listBriefs } from '@/lib/aiBriefApi';
import { COMPETITOR_SEO } from '@/lib/content/compare';
import { SEO_INTEGRATIONS } from '@/lib/content/seo';
import { publicApiGet } from '@/lib/publicApi';
import { recordedFailure } from '@/lib/reportError';
import { startupProfilePath } from '@builderforce/creation-canvas-contract';
import { listPublicStartupSlugs } from '@/lib/startupDirectory';
import {
  builtinPersonaSlugs,
  builtinSkillSlugs,
  listPublicAgentIds,
  listPublicListingSlugs,
  listPublicPersonaSlugs,
  listPublicPromptSlugs,
  listPublishedSkillSlugs,
} from '@/lib/marketplaceSeo';
import { detailRoutes, indexableTeaserRoutes, marketedRoutes } from '@/lib/routeMarketing';
import { REFERENCE_FOUNDATIONS } from '@/lib/publicDestinations';
import { getSalaryDirectory } from '@/lib/salary';
import { legalDocHref } from '@/lib/legalDocs';
import { OPEN_SOURCE_PACKAGES, openSourcePath } from '@/lib/openSourcePackages';

const BASE = 'https://builderforce.ai';

/** Most recent Daily AI Brief issues the sitemap lists (the API's page limit is 30). */
const BRIEF_SITEMAP_ISSUES = 30;

/** Public (published + public-visibility) freelancer userIds for the sitemap.
 *  Best-effort: empty on any error so sitemap generation never fails. */
async function listPublicFreelancerIds(): Promise<string[]> {
  const body = await publicApiGet<{ items?: { userId: string }[] }>('/api/freelancers?pageSize=48');
  return Array.isArray(body?.items) ? body.items.map((f) => f.userId).filter(Boolean) : [];
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const now = new Date().toISOString();

  const staticPages: MetadataRoute.Sitemap = [
    { url: BASE, lastModified: now, changeFrequency: 'weekly', priority: 1.0 },
    { url: `${BASE}/about`, lastModified: now, changeFrequency: 'monthly', priority: 0.8 },
    { url: `${BASE}/evermind`, lastModified: now, changeFrequency: 'weekly', priority: 0.9 },
    { url: `${BASE}/product`, lastModified: now, changeFrequency: 'weekly', priority: 0.9 },
    { url: `${BASE}/creation-canvas`, lastModified: now, changeFrequency: 'weekly', priority: 0.95 },
    { url: `${BASE}/compare`, lastModified: now, changeFrequency: 'monthly', priority: 0.8 },
    { url: `${BASE}/integrations`, lastModified: now, changeFrequency: 'monthly', priority: 0.7 },
    { url: `${BASE}/pricing`, lastModified: now, changeFrequency: 'monthly', priority: 0.8 },
    { url: `${BASE}/blog`, lastModified: now, changeFrequency: 'weekly', priority: 0.8 },
    { url: `${BASE}/tutorials`, lastModified: now, changeFrequency: 'weekly', priority: 0.8 },
    { url: `${BASE}/marketplace`, lastModified: now, changeFrequency: 'daily', priority: 0.7 },
    { url: `${BASE}/prompts`, lastModified: now, changeFrequency: 'daily', priority: 0.6 },
    { url: `${BASE}/media`, lastModified: now, changeFrequency: 'monthly', priority: 0.5 },
    { url: `${BASE}/sell-builderforce`, lastModified: now, changeFrequency: 'monthly', priority: 0.7 },
    { url: `${BASE}/tools`, lastModified: now, changeFrequency: 'monthly', priority: 0.7 },
    { url: `${BASE}/tools/agentic-maturity`, lastModified: now, changeFrequency: 'monthly', priority: 0.7 },
    { url: `${BASE}/tools/ai-dev-maturity`, lastModified: now, changeFrequency: 'monthly', priority: 0.7 },
    { url: `${BASE}/tools/dora-quickcheck`, lastModified: now, changeFrequency: 'monthly', priority: 0.6 },
    { url: `${BASE}/tools/ai-cost-estimator`, lastModified: now, changeFrequency: 'monthly', priority: 0.6 },
    { url: `${BASE}/tools/cobit-governance`, lastModified: now, changeFrequency: 'monthly', priority: 0.6 },
    { url: `${BASE}/tools/delivery-risk`, lastModified: now, changeFrequency: 'monthly', priority: 0.6 },
    { url: `${BASE}/tools/incident-readiness`, lastModified: now, changeFrequency: 'monthly', priority: 0.6 },
    { url: `${BASE}/tools/security-posture`, lastModified: now, changeFrequency: 'monthly', priority: 0.6 },
    { url: `${BASE}/tools/tech-debt-estimator`, lastModified: now, changeFrequency: 'monthly', priority: 0.6 },
    { url: `${BASE}/tools/build-buy-agent`, lastModified: now, changeFrequency: 'monthly', priority: 0.6 },
    { url: `${BASE}/open-source`, lastModified: now, changeFrequency: 'monthly', priority: 0.7 },
    // How to get Synapse, the desktop app, and the bfi command line.
    { url: `${BASE}/download`, lastModified: now, changeFrequency: 'monthly', priority: 0.8 },
    { url: `${BASE}/agents`, lastModified: now, changeFrequency: 'weekly', priority: 0.6 },
    // /agents sub-pages — each is a real, crawlable marketing surface in
    // PUBLIC_SHELL_PREFIXES (shellRouting.ts), so they belong here alongside
    // their parent rather than being reachable only by in-page link.
    { url: `${BASE}/agents/showcase`, lastModified: now, changeFrequency: 'weekly', priority: 0.6 },
    { url: `${BASE}/agents/skills`, lastModified: now, changeFrequency: 'weekly', priority: 0.6 },
    { url: `${BASE}/agents/integrations`, lastModified: now, changeFrequency: 'monthly', priority: 0.5 },
    { url: `${BASE}/agents/workflow-builder`, lastModified: now, changeFrequency: 'monthly', priority: 0.5 },
    { url: `${BASE}/agents/shoutouts`, lastModified: now, changeFrequency: 'monthly', priority: 0.4 },
    { url: `${BASE}/agents/acknowledgements`, lastModified: now, changeFrequency: 'monthly', priority: 0.4 },
    { url: `${BASE}/agents/contact`, lastModified: now, changeFrequency: 'monthly', priority: 0.4 },
    // Trust surface. /soc2 and the /legal pages are the pages a buyer's security
    // reviewer looks for by name; they were indexable but unlisted. The two
    // published instruments outrank the notices: they are what a visitor is
    // bound by, and the URL an OAuth provider's verification asks for.
    { url: `${BASE}/soc2`, lastModified: now, changeFrequency: 'monthly', priority: 0.7 },
    { url: `${BASE}${legalDocHref('privacy')}`, lastModified: now, changeFrequency: 'monthly', priority: 0.7 },
    { url: `${BASE}${legalDocHref('terms')}`, lastModified: now, changeFrequency: 'monthly', priority: 0.7 },
    { url: `${BASE}/legal/compliance`, lastModified: now, changeFrequency: 'monthly', priority: 0.6 },
    { url: `${BASE}/legal/privacy-rights`, lastModified: now, changeFrequency: 'monthly', priority: 0.5 },
    { url: `${BASE}/legal/cookies`, lastModified: now, changeFrequency: 'monthly', priority: 0.4 },
    { url: `${BASE}/legal/subprocessors`, lastModified: now, changeFrequency: 'monthly', priority: 0.5 },
    { url: `${BASE}/legal/dpa`, lastModified: now, changeFrequency: 'monthly', priority: 0.5 },
    { url: `${BASE}/legal/ai-transparency`, lastModified: now, changeFrequency: 'monthly', priority: 0.5 },
    { url: `${BASE}/legal/accessibility`, lastModified: now, changeFrequency: 'monthly', priority: 0.4 },
    { url: `${BASE}/legal/third-party`, lastModified: now, changeFrequency: 'monthly', priority: 0.3 },
    // Demand-capture surfaces.
    { url: `${BASE}/book-demo`, lastModified: now, changeFrequency: 'monthly', priority: 0.7 },
    { url: `${BASE}/demo`, lastModified: now, changeFrequency: 'monthly', priority: 0.6 },
    { url: `${BASE}/login`, lastModified: now, changeFrequency: 'monthly', priority: 0.4 },
    { url: `${BASE}/register`, lastModified: now, changeFrequency: 'monthly', priority: 0.5 },
  ];

  // Feature routes — every authenticated route renders a rich marketing page
  // (RouteMarketing) to logged-out visitors and crawlers, so each is a real
  // indexable entry point to the product.
  //
  // DERIVED from the same registry that renders them, not hand-listed. The
  // hand-listed version named twelve of these and silently omitted the rest, so
  // a surface added to the registry never reached the sitemap and nobody found
  // out. `indexableTeaserRoutes()` also drops the operator-only routes (admin,
  // workspaces, settings, agent worker), which keep their teaser but must not
  // be indexed.
  //
  // A route the static list above already names is submitted ONCE — the static row
  // wins, because it carries the hand-set cadence — and a route with a DETAILS
  // overlay (highlights, FAQ, its own SEO description) outranks the generic teaser:
  // it is a richer landing page, and the registry is what says so.
  const staticUrls = new Set(staticPages.map((page) => page.url));
  const detailed = new Set(detailRoutes());
  const teaserRoutes = indexableTeaserRoutes().filter((route) => !staticUrls.has(`${BASE}${route}`));
  const teaserPages: MetadataRoute.Sitemap = teaserRoutes.map((route) => ({
    url: `${BASE}${route}`,
    lastModified: now,
    changeFrequency: 'monthly' as const,
    priority: detailed.has(route) ? 0.7 : 0.6,
  }));

  // Foundation explainers (`/features/<slug>`) come from the public destination
  // registry that renders them, so a new feature page is indexed the moment it
  // is registered. Anything already submitted above is skipped.
  const listedUrls = new Set([...staticUrls, ...teaserRoutes.map((route) => `${BASE}${route}`)]);
  const foundationPages: MetadataRoute.Sitemap = REFERENCE_FOUNDATIONS
    .filter((entry) => !listedUrls.has(`${BASE}${entry.marketingHref}`))
    .map((entry) => ({
      url: `${BASE}${entry.marketingHref}`,
      lastModified: now,
      changeFrequency: 'monthly' as const,
      priority: 0.7,
    }));

  // The catalog INDEX pages (`/skills`, `/personas`, `/prompts`) are listed exactly
  // once, from whichever source already carries them: the static list, the marketed
  // registry (`marketedRoutes`), or the destination teasers. One that none of the
  // three names is added here, so a catalog index can never be reachable only by
  // in-page link — and never submitted twice.
  const marketed = new Set(marketedRoutes());
  const listedTeasers = new Set(teaserRoutes);
  const catalogIndexPages: MetadataRoute.Sitemap = ['/skills', '/personas', '/prompts']
    .filter((route) => !staticUrls.has(`${BASE}${route}`) && !marketed.has(route) && !listedTeasers.has(route))
    .map((route) => ({
      url: `${BASE}${route}`,
      lastModified: now,
      changeFrequency: 'weekly' as const,
      priority: 0.6,
    }));

  const blogPages: MetadataRoute.Sitemap = BLOG_POSTS.map((post) => ({
    url: `${BASE}/blog/${post.slug}`,
    lastModified: post.date || now,
    changeFrequency: 'monthly' as const,
    priority: 0.6,
  }));

  // Daily AI Brief: the latest-issue page, the library and the last 30 issues. A failed
  // read is REPORTED and costs only the issue rows — the sitemap is still served.
  const briefDates: string[] = await listBriefs(undefined, BRIEF_SITEMAP_ISSUES).then(
    (list) => list.issues.map((issue) => issue.date),
    recordedFailure('Listing Daily AI Brief issues for the sitemap', [] as string[]),
  );
  const briefPages: MetadataRoute.Sitemap = [
    { url: `${BASE}${BRIEF_PATHS.latest}`, lastModified: now, changeFrequency: 'daily', priority: 0.7 },
    { url: `${BASE}${BRIEF_PATHS.library}`, lastModified: now, changeFrequency: 'daily', priority: 0.6 },
    ...briefDates.map((date) => ({
      url: `${BASE}${BRIEF_PATHS.issue(date)}`,
      lastModified: date,
      changeFrequency: 'monthly' as const,
      priority: 0.6,
    })),
  ];

  // Programmatic SEO leaf pages — "vs {competitor}" and "+ {tool}" long-tail.
  const comparePages: MetadataRoute.Sitemap = Object.values(COMPETITOR_SEO).map((c) => ({
    url: `${BASE}/compare/${c.slug}`,
    lastModified: now,
    changeFrequency: 'monthly' as const,
    priority: 0.7,
  }));

  // One detail page per open-source repository, from the same registry the
  // /open-source pages render.
  const openSourcePages: MetadataRoute.Sitemap = OPEN_SOURCE_PACKAGES.map((entry) => ({
    url: `${BASE}${openSourcePath(entry)}`,
    lastModified: now,
    changeFrequency: 'monthly' as const,
    priority: 0.6,
  }));

  const integrationPages: MetadataRoute.Sitemap = SEO_INTEGRATIONS.map((i) => ({
    url: `${BASE}/integrations/${i.slug}`,
    lastModified: now,
    changeFrequency: 'monthly' as const,
    priority: 0.6,
  }));

  // Published Workforce Registry skills — live, indexable detail pages. Best-effort
  // (empty on API error so sitemap generation never fails). [1333]
  const skillSlugs = await listPublishedSkillSlugs();
  const marketplacePages: MetadataRoute.Sitemap = skillSlugs.map((slug) => ({
    url: `${BASE}/marketplace/${slug}`,
    lastModified: now,
    changeFrequency: 'weekly' as const,
    priority: 0.6,
  }));

  // ── Per-entity catalog pages ───────────────────────────────────────────────
  // The rest of the catalog, now that skills, personas, prompts and published
  // agents each have a real server-rendered detail route. All four reads are
  // best-effort through `publicApi`, so an unreachable API costs those URLs and
  // nothing else.
  //
  // Two placement rules decide which URL each entity is submitted under, and
  // both exist to keep ONE entity from occupying two rows:
  //
  //  · A skill published to the registry is submitted as `/marketplace/<slug>`
  //    (above). It is also reachable at `/skills/<slug>`, but that page
  //    canonicalises to the marketplace URL, so only the BUILT-IN skills — which
  //    have no marketplace row at all — are listed under `/skills/`.
  //  · The `/skills`, `/personas` and `/prompts` INDEX pages are not listed
  //    here: `catalogIndexPages` above submits each exactly once, from whichever
  //    of the static list, the marketed registry or the destination teasers
  //    already carries it.
  const [personaSlugs, promptSlugs, agentIds, listingSlugs] = await Promise.all([
    listPublicPersonaSlugs(),
    listPublicPromptSlugs(),
    listPublicAgentIds(),
    listPublicListingSlugs(),
  ]);

  // Built-ins first so a published persona that shadows a built-in slug does not
  // produce two rows for one URL.
  const personaUrls = [...new Set([...builtinPersonaSlugs(), ...personaSlugs])];

  const catalogPages: MetadataRoute.Sitemap = [
    ...builtinSkillSlugs().map((slug) => ({
      url: `${BASE}/skills/${slug}`,
      lastModified: now,
      // Built-ins change with a release, not with traffic — same cadence as the
      // other shipped-content pages rather than the marketplace's weekly.
      changeFrequency: 'monthly' as const,
      priority: 0.6,
    })),
    ...personaUrls.map((slug) => ({
      url: `${BASE}/personas/${slug}`,
      lastModified: now,
      changeFrequency: 'weekly' as const,
      priority: 0.6,
    })),
    ...promptSlugs.map((slug) => ({
      url: `${BASE}/prompts/${slug}`,
      lastModified: now,
      changeFrequency: 'weekly' as const,
      priority: 0.6,
    })),
    ...agentIds.map((id) => ({
      url: `${BASE}/marketplace/agent/${id}`,
      lastModified: now,
      changeFrequency: 'weekly' as const,
      priority: 0.6,
    })),
    // Creation listings (apps, templates, capabilities such as Insights) — each has a
    // server-rendered detail page with its own metadata, and none was submitted before.
    ...listingSlugs.map((slug) => ({
      url: `${BASE}/marketplace/listing/${slug}`,
      lastModified: now,
      changeFrequency: 'weekly' as const,
      priority: 0.6,
    })),
  ];

  // Public freelancer profiles — indexable Person pages. Best-effort.
  // Listed startups — a founder's public profile is what the directory exists to
  // put in front of search, so every listed slug is submitted (PRD 19 B2).
  const startupPages: MetadataRoute.Sitemap = (await listPublicStartupSlugs()).map((slug) => ({
    url: `${BASE}${startupProfilePath(slug)}`,
    lastModified: now,
    changeFrequency: 'weekly' as const,
    priority: 0.6,
  }));

  const talentPages: MetadataRoute.Sitemap = (await listPublicFreelancerIds()).map((id) => ({
    url: `${BASE}/talent/${id}`,
    lastModified: now,
    changeFrequency: 'weekly' as const,
    priority: 0.5,
  }));

  // Salary guides — the largest programmatic-SEO surface here: every role page plus
  // every role×city leaf. Both come from ONE catalog read, so a role added on the
  // server appears in the sitemap without anyone editing this file. Best-effort:
  // an unreachable API yields no salary URLs rather than failing the whole sitemap.
  const salaryDirectory = await getSalaryDirectory();
  const salaryRoles = salaryDirectory?.roles ?? [];
  const salaryCities = salaryDirectory?.cities ?? [];
  const salaryPages: MetadataRoute.Sitemap = [
    ...salaryRoles.map((role) => ({
      url: `${BASE}/salary/${role.slug}`,
      lastModified: now,
      changeFrequency: 'monthly' as const,
      priority: 0.6,
    })),
    ...salaryRoles.flatMap((role) => salaryCities.map((city) => ({
      url: `${BASE}/salary/${role.slug}/${city.slug}`,
      lastModified: now,
      changeFrequency: 'monthly' as const,
      priority: 0.5,
    }))),
  ];

  return [
    ...staticPages, ...teaserPages, ...foundationPages, ...catalogIndexPages, ...blogPages, ...briefPages, ...comparePages, ...openSourcePages,
    ...integrationPages, ...marketplacePages, ...catalogPages, ...talentPages,
    ...startupPages, ...salaryPages,
  ];
}
