# Daily AI Brief — end-state spec (2026-12-04, revised 2026-12-05)

The current application wiring in `api/src/buildDailyBrief.ts` provides lazy, leased and manual execution. The dated launch observations below describe the original rollout. A published issue requires live evidence.

## Revision 2026-12-05: no LLM, deterministic + classical ML, lazy staged pipeline, free tier

**Live state on 2026-12-05.** The first code was deployed and migration 1375 has run, but `/api/ai-brief/issues` returned `[]`: no issue had ever been published. That first design ran everything in one 09:00 UTC cron invocation and depended on a free-pool LLM for assessment and composition.

**Root causes and gaps:**

1. **One big daily invocation.** 17 fetches, 6 parallel LLM batches, a compose call and every DB write in one run exceeds Cloudflare **Free** per-invocation limits (50 subrequests, 10 ms CPU), and a deploy after 09:00 had no catch-up path.
2. **All-or-nothing on a model.** If the free pool was rate-limited or down, nothing was stored and no issue was published.
3. **The brief was invisible from `/blog`** when there was no issue.
4. **Two sources were dead.** LangChain is now `https://www.langchain.com/blog/rss.xml`, Epoch AI is `https://epochai.substack.com/feed`, and arXiv is `https://export.arxiv.org/...`.
5. **Email went over the free tier.** Resend Free allows 100/day and 3000/month.

**Revised design: no LLM, deterministic + classical ML (BM25 IDF, Jaccard similarity), no cron, free.**

- **No model anywhere in the pipeline.** Nothing the reader sees is generated text. There is no `completeJson`, no dispatch and no enrichment stage. The pipeline depends on no LLM at all.
- **`assessByRules` is a pure function** (`application/aiBrief/assessByRules.ts`, data in `radarKeywords.ts`):
  - *Category*: a weighted keyword classifier over title and summary from the operator radar table; a title hit weighs `TITLE_WEIGHT` (2) times a summary hit, word-boundary and case-insensitive; a category is assigned only when its score is at least `MIN_CATEGORY_SCORE` (3), so a single summary-only hit of a weight-2 generic word such as "retrieval" is not enough while a weight-3 term anywhere or a weight-2 term in the title is; ties go to radar order; an item no category claims that strongly falls back to the neutral `general` category (no keywords, declared last), never to a real radar area.
  - *Summary*: extractive. The first one or two sentences of the source's own description, HTML stripped, capped.
  - *Why it matters*: a fixed sentence per category (`WHY_IT_MATTERS`); for `general` it says plainly that the item matched no radar area and is listed for awareness.
  - *Evidence*: `verified` for a benchmark name next to a score (SWE-bench, MMLU, HumanEval, GPQA ...), a "results table" or "reproduc"; `claim` for arXiv / HF papers or "we propose" without those signals; else `unknown`.
  - *Maturity*: from the source kind plus signals. arXiv and HF papers are research; OpenRouter models are production; a GitHub repo is production (licence and >= 1000 stars), beta (licence and >= 100 stars) or prototype; vendor blogs saying GA / generally available are production, preview / beta are beta, otherwise beta (research for research-group blogs).
  - *Novelty (0-5)*: recency (0-3) + cross-source corroboration (0-2) + term rarity (0-2). Term rarity is the mean `bm25Idf` of the title's `tokenize`d terms against the library titles of the last 7 days (at most 300, the assess stage's reference pool). Both come from `@seanhogg/builderforce-memory` (no maths of our own).
  - *Relevance (0-5)*: the weighted sum of BuilderForce focus keywords (agents, autonomous, WebContainer, local inference, GGUF, quantization, LoRA, cost, MCP ...) normalised to 0-5.
  - *Repo, licence, benchmark*: regex extraction from the candidate's own text and URL. The GitHub fetcher already writes stars and licence into the description. Never invented: absent means null.
- **Near-duplicate dedupe** (`nearDuplicate.ts`): the canonical-URL fingerprint stays, and a title whose significant tokens have Jaccard similarity >= 0.8 with a recent item (`jaccardSimilarity` from `@seanhogg/builderforce-memory`) is a **corroboration** of that item, never a second library row (a pair row in `ai_brief_item_sources`, see Storage). The same URL reported by another source corroborates too. A corroboration only bumps novelty and score when the pair is NEW and the item is inside the issue window (36 h); a repeat sighting changes nothing.
- **Composition is deterministic** (`composeIssue.ts`): the headline is the lead item's title plus the number of developments and areas; the summary is a template listing the top categories with counts; each recommendation is the category template (`RECOMMENDATION_TEMPLATES`) for one of the top items with relevance >= 4, citing exactly that item. Only recommendable items (`isTopicalCategory` from the contract: every category except `GENERAL_CATEGORY`) are candidates; with none at relevance >= 4 the single best recommendable item is used, and a day with no recommendable item has no recommendations (the issue still publishes; the page and email omit the section). `general` is never a topical area: selection (`selectIssueItems`) ranks every recommendable item before every `general` item, so a `general` item never leads the issue and only fills the slots the radar areas leave (still at most 3 per category); the headline's "across K areas", the summary's "Most active areas" and an archived issue's `topCategories` all leave `general` out. Fewer than 3 recommendable items (`general` items do not count) is the only "no issue" case.
- **Stored items and issues are immutable snapshots**, assessed by the rules in force when they were collected; there is no backfill, so items stored before a rule change (for example the `general` fallback) keep their old category.
- **A staged pipeline, advanced lazily by reads, no cron** (cross-reference `docs/specs/zero-cost-platform.md`, mode **lazy**):
  - The stage machine (`decideBriefStage` then `runBriefStage`, driven ONLY by the runner below) runs ONE bounded stage per step and is idempotent: published and emailed -> complete; published -> **email** one batch of 8; a source without a run today (or a failed one that is due a retry) -> **collect** up to 4 sources; candidates pending -> **assess** up to 10; else **publish** (rank, compose, one transaction, cache-version bump). When nothing is runnable it returns `idle` (for example a failed source waiting out its retry delay).
  - **Budgeted multi-stage runner** (`runBriefStages.ts`, `briefStageCosts.ts`): ONE loop, `runBriefStages(deps, { subrequestBudget })`, is shared by the lazy trigger and the manual run. It repeats the stage machine while the estimated subrequest cost of the next stage still fits the budget (35, under Cloudflare Free's 50; the other 15 are headroom for the read route, the claim, the release and KV), and stops at: the day done, the budget spent, a stage that fails, or `idle`. The decision reads that choose the next stage are counted too (a guard of 3 keeps the total at or below the budget). So one invocation does several stages when it can, which is what makes a low-traffic day finish without a cron.
  - **Per-stage subrequest cost table** (each neon-http query, KV operation and fetch is one subrequest):

    | stage | estimate | what it is |
    |---|---|---|
    | collect | 5 + 1 per source (<= 9) | known-item lookup, item lookup, pair insert, candidate upsert, source-run upsert, plus one fetch per source (<= 4) |
    | assess | 6 | recent titles, item insert, own-source pairs, pair insert and re-score, candidate delete (the pending read is the decision's) |
    | publish | 5 | pool read, the issue transaction (one connection), cache-version bump |
    | email | 16 + 2 per send (<= 32 with 8 sends) | issue read, previous cursor, run open / close-stale / resume, audience page, ONE batched preference read, cursor save, completion, plus 3 for a wrap mid-stage (an extra audience page, `prepareBatch` and a save); a send is one Resend fetch and its failure record (`recordDeliveryFailure`) one more write |

  - **State in Postgres** (migration 1379): `ai_brief_days` (the day lease and the done/backoff record), `ai_brief_candidates` (pending raw items, keyed by fingerprint, with `also_from` for other sources that reported the same URL), `ai_brief_source_runs` (per source and date: status, items, attempts, error; also the observability record) and `ai_brief_item_sources` (the item-to-source pairs).
  - **Postgres day lease** (`briefDayLeaseRepository.ts`, port `BriefDayLeasePort`): ONE atomic conditional upsert on `ai_brief_days`. The claim returns a row only when nobody holds a live 60 s lease, `done_at` is null and `next_attempt_at` has passed; of any number of concurrent callers exactly one wins. The lazy trigger AND the manual run both go through it, so they can never run a day at the same time. The lease is released at the end of the invocation (`leased_until = null`), so the next read can continue straight away. A stage that throws releases with a **backoff**: `fail_count + 1` and `next_attempt_at = now() + least(60 min, 2^fail_count min)`; a success resets both. A done day is stamped `done_at` and never claimed again.
  - **Source retry**: a failed source is retried the same day (`attempts < 3`, at least 30 minutes after its last attempt); the release then stores `next_attempt_at` so the lazy trigger does not hit the database before the retry is due. While a retry is still owed, an unpublished day goes `idle` rather than publishing, so the retry runs BEFORE the issue is composed (a source that keeps failing delays the issue by at most its two waits).
  - **Poison rows**: control characters (NUL and the other C0 characters except tab, newline and carriage return) are stripped from every feed title, summary and URL in ONE place (`controlChars.ts`, used by the fetchers' `oneLine` and by the collect step). If a candidate upsert still throws, the collect stage retries it source by source, reports the error and records the offending source `failed` (the normal retry path) while the others store; the assess stage does the same per item and drops the bad candidate, so one malformed row can never stall the day.
  - **Lazy trigger** (`lazyBriefTrigger.ts`, called by every public read route): the route middleware awaits NOTHING before `next()`; the whole check, including the KV read, runs inside `waitUntil` through the shared `background` helper, so a read is never delayed (a test pins that a never-settling trigger does not delay the response). `maybeAdvanceBrief` returns at once before 09:00 UTC; checks the done flag `ai-brief:done:<date>` (an in-isolate memo, then KV); skips while an in-isolate `inFlightSince` timestamp is under 60 s old (it expires, so a hung isolate cannot block the day) or while the last claim was refused less than 60 s ago; claims the Postgres lease; runs the budgeted loop; releases; and writes the done flag (24 h TTL) when the day is complete. Every error goes to `reportCaughtError`; nothing throws to the reader.
  - **KV budget** (Cloudflare Free: 1k writes/day): KV holds ONLY the done flag, one write per day. The lease no longer touches KV.
  - **Manual "Run now"**: one registry entry, `ai-brief`, cadence **`'manual'`** (a new `CronCadence`: no cron trigger ever resolves it, a test reads the `wrangler.toml` crons to prove it; `triggeredBy: 'api/src/application/aiBrief/lazyBriefTrigger.ts'`). It runs the same budgeted loop through the same lease (`POST /api/admin/cron/:target` today, the Operations page later). The email is a stage of the same machine, not a second entry. The concrete wiring (adapters to ports) is built in the composition root `api/src/buildDailyBrief.ts`; the application layer only takes ports.
  - **Free-tier budgets per stage**: see the cost table above; email <= 8 sends per stage (the largest batch whose estimate, 16 + 2 x 8 = 32, still fits a FRESH invocation's budget of 35 after its 2 decision reads; a larger batch could never be started).
- **Email stays inside the free tier.**
  - `AI_BRIEF_EMAIL_DAILY_CAP` (a `[vars]` entry, default 90) leaves headroom for transactional mail under Resend Free's 100/day.
  - Each stage sends at most 8 (`maxSends`, `BRIEF_EMAIL_SENDS_PER_BATCH`) and resumes through `release_digest_runs` under the run key `ai-brief:<date>`.
  - Consent is read ONCE per batch: `prepareBatch` calls `getEmailPreferencesBatch` (one `inArray` query) and each send passes its already-resolved preference to `sendLifecycleEmail`, so there is no per-recipient preference read; an opt-out or global unsubscribe is still respected. The release digest passes none and behaves as before. A blank or non-numeric `AI_BRIEF_EMAIL_DAILY_CAP` falls back to 90.
  - Resume is exact: the rotating walk stores a `wrapped` flag on `release_digest_runs` instead of inferring the leg from the cursor, so a head leg that stopped exactly at the origin resumes as finished and never re-mails. When a new day's run opens, earlier `ai-brief:*` runs still `running` are closed as `abandoned`.
  - Only today's issue is mailed; recipients the cap did not reach are not owed that issue. `emailed_at` is set when the audience is exhausted OR the daily cap is reached (the summary says which).
  - The audience rotates fairly: a new day starts after the last user id the previous day's run reached, wraps round, and stops at that id (`startAfterUserId`).
- **Always reachable from `/blog`.**
  - `DailyBriefCard` always renders: the issue teaser when there is one, or otherwise a compact "Daily AI Brief, published every morning" card linking to the brief, the library and the email opt-in.
  - The blog header and the site navigation's Blog entry link to `/blog/brief`.
  - `/blog/brief`'s empty state says when the next issue is published.

A daily, automatically generated briefing on technical AI innovation (LLMs, agentic AI, local
inference, runtimes, AGI/SI, cost and security), published on the Blog at `/blog/brief` and emailed
to every verified user who has not opted out. It feeds a searchable **research library** of every
assessed discovery.

## Pipeline (staged, lazy; the first issue of a UTC date starts at 09:00 UTC)

```
sources registry (DATA) ─▶ collect (≤4 sources/stage) ─▶ ai_brief_candidates (dedupe: URL fingerprint + title Jaccard)
   ─▶ assess (≤10/stage, assessByRules) ─▶ ai_brief_items (library) ─▶ compose (rank + diversity + templates)
   ─▶ ai_brief_issues (published) ─▶ cache bump ─▶ email (≤8 sends/stage, daily cap, rotating audience)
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
   fragment, no `utm_*` and no trailing slash. Candidates whose fingerprint already exists (as an item or a
   pending candidate) are skipped, and a known URL reported by another source corroborates the stored item.
   Collect stores EVERY candidate it fetched (one multi-row insert; a guard of 500 only protects the statement), and a URL repeated by several sources in one batch is kept once with the others recorded as corroborators (`also_from`, then pair rows). At assess time a title
   with Jaccard similarity >= 0.8 to a recent item from another source is a corroboration, not a new item.
3. **Assessment** (`assessStage.ts` + `assessByRules.ts`). Up to 10 pending candidates per stage, no model and no
   network. CPU is kept inside the Free 10 ms: every reference title is tokenized ONCE (shared by the BM25 document frequencies and the Jaccard match), the reference pool is the last 7 days capped at 300 titles, and the keyword regexes are compiled at module load. See the revision above for each field's rule. Every candidate becomes a valid item, so nothing is
   lost to a failed call.
4. **Compose** (`composeIssue.ts`). `score = relevance*2 + novelty + maturityWeight + evidenceWeight`.
   Take the top 12 with at most 3 per category, only from items discovered in the last 36 h. Then the
   deterministic headline, summary and up to 3 rule-based recommendations are built (see the revision).
   Fewer than 3 qualifying items means no issue that day; the stage reports it and the day is done.
5. **Publish** (`publishStage.ts`). Reached only when no source is left to collect and no candidate is
   pending. It is idempotent per UTC date (the stage decision reads the issue state first). The issue, its item
   links and its recommendations are written in one transaction, then the cache version is bumped.
6. **Email** (`sendDailyBriefEmail.ts`, the last stage). It runs the shared **`digestBroadcast`** primitive,
   extracted from `releaseDigest.ts`: keyset audience paging, batches, pacing, resume via
   `release_digest_runs` with run key `ai-brief:<date>`, plus the optional `maxSends`, `totalSendCap` and
   `startAfterUserId` limits. `runReleaseDigest` uses the same primitive with none of them, and its tests are
   unchanged. The category is **`digests`**: the existing `email_preferences.digests` column is the Daily AI
   Brief opt-out. A missing row means the user is opted in. The unsubscribe link works through the existing
   `/api/email-preferences/unsubscribe`.

## Storage (growth domain, migrations `1375_ai_brief.sql` and `1379_ai_brief_staging.sql`)

| table | columns |
|---|---|
| `ai_brief_items` | id uuid pk, fingerprint text UNIQUE, source_key text, url text, title text, published_at timestamptz null, discovered_at timestamptz default now(), category text, summary text, why_it_matters text, evidence text, maturity text, novelty smallint, relevance smallint, repo_url text null, license text null, benchmark text null, score real. The corroboration count is NOT a column: it is derived in every read from `ai_brief_item_sources` (pairs minus the item's own source). Indexes: (discovered_at desc), (category, discovered_at desc), and a GIN on to_tsvector('english', title‖' '‖summary) |
| `ai_brief_issues` | id uuid pk, issue_date date UNIQUE, headline text, summary text, published_at timestamptz null, emailed_at timestamptz null, created_at timestamptz default now() |
| `ai_brief_issue_items` | issue_id → ai_brief_issues ON DELETE CASCADE, item_id → ai_brief_items, rank smallint, PK(issue_id,item_id) |
| `ai_brief_recommendations` | id uuid pk, issue_id → ai_brief_issues ON DELETE CASCADE, rank smallint, title text, rationale text |
| `ai_brief_recommendation_items` | recommendation_id → ai_brief_recommendations ON DELETE CASCADE, item_id → ai_brief_items, PK(both) |
| `ai_brief_candidates` (1379) | fingerprint text pk, source_key text, url text, title text, published_at timestamptz null, summary text, collected_at timestamptz, also_from text[] default '{}' (other sources that reported the same URL) |
| `ai_brief_source_runs` (1379) | run_date date, source_key text, status text 'ok'/'failed' (CHECK), items int, attempts int default 1, error text null, fetched_at timestamptz, PK(run_date, source_key) |
| `ai_brief_item_sources` (1379) | item_id uuid → ai_brief_items ON DELETE CASCADE, source_key text, first_seen_at timestamptz default now(), PK(item_id, source_key). 3NF: one row per source that reported an item; the count is derived |
| `ai_brief_days` (1379) | run_date date pk, leased_until timestamptz null, lease_owner text null, fail_count int default 0, next_attempt_at timestamptz null, done_at timestamptz null. The Postgres day lease and backoff record |

`release_digest_runs` (existing) gains `wrapped boolean not null default false` (1379) and the status `abandoned`.

All of these are global (platform content and working state, no tenant). The source label is never stored: it comes from the registry.

## Wire contract — `packages/ai-brief-contract` (`@builderforce/ai-brief-contract`, source-only)

```ts
export const RADAR_CATEGORIES = ['llm-innovation','local-inference','agentic-ai','ai-memory','ai-training',
  'runtime-innovation','agi-si','cost-optimization','ai-security','benchmarks',
  'general' /* last: no keywords, the neutral fallback ("Other"), never recommended, never an area */] as const;
export type RadarCategory = (typeof RADAR_CATEGORIES)[number];
export const GENERAL_CATEGORY = 'general' as const; // listed in RADAR_CATEGORIES by this constant
export type TopicalCategory = Exclude<RadarCategory, typeof GENERAL_CATEGORY>;
export function isTopicalCategory(category: RadarCategory): category is TopicalCategory;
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
because its keyspace is unbounded, and Postgres full-text search (`websearch_to_tsquery` over the GIN index);
there are no embeddings.

Each read first calls the lazy trigger (`maybeAdvanceBrief`, above), which advances today's issue in `waitUntil`.
The route layer receives the trigger as a function (`lazyBriefTriggerFor`, built in the composition root `buildDailyBrief.ts` and passed from `index.ts`) and
imports no infrastructure.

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
- i18n namespace `aiBrief` in all 5 catalogs. Brief CONTENT is English (rule templates and source text); the UI chrome is localized.

## Launch

- A release note (category `new`), seeded by migration `1376_daily_ai_brief_release_note.sql`.
- A blog post `daily-ai-brief` in 5 locales, using the methodology template.
