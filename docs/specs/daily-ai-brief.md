# Daily AI Brief — end-state spec (2026-12-04)

A daily, automatically generated briefing on technical AI innovation (LLMs, agentic AI, local
inference, runtimes, AGI/SI, cost and security), published on the Blog at `/blog/brief` and emailed
to every verified user who has not opted out. It feeds a searchable **research library** of every
assessed discovery.

## Pipeline (daily cron, 09:00 UTC, existing `daily` cadence)

```
sources registry (DATA) ─▶ fetchers by kind ─▶ dedupe (fingerprint) ─▶ assess (LLM, batched)
   ─▶ ai_brief_items (library) ─▶ compose issue (rank + diversity + LLM headline/recommendations)
   ─▶ ai_brief_issues (published) ─▶ cache bump ─▶ sweep `ai-brief-email` ─▶ digestBroadcast
```

1. **Source collection.** `api/src/application/aiBrief/briefSources.ts` is a registry of DATA rows
   `{ key, label, group, kind, url, homepage }`. Kinds: `rss` (RSS and Atom), `arxiv` (arXiv Atom API),
   `hf-daily-papers` (JSON), `github-search` (GitHub search API: new repos with AI topics sorted by
   stars), `openrouter-models` (new models in the public model list). Each kind has one fetcher in
   `api/src/infrastructure/aiBrief/fetchers/<kind>.ts`, registered in `fetchers/index.ts`
   (`FETCHERS_BY_KIND`). A new source is a registry row; a new kind is a new fetcher plus a registry entry,
   with no branch anywhere else. RSS and Atom parsing EXTENDS the existing `application/workflow/rssFeed.ts`
   `parseFeed` to also return `published` and `summary`. Do not write a second feed parser.
   Starting sources: arXiv cs.AI / cs.LG / cs.CL, Hugging Face Daily Papers, Hugging Face Blog,
   GitHub (new AI repos), OpenRouter new models, Latent Space, Simon Willison, Interconnects,
   LangChain Blog, Google Research, Microsoft Research, Google DeepMind, OpenAI News, Epoch AI, METR.
   Sources that have no machine-readable feed (Artificial Analysis, LM Arena, SWE-bench, Anthropic
   Engineering) are not in the registry. See the Gap Register entry.
2. **Dedupe.** `fingerprint = sha256(canonicalUrl)`, where canonicalUrl is lowercased host with no
   fragment, no `utm_*` and no trailing slash. Candidates whose fingerprint already exists are skipped.
   At most 60 new candidates per run; the newest are kept and balanced round-robin across sources.
3. **Assessment** (`assessCandidates.ts`). `completeJson` with `{kind:'ide', env}` (the operator pool),
   batches of 10, `jsonSchemaFormat`. Per item: `category` (one of RADAR_CATEGORIES), `summary`
   (≤ 2 sentences), `whyItMatters` (its potential application to BuilderForce: autonomous execution,
   WebContainers / browser runtimes, local LLM inference, model training, cutting AI spend),
   `evidence` (`verified` when the source shows reproducible results or benchmarks, `claim` for
   untested research claims, `unknown` otherwise), `maturity`, `novelty` 0–5, `relevance` 0–5,
   `repoUrl`, `license`, `benchmark` (a short quoted result, or null). The prompt forbids inventing a
   repo, licence or benchmark: if it is absent, use null. An invalid or failed batch is REPORTED (logged
   with source keys and counted in the sweep summary) and those candidates are not stored, so they are
   retried the next day.
4. **Compose** (`composeIssue.ts`). `score = relevance*2 + novelty + maturityWeight + evidenceWeight`.
   Take the top 12 with at most 3 per category, only from items discovered in the last 36 h. Then one
   `completeJson` call writes `headline`, `summary` (≤ 3 sentences) and 3 **recommendations**
   (experiments, architecture improvements or roadmap opportunities for BuilderForce), each naming the item
   ids it is based on. Fewer than 3 qualifying items means no issue that day; this is reported in the
   sweep summary and is not an error.
5. **Publish** (`runDailyBrief.ts`). It is idempotent per UTC date: if an issue for today exists and is
   published, it does nothing. The issue, its item links and its recommendations are written in one
   transaction. Afterwards it bumps the cache version.
6. **Email** (`sendDailyBriefEmail.ts`, sweep `ai-brief-email`, `after: 'ai-brief'`). It runs the
   shared **`digestBroadcast`** primitive, which is EXTRACTED from `releaseDigest.ts`: keyset audience
   paging, batches, pacing, the per-run cap and resume via `release_digest_runs` with run key
   `ai-brief:<date>`. `runReleaseDigest` is migrated onto the same primitive, and its existing tests
   stay unchanged. The category is **`digests`**: the existing, unused `email_preferences.digests`
   column becomes the Daily AI Brief opt-out. A missing row means the user is opted in. The settings
   label becomes "Daily AI Brief" and the unsubscribe link works through the existing
   `/api/email-preferences/unsubscribe`. `ai_brief_issues.emailed_at` is set once the whole audience
   has been sent.

## Storage (growth domain, migration `1375_ai_brief.sql`)

| table | columns |
|---|---|
| `ai_brief_items` | id uuid pk, fingerprint text UNIQUE, source_key text, url text, title text, published_at timestamptz null, discovered_at timestamptz default now(), category text, summary text, why_it_matters text, evidence text, maturity text, novelty smallint, relevance smallint, repo_url text null, license text null, benchmark text null, score real. Indexes: (discovered_at desc), (category, discovered_at desc), and a GIN on to_tsvector('english', title‖' '‖summary) |
| `ai_brief_issues` | id uuid pk, issue_date date UNIQUE, headline text, summary text, published_at timestamptz null, emailed_at timestamptz null, created_at timestamptz default now() |
| `ai_brief_issue_items` | issue_id → ai_brief_issues ON DELETE CASCADE, item_id → ai_brief_items, rank smallint, PK(issue_id,item_id) |
| `ai_brief_recommendations` | id uuid pk, issue_id → ai_brief_issues ON DELETE CASCADE, rank smallint, title text, rationale text |
| `ai_brief_recommendation_items` | recommendation_id → ai_brief_recommendations ON DELETE CASCADE, item_id → ai_brief_items, PK(both) |

All of these are global (platform content, no tenant). The source label is never stored: it comes from the registry.

## Wire contract — `packages/ai-brief-contract` (`@builderforce/ai-brief-contract`, source-only)

```ts
export const RADAR_CATEGORIES = ['llm-innovation','local-inference','agentic-ai','ai-memory','ai-training',
  'runtime-innovation','agi-si','cost-optimization','ai-security','benchmarks'] as const;
export type RadarCategory = (typeof RADAR_CATEGORIES)[number];
export const EVIDENCE_LEVELS = ['verified','claim','unknown'] as const;
export type EvidenceLevel = (typeof EVIDENCE_LEVELS)[number];
export const MATURITY_LEVELS = ['research','prototype','beta','production'] as const;
export type MaturityLevel = (typeof MATURITY_LEVELS)[number];
export const SOURCE_GROUPS = ['research','models-benchmarks','agentic','frontier'] as const;
export type SourceGroup = (typeof SOURCE_GROUPS)[number];

export interface BriefItemDto {
  id: string; url: string; title: string; sourceKey: string; sourceLabel: string; sourceGroup: SourceGroup;
  publishedAt: string | null; discoveredAt: string; category: RadarCategory; summary: string;
  whyItMatters: string; evidence: EvidenceLevel; maturity: MaturityLevel; novelty: number; relevance: number;
  repoUrl: string | null; license: string | null; benchmark: string | null;
}
export interface BriefRecommendationDto { rank: number; title: string; rationale: string; itemIds: string[] }
export interface BriefIssueDto {
  date: string; /* YYYY-MM-DD */ headline: string; summary: string; publishedAt: string;
  items: BriefItemDto[]; recommendations: BriefRecommendationDto[];
}
export interface BriefIssueSummaryDto { date: string; headline: string; summary: string; itemCount: number; topCategories: RadarCategory[] }
export interface BriefIssueListDto { issues: BriefIssueSummaryDto[]; nextCursor: string | null }
export interface BriefLibraryQuery { q?: string; category?: RadarCategory; cursor?: string; limit?: number }
export interface BriefLibraryDto { items: BriefItemDto[]; nextCursor: string | null }

export const AI_BRIEF_ROUTES = {
  latest: '/api/ai-brief/latest',               // 200 BriefIssueDto | 404 { error: 'no_issue' }
  issues: '/api/ai-brief/issues',               // ?cursor=&limit= (≤ 30)  → BriefIssueListDto
  issue: (date: string) => `/api/ai-brief/issues/${date}`, // 200 BriefIssueDto | 404
  library: '/api/ai-brief/library',             // ?q=&category=&cursor=&limit= (≤ 50) → BriefLibraryDto
} as const;
export const BRIEF_EMAIL_CATEGORY = 'digests' as const;
export const BRIEF_PATHS = { latest: '/blog/brief', issue: (d: string) => `/blog/brief/${d}`, library: '/blog/brief/library' } as const;
export function isBriefDate(value: string): boolean; // strict YYYY-MM-DD and a real calendar date
export function isRadarCategory(value: string): value is RadarCategory;
```

Cursors are opaque base64url strings: `issue_date` for issues and `(discovered_at,id)` for the library.

## API (public, no auth, `api/src/presentation/routes/aiBriefRoutes.ts` mounted at `/api/ai-brief`)

The routes take application read use cases (`application/aiBrief/aiBriefReads.ts`) and never touch tables.
Every read goes through `getOrSetCached` under a **version token** (`bumpCacheVersion('ai-brief')` on
publish), so it stays cached until the next issue exists. Library search uses the version token in its key
because its keyspace is unbounded.

## Frontend

- `frontend/src/lib/aiBriefApi.ts`: the typed client over `AI_BRIEF_ROUTES`.
- `/blog/brief` (latest issue), `/blog/brief/[date]` (archived issue, with a previous/next archive list),
  `/blog/brief/library` (search plus category filter, paged). All Edge runtime, with SEO metadata from catalogs.
- `components/aiBrief/`: `DailyBriefCard` (self-fetching teaser at the top of `/blog`; returns null when
  there is no issue), `BriefIssueView`, `BriefItemCard`, `RadarCategoryBadge`, `EvidenceBadge` (verified
  vs claim is visually distinct and labelled, never colour alone), `BriefRecommendations`, `BriefArchiveList`,
  `BriefLibrary`, `BriefEmailToggle` (signed in: reads and writes the `digests` preference through
  `emailPreferencesApi`; guest: a sign-up prompt for the daily email).
- Settings: `settings.emailPrefs.digests` / `digestsHelp` become the Daily AI Brief opt-out copy.
- Sitemap: it adds `/blog/brief`, `/blog/brief/library` and the last 30 issue dates. If that fetch fails,
  the failure is reported and the sitemap is still served.
- i18n namespace `aiBrief` in all 5 catalogs. Brief CONTENT is English (LLM output); the UI chrome is localized.

## Launch

- A release note (category `new`), seeded by migration `1376_daily_ai_brief_release_note.sql`.
- A blog post `daily-ai-brief` in 5 locales, using the methodology template.
