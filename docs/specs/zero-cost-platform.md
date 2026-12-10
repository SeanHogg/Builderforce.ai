# Zero-cost platform: free infrastructure, 70% plan margin, manual operations

> **December 8 review:** Phase 6 push 1 (migration 1400) is deployed and push 2a (the Drizzle declarations removed) is coded. Push 2b, the column drops, is held until 2a's Worker is live. The deploy and console steps remain open. The earlier weighted estimate is historical (see [Implementation status](#implementation-status-audit-and-gap-closure-2026-12-07)).
> - Phases 0a–5, 7 and 8 are coded and tested, and the 21 audit gaps are closed.
> - Typecheck, focused tests and the guards pass.
> - Phase 6 (the contract push) has push 2b, the column drops, still held. The deploy and console steps remain.
> - The §0.2 line goals were re-baselined by user decision on 2026-12-08 (HOST-G046, in DONE.md).
> - The design was approved on 2026-12-05.
>
> **Operator decisions (2026-12-05):**
> - **Cloudflare stays on Workers Paid ($5/mo)**, for Containers. Every other Cloudflare service must sit inside the
>   included allowances.
> - **Neon goes to Free.**
> - **No cron triggers.** All scheduled work becomes manual, run from a SuperAdmin Operations page. Nothing fires on a clock,
>   including the jobs customers rely on.
> - **Free plan:** 90-day history.
> - **Every plan gets a data cap.** At the cap, new writes are blocked behind an upgrade wall, the way New Relic stops ingest.
>   The terms and pricing pages state the caps and retention periods.
> - **Paid plans must clear a 70% gross margin** after infrastructure, AI vendor cost and payment fees.
>
> **Operator decision (2026-12-09): paid scheduled sessions.** Amends "No cron triggers" above; not built yet.
> - **Platform cron stays forbidden.** `[triggers]`, `scheduled()` and the cron gate stay deleted, and the platform's own Operations stay manual (§3.1).
> - **Paid plans may schedule sessions and canvases.** The schedule is set in Session and Canvas settings.
> - **Each scheduled run is metered against the plan's compute,** today `containerMinutesMonthlyPerSeat` (recorded per container start and stop by `ManagedContainerDO`).
> - **Execution:** a per-session Durable Object alarm wakes, starts a headless web container in a Container DO (launcher + headless Chromium), runs the session's Play and stops. No Worker-wide clock.
> - **Free plans** keep manual runs: while the session is open, or "Run now".
> - When the alarm lands, update `api/src/noScheduler.regression.test.ts`: its assertions against `scheduled()` and `[triggers]` stay, and its "nothing runs on a clock" header must name the per-session DO alarm as the allowed exception.
> - Context and plan (phase F): [AGENT-WORLD-CONVERGENCE-2026-12-09.md](../roadmap/AGENT-WORLD-CONVERGENCE-2026-12-09.md).
>
> **Supersedes:** [tasks/task-4785.md](./tasks/task-4785.md) on Neon and KV, though its Containers decision stands.
>
> **Related gaps:** HOST-G020, HOST-G021, HOST-G024, HOST-G026, HOST-G027, AUTH-G021, and the walkthrough bugs COM-G030–G034, AI-G022–G025 and HOST-G036–G038 ([GAP-REGISTER](../roadmap/GAP-REGISTER.md)).

## Implementation status (audit and gap closure 2026-12-07)

- **Audit.** A read-only check of the code against this spec, made after the phase commits, found 21 gaps. DONE.md was not used as evidence.
- **Gap closure.** Every gap below was then closed in one pass. The only exceptions are the items marked *operator*, *deploy* or *not applicable*.
- **Verified.** On the closing tree:
  - `tsc` is clean for api, frontend and sdk.
  - Focused vitest passes: api 518 tests, frontend 383, spend-contract, model-catalog, compare-pricing, learned-routing, sdk, and the VS Code and Chrome clients.
  - The signal, DO-accept, vendor-fact, tenant-scope and code-size guards pass.
- **Not verified.** Nothing is deployed, and `insights-sdk` tests could not run because its dependencies are not installed.
- **How the percentage is read.** It is the share of each phase's spec items found in code, weighted by impact.

| Phase | Status | % coded | Left open |
|---|---|---|---|
| 0a Correctness fixes (§0.4) | Done | **100%** | The `scopes` text column is dropped in Phase 6. |
| 0 Extractions | Done | **100%** | — |
| 1 Operations replace crons | Done | **100%** | *Not applicable:* webhook retries and signature/form reminders have no settings UI to carry the due-work note. They are set only through AI tools. |
| 2 Credits, Auto, container minutes | Done | **100%** | — |
| 3 Storage caps and retention | Done | **100%** | Usage is measured when an operator runs `tenant-storage-usage` (by design). |
| 4 Cloudflare | Done | **100%** | *Operator:* whether `basic` fits the image (HOST-G044). |
| 5 Pricing, terms, grandfathering | Done | **100%** | *Deploy:* publish release note 1397; Stripe and Neon console steps (COM-G035). |
| 6 Contract push | Push 2a coded (Drizzle declarations removed); push 2b held | **95%** | *Deploy:* HOST-G043 push 2b, the column drops. It applies once push 2a's Worker is live (see "Phase 6" below). |
| 7 Builderforce API | Done | **100%** | *Operator:* set `ANTHROPIC_ADMIN_KEY` and `OPENAI_ADMIN_KEY` to reconcile direct vendors. |
| 8 Compare pages | Done | **100%** | *Operator:* confirm the new capability cells and the two free-allowance figures at the next price review. |
| §0 Code-health goals | Zero god files in scope; all 76 signals met; line goals re-baselined (user, 2026-12-08) | **100%** | — |
| **December 8 estimate** | After both code-health passes, Phase 6 push 2a and the line re-baseline | **≈ 99%** | Phase 6 push 2b, then the deploy and console steps. |

### Per-user usage-limit exemption (2026-12-08)

- **Setting.** `users.usage_limits_exempt` (migration 1401), set from Admin ▸ Users ▸ a user (`PUT /api/admin/users/:id/usage-limits`, `{ exempt: true | false | null }`, audited `USER_USAGE_LIMITS_CHANGED`). `null` = exempt iff superadmin, `true` = exempt, `false` = enforced even for a superadmin.
- **One rule.** `domain/tenant/usageLimitsExempt` and its SQL twin `infrastructure/database/usageLimitsExemptSql`. Every plan usage-limit bypass reads it: the token burst guard, seat spend, the credit, API-wallet and media gates, the `max_tokens` clamp, container minutes, storage, the monthly meters and saved boards. Superadmin authority (admin surfaces, tools, mediation, model choice and feature entitlements) still reads `is_superadmin`.
- **Hardening.** The token gate re-reads a named user's exemption even when the caller passed a cached `false`.

### Gaps closed 2026-12-07

**P1: wrong charge, or a refusal the client could not show.**

1. **Embeddings bill the API wallet.** `/v1/embeddings` sends a `bfk_*` key through `runPreDispatchGates` (`gateEmbeddingCall`), so the `api_usd` hold, budget and volume tier apply.
2. **A client disconnect is charged at once.** This covers chat completions, `/v1/messages` (the bridge and BYO), `/v1/responses` and guest chat.
   - On cancel, the vendor's usage is used if it already arrived. Otherwise the charge is estimated as the prompt estimate plus about 4 characters per token delivered, with `cost_source: 'estimated'`.
   - The hold settles immediately, and the upstream is cancelled.
   - One module does this: `application/llm/streamCancel.ts`.
3. **Plan-limit refusals are 402s with codes.** The new codes are:
   - `error_events_cap_reached`: quality and error ingest;
   - `realtime_editor_limit_reached`: canvas presence (the poll stops after a refusal);
   - `outbound_fetches_cap_reached`: `/fetch-url`;
   - `feedback_submissions_cap_reached`: the snippet, panel and webhook doors.

   The per-collector daily ceiling is abuse protection and stays 429. The SDKs treat the 402s as a stop, not a retry.
4. **Credit emails at 80% and 100%.**
   - `credits/creditThresholdNotifier.ts` runs after `debitForUsage`. It checks at most once per tenant per minute, so there is no Neon read per call.
   - It shares the once-per-month policy with the storage cap (`notifications/ownerThresholdNotice.ts`).
   - The `creditCapNotice` template is in 5 locales.
   - The stamps are in KV, so a rare race can send a duplicate email. That is accepted.
5. **Managed AgentHost moves to $39 at renewal.** `planPriceMigrate.ts` is data-driven (`PRICE_MIGRATIONS`), and the AgentHost entry updates the item's `price_data`.
   - Webhooks now store `monthlyCents` from the item's actual `unit_amount` (`infrastructure/payment/stripeSubscriptionItem.ts`).
   - The plan-change notice mentions the add-on.
6. **Debit and usage row.** They cannot share a transaction, because they are in different databases. §8.4 and §8.5 are amended: the debit is idempotent on the usage row id, and `billing-reconcile` lists rows with no debit.

**P2: correctness and observability.**

7. **G16.** `gatewayAccess.ts` reports key-lookup failures. An unverifiable JWT is the caller's mistake and is not reported.
8. **Top-up link.** `api_balance_exhausted` carries `topUpUrl`, built from the shared `API_TOP_UP_PATH`.
9. **Reconcile covers more vendors.** `billing-reconcile` reads `VENDOR_SPEND_SOURCES`:
   - OpenRouter;
   - Anthropic (cost API, `ANTHROPIC_ADMIN_KEY`);
   - OpenAI (organization costs API, `OPENAI_ADMIN_KEY`).

   A source without a key is reported as skipped, and a failed read is reported as unavailable, never as zero.
10. **Operations header reads KV only.** `runOperation` keeps the newest run per operation in KV (`operations/lastRunSummaries.ts`), so opening the page does not wake Neon.
11. **`deferred-dispatch`** fires from `signalPendingWork` and at managed-board lane entry (`operations/deferredDispatchTrigger.ts`).
12. **Unlimited retention guard.** `tenantsByHistoryWindow` skips -1, 0, negative, null and non-finite windows.
13. **The agent-runtime 1 s poll is gone.** Executions arrive by push as `task.assign` frames on the relay socket. What remains:
    - 2 s log and 5 s presence loops, which call the local gateway only;
    - a 5-minute control-plane poll (`infra/cron-poller.ts`).

**P3: spec items not built.**

14. **The due-work note** is now in the campaigns and collections editors as well. Webhook retries and reminders have no settings UI (*not applicable*), and the campaign composer has no schedule field.
15. **Sync and check buttons.**
    - "Sync all workspace boards now" (`POST /api/board-connections/sync-now`, run through `runOperation`).
    - "Check now" for publisher domains.
    - One domain-check cadence for custom, SSO and publisher domains: `usePolledResource` with the `DOMAIN_CHECK_POLL` policy (30 s, only while a domain is pending). The `useDomainCheckPoll` wrapper was inlined on 2026-12-08.
16. **Meters.** Each consumption meter is one entry in `consumption/meterSources.ts`.
17. **Compare gaps closed.**
    - Windsurf and the four new gateways have their own capability cells, and the cell-sharing code is deleted.
    - A gateway "free allowance" row exists. OpenRouter is 50 free-model requests a day; Vercel AI Gateway is $5 a month.
    - The `bf-price-table` fence accepts a list of competitors, and the Cursor/Windsurf post embeds both.
18. **Default Terms.** They carry the §10A data-retention section, byte-identical to migration 1391 (Terms 2.2.0).
19. **Leftovers.**
    - `api/_neon-vacuum.mjs` is deleted, and `appendAnonId` is un-exported.
    - task-4785 points to this spec.
    - The stale cron comments and the usage-page cost wording are fixed; the page now says billed, estimated, mixed or unpriced.
    - The token burst-guard copy is fixed in all 5 locales.
20. **Blog.** The `hired-video-vs-linkedin-recruiter` post uses AI-credit wording in all 5 locales.
21. **Tests.** There is a `regression:` test for `proxyResponseCache` usage tiers. The expired-hold test already existed (`walletSettlement.test.ts:93`).

### Code health (§0.2) after the closing pass

- **Phase 0 signals: all at or under target.**

  | Signal | Before | After |
  |---|---|---|
  | D7 | 10 | 1 |
  | B4 | 1 | 0 |
  | B9 | 9 | 3 |
  | B10 | 13 | 0 |
  | B11 | 3 | 0 |
  | B13 | 6 | 2 |
  | B15 | 2 | 1 |
  | G8 | 4 | 0 |
  | G10 | 4 | 0 |
  | O9 | 7 | 0 |
  | O14 | 4 | 1 |
  | O15 | 4 | 0 |

  Several of these were regex over-matches, such as comments, the canonical definitions themselves, or non-money numbers. The regexes in `scripts/code-signals.json` were tightened. The signal baselines were lowered with `--update`.
- **Code-size ratchet.** It passes in every scope. The `scheduled` scope fell from 38,358 to 37,264 lines, and its god files from 27 to 23.
- **Not met:** the −10% line goal for the touched scopes (about 92.5k lines against a target of 81,380 or fewer) and the god-file goal (≤ 45). Meeting them needs a dedicated refactor of `builderforceApi.ts` (9,449 lines) and the gateway scope. Neither was in this pass.
- **Signals for later phases** (the P, G and O families in §0.3, against Phases 5 and 7) were still above target on 2026-12-07. The 2026-12-08 pass below closed them.

### Phase 6 (2026-12-08): the contract ships as two pushes

The migrations in `api/migrations` apply **before** the new Worker goes live. The live Worker still selected the dropped columns, so dropping them in the same push would break it. The contract is therefore split, following the expand/contract rule.

- **Push 1, coded:** `1400_zero_cost_contract_prepare.sql`.
  - It backfills `tenant_api_keys.scopes_json` from the `scopes` text, which is JSON (`deserializeScopes`), so the meaning is unchanged. The step is idempotent and guarded by `information_schema`.
  - It makes `agent_hosts.connected` `NOT NULL DEFAULT false`.
  - It drops nothing.
  - Code no longer reads the old columns:
    - `isAgentHostOnline` and the directory query read `connected` and `last_seen_at`;
    - `withLiveOnline` is deleted;
    - scopes come from the jsonb column only (`storedScopes`, `scopesOfKeyRow`).
  - Drizzle keeps the four old columns, marked `@deprecated`, in push 1 so its schema still matches the database.
  - Tests:
    - `zeroCostContractMigration.test.ts` has a `regression:` test that push 1 drops nothing;
    - `onlineStatus.test.ts`;
    - `tenantApiKeyService.scopesJson.test.ts`.
- **Push 2a, coded:** the four Drizzle declarations are removed from `schema/identity.ts`. Push 1 deployed in release run 48188010873.
  - Why not drop in the same push: argument-less Drizzle `select()` and `.returning()` enumerate every declared column. Push 1 kept the `@deprecated` declarations, so its Worker still selects the four columns. Dropping them before 2a's Worker is live would make those queries fail and block a rollback.
  - `zeroCostContractMigration.test.ts` has `regression:` tests that the schema no longer declares them and that no migration drops them yet.
- **Push 2b, held:** the drops of `tenant_api_keys.scopes`, `tenants.paid_overflow_daily_cap`, `premium_daily_cap` and `image_credits_daily_limit`.
  - The SQL is in `held-migrations/zero_cost_contract_drop.sql`, outside the repo. This follows migration 1372's precedent.
  - It repeats the `scopes_json` backfill, reports how many keys have non-array text (they stay unrestricted), then drops each column with `IF EXISTS`.
  - Apply it as the next free migration number once 2a's Worker is live, and flip the held-state test in the same commit.
  - `limits_effective_from` stays nullable: NULL means the current limits apply now.

### Code health 2026-12-08: the god-file and signal pass

Measured over the working tree with the §0.5 scope globs. Files split out of a scope were added to that scope's globs in `scripts/code-size.baseline.json`: the admin route sub-routers and `application/admin/*` ports, `openapi/apiDocument.ts`, `presentation/workerEntry.ts`, `gatewayRateLimit`, `isolateMemo`, `components/usage/**`, `usePlanName` and `usePublicPricing`. A split therefore cannot hide lines.

| Scope | Baseline lines | Now | Baseline god files | Now |
|---|---|---|---|---|
| billing | 11,684 | 11,630 | 8 | 0 |
| scheduled | 37,143 | 38,157 | 23 | 0 |
| gateway | 37,584 | 38,640 | 18 | 0 |
| durableObjects | 4,348 | 4,655 | 5 | 0 |
| pricingUi | 2,000 | 1,944 | 0 | 0 |
| **Total** | **92,759** | **95,026** | **54** | **0** |

The second pass (HOST-G047) also counts `api/src/composition/**`, which now holds the Worker entry's route mount groups.

- **God files: met, at zero.** No file in the five scopes is over 400 lines. The first pass split:
  - `builtinMcpService` (4,614 → 359; it now composes 29 domain tool files plus `toolFactories`);
  - `adminRoutes` (2,575 → 60, composing 14 sub-routers over 17 application ports);
  - `frontend/lib/adminApi` (1,544 → 144);
  - `ProjectEvermindCoordinatorDO` (1,378 → 306);
  - `projectEvermind` (1,766 → 103);
  - `vendors/types` (1,518 → 31);
  - `StripeProvider` (998 → 380);
  - `AnalysisRunnerDO` (860 → 264);
  - `anthropic`, `registry`, `careerToolCatalog`, `UsagePanel`, `SecurityPanel`, `PaymentProvider` and `PayoutAccountService`;
  - eight runtime and scheduled files.

  The second pass (HOST-G047) split the remaining 27 files:
  - `emailMessages` (1,553 → 68, one copy module per locale);
  - `index.ts` (1,353 → 134; middleware, services and ten ordered route-mount groups in `api/src/composition/`);
  - `dispatchCloudRun` (966 → 338);
  - `tenantProviderKeyService` (915 → 86) and the seven other gateway key, auth, alert and ledger files;
  - `staleExecutionReaper`, `sweptTables`, `RuntimeService` (now a facade over use cases), `mergeGrants`, `cloudDispatch`, `cloudFinalize`, `autonomousExecutionSweep` and `cloudAgent/prd`;
  - the three relay Durable Objects;
  - `bookings`, `Tenant`, `TenantService`, `agencyPractice` and `extensionBilling`.

  Each original path re-exports its moved names, so no importer changed.
- **Signals: 76 of 76 at target.** Fixed in this pass:
  - all of G1–G19;
  - P1–P9, now on the `common.plan.*` / `common.upgrade` keys, the `format.ts` money primitives (`numberFormatFor`, `formatMoney`, `formatCompact`), `usePlanName` and `usePublicPricing`;
  - O1, O6, O10, O12, O18 and O19;
  - B12 (`priceForCycle`).

  O6 now reads its sweeps through `operations/keysetPages.ts`. O7 is 0: `sequenceRunner`, `demoSeedService`, `validationDispatch` and `replayRollup` each batch with `inArray` or a `row_number` window. D9 is 1: there is one engine, `startPollLoop`, and the `useDomainCheckPoll` wrapper is deleted. P5 now excludes `i18n/format.ts`, the primitive's one home, as D3 does for `json.ts`.
- **Lines: re-baselined (HOST-G046, user decision 2026-12-08).** The total was 95,026 against the original ≤ 81,380 goal, +2.4% on the baseline instead of −10%.
  - Splitting a god file adds per-file headers and imports. `builtinMcpService` alone added about 590 lines, and the second pass added about 1,150.
  - Most of what remains is distinct SQL and business logic, not duplication.
  - Meeting the −10% goal would have meant removing behaviour. The user chose to re-baseline instead. The 2026-12-08 measurement is the new baseline. Later on 2026-12-08 the user set the goal to ≤ 100,000 combined lines for the five scopes, enforced as a line budget in `check:code-size` (see §0.2). **Met:** 95,026.
- **Whole repository: re-baselined.** The repository measured about 1,632k lines and 979 god files against the original ≤ 1,539,167 lines and ≤ 945 god files. Most of the growth comes from other programs (`apps/` alone is about 78.6k lines), which this program does not touch. The same decision applies: the 2026-12-08 measurement is the new baseline.

### Deliberate deviations (accepted)

- Plan retention leaves `brain_chat_steps` alone, per §7.1.
- `StorageCapWall` is folded into the shared `PlanLimitWall`.
- `creationGraphWriter` is split into `creationEventWriter`, `boardEditWriter` and `rewriteBoardGraph`.
- The replay chain sits in the `maintenance` group.
- `ai-brief` is lazy, with the email as a stage of it.
- `heartbeatThrottle.ts` is repurposed; the heartbeat no longer writes `last_seen_at`.
- The managed host's `sleepAfter` is 10 min, and it is woken on dispatch.
- `competitorPricing.json` lives in `packages/compare-pricing`.
- The API debit is not in the usage-row transaction (§8.5, amended).
- Credit-threshold stamps are kept in KV.

### Still open (tracked)

- COM-G035: console steps after deploy.
- COM-G036: the OpenRouter spend endpoint.
- HOST-G043: Phase 6 push 2b, the held column drops. *Blocker:* push 2a's Worker (no Drizzle declarations) must be live first.
- COM-G037: media price calibration.
- HOST-G044: whether `basic` fits the image.

## 0. Code-health baseline and reduction goal

Every phase must do two things: lower what the platform costs to run, and leave the code smaller and cleaner. "Cleaner" here means fewer lines, fewer god files and fewer duplicates. Each of these is measured against the baseline below, and a phase may only lower the numbers.

### 0.1 Baseline (commit `41c041b2b`, 2026-12-05)

**How lines are counted:**
- **Code line:** a non-blank line that is not only a comment.
- **Files counted:** git-tracked source files: ts, tsx, js, mjs, css, sql, rs, py, cs and sh.
- **Excluded:** build output, `node_modules`, vendored copies (`packages/bfi-web/**`, `clients/vscode/media/webview/**`) and generated files.
- **Test file:** a name matching `.test.`, `.spec.`, `__tests__/`, `test/` or `tests/`.

One shared algorithm in `@builderforce/code/measure` produces these numbers. The same code backs:
- `scripts/measure-code-size.mjs`;
- the `measure_code_size` agent tool and the `/loc` command;
- the before-and-after code card on every work run.

Nothing re-implements the count.

| Whole repository | Value |
|---|---|
| Production code lines | **1,546,902** |
| Test code lines | 702,147 |
| Files counted | 20,844 |
| Production files over 400 lines (god-file threshold) | **956** |

| Area | Production code lines |
|---|---|
| agent-runtime | 452,449 |
| api | 430,202 |
| frontend | 365,805 |
| packages | 156,271 |
| clients | 78,042 |
| brain-embedded | 31,731 |
| webdit | 9,648 |
| studio | 8,267 |
| scripts | 5,360 |

**Areas this program touches.** These are named scopes in `scripts/code-size.baseline.json`, and every phase reports against them.

| Scope | What it covers | Production lines | Test lines | Files over 400 lines |
|---|---|---|---|---|
| `billing` | `domain/tenant`, billing, consumption, tenant, payouts, Spawn, commerce, `infrastructure/payment`, `webhookRoutes`, `extensionBilling`, `packages/spend-contract` | 9,740 | 3,681 | 8 |
| `scheduled` | `cronSweeps*`, `index.ts`, runtime, maintenance, ceremony, reports, alerts, `infrastructure/email`, `adminRoutes*`, admin UI, `adminApi.ts` | 38,150 | 20,595 | 27 |
| `gateway` | `application/llm`, `routes/llm`, `llmRoutes*`, `publicApi` | 36,545 | 26,240 | 18 |
| `durableObjects` | `infrastructure/relay`, `infrastructure/ratelimit`, `agentHostGateway.ts` | 4,320 | 3,281 | 5 |
| `pricingUi` | billing, pricing and compare components, usage and plan widgets, pricing and compare routes | 1,669 | 0 | 1 |
| **Total** | | **90,424** | 53,797 | **59** |

### 0.2 Goals

| Goal | Baseline | Target | Stretch |
|---|---|---|---|
| Production lines in the touched scopes, excluding Phase 7 and 8's new modules | 90,424 | **≤ 81,380 (−10%)** | ≤ 76,860 (−15%) |
| Files over 400 lines in the touched scopes | 59 | **≤ 45** | ≤ 40 |
| Whole-repository production lines, after Phases 7 and 8 add their features | 1,546,902 | **≤ 1,539,167 (−0.5%)** | ≤ 1,531,433 (−1%) |
| Whole-repository files over 400 lines | 956 | **≤ 945** | ≤ 935 |
| Duplicate and anti-pattern signals in §0.3 | 1,055 hits | **≤ 130** (each signal at its target) | every signal at its target |
| Signals that grow in any phase | | **0** (the ratchet fails the build) | |

**Re-baseline (user decision, 2026-12-08, HOST-G046).** The god-file and signal goals were met. The line goals were not: splitting god files adds headers and imports, and the remaining code is distinct logic, so a further cut would mean removing behaviour. The line and repository god-file rows above are kept as the original record. From 2026-12-08 the goals are measured against the new baseline:

| Goal | New baseline (2026-12-08) | Target |
|---|---|---|
| Production lines in the five touched scopes | 95,026 | **≤ 100,000 combined** (user decision 2026-12-08). The `zeroCostPlatform` line budget in `scripts/code-size.baseline.json` fails `check:code-size` above it, and the per-scope ratchet there still fails the build on any per-scope increase. |
| Files over 400 lines in the touched scopes | 0 | **0** |
| Whole-repository production lines | about 1,632k | No growth from this program. Other programs own their own growth. |
| Whole-repository files over 400 lines | 979 | No new god files from this program. |

**Why the whole-repository goal is small:** the touched scopes are 5.8% of the codebase, and this program cuts only what it touches. The ratchet in §0.5 stops the rest of the codebase from growing meanwhile.

**Line budget per phase.** These are net production lines in the touched scopes; test lines are not capped.

| Phase | Net lines | Where the lines go |
|---|---|---|
| 0a Correctness fixes (§0.4) | ≤ +300 | Small fixes; mostly moving code onto shared helpers that already exist |
| 0 Extractions | **−3,000** | Duplicate resolvers, money helpers, `dueSchedules`, `prepaidPacks`, room base, container base, dead exports |
| 1 Operations | **−4,000** | Cron machinery, `cronWorkSignal.ts` (662 lines), `CronPanel.tsx` (377), per-sweep logging, try/catch and summary boilerplate |
| 2 Credits | **−2,500** | `mediaCredits`, `mediaCreditGate`, `reconcileAiCredits`, `stageSandboxLedger`, the premium and overflow cap editors |
| 3 Storage caps | ≤ +800 | A new capability, kept small: one registry, one check, one wall |
| 4 Cloudflare | **−1,500** | 4 DOs onto one hibernating room base; polling primitives merged |
| 5 Pricing and terms | **−1,000** | `PRICING`, the `PLAN_LABEL` maps, inline money formatting, the pricing hooks |
| 7 API (new modules) | ≤ +3,000 | New feature, with its own budget |
| 8 Compare pages (new modules) | ≤ +2,000 | Pages are data-driven: one table component, data in JSON |
| **Net in the touched scopes (excluding 7 and 8)** | **≤ −10,900** | Meets the −10% target |

### 0.3 Duplication and anti-pattern signals (walkthrough 2026-12-05)

Five read-only walkthroughs (Durable Objects, pricing UI, billing, gateway, scheduled work) produced these signals. Each one is a regex with a fixed scope, stored in `scripts/code-signals.json`.
- **Now** is the count today, excluding tests.
- **Target** is the count once the phase lands.
- The guard in §0.5 fails any change that raises a count.

#### Durable Objects and Cloudflare (D)

| ID | Signal | Now | Target | Phase |
|---|---|---|---|---|
| D1 | Raw `.accept()` WebSockets (not hibernating) | 4 | 0 | 4 |
| D2 | `setInterval` heartbeat pings (the relay DO, plus its copy in `agentHostGateway.ts`) | 2 | 0 | 4 |
| D3 | `invalid_json` guard copies and `.json().catch(() => null)` | 16 | 1 | 0 |
| D4 | Hand-built JSON `Response`s in DOs | 48 | 0 | 4 |
| D5 | Hello-frame shapes | 4 | 1 | 4 |
| D6 | Alarm and cursor state machines (`AnalysisRunnerDO`, `CloudRunnerDO`) | 2 | 1 | 4 |
| D7 | Container config repeated (`defaultPort`, `enableInternet`) | 8 | 1 | 0 |
| D8 | Raw network `setInterval` polls in the frontend | 6 | 0 | 4 |
| D9 | Polling primitives | 3 | 1 | 4 |
| D10 | Misleading `/* ignore */` comments on reported catches | 9 | 0 | 0 |

#### Pricing and usage UI (P)

| ID | Signal | Now | Target | Phase |
|---|---|---|---|---|
| P1 | `useState<PlanLimitError \| null>` wall wiring | 6 | 0 (one `usePlanLimitWall`) | 2 |
| P2 | Hand-built `/pricing?upgrade=` URLs | 7 | 0 (one `upgradeHref`) | 5 |
| P3 | English `PLAN_LABEL` maps | 3 | 0 | 5 |
| P4 | Duplicate plan-name and "Upgrade" i18n keys | 14 | 2 | 5 |
| P5 | Inline money formats (`$${`, inline `Intl.NumberFormat`, k/M formatter copies) | 31 | 0 (one `formatMoney`, one `formatCompact`) | 5 |
| P6 | Inline "is free" checks beside `usePlanSummary().isFree` | 3 | 0 | 5 |
| P7 | `fetchPublicPricing` callers without a hook | 3 | 0 (one `usePublicPricing`) | 5 |
| P8 | Colour leftovers: `barColor` copies, the shadowing `PlanBadge`, rgba literals and no-op `var(--x, var(--x))` fallbacks in scope | 36 | 0 | 5 |
| P9 | Dollar amounts typed into `en.json` | 18 | 0 (read from the API) | 5 |

#### Billing, plan limits and ledger (B)

| ID | Signal | Now | Target | Phase |
|---|---|---|---|---|
| B1 | `resolveXMonthly` copies (`tokenDailyLimitOverride === -1`) | 9 | 1 (one table-driven resolver) | 0 |
| B2 | Three-step override resolver | 3 | 1 | 0 |
| B3 | Private plan-string-to-enum converters | 6 | 1 | 0 |
| B4 | Inline `'free' \| 'pro' \| 'teams'` union (api 31, frontend and packages 13) | 44 | 0 | 0 |
| B5 | Inline "is paid" checks (`effectivePlan !== 'free'` / `=== 'free'`) | 22 | 1 predicate | 0 |
| B6 | "Active paying tenant" check | 3 | 1 | 0 |
| B7 | Inline `resolveEffectivePlan({` from a raw row | 3 | 0 (`effectivePlanOf`) | 0 |
| B8 | Hard-coded "Upgrade to Pro/Teams" and limit numbers in copy | 17 | 0 (402 codes, §7.1) | 2 |
| B9 | Money constants and helpers redeclared (`MILLICENTS_PER_USD`, `MILLICENTS_PER_CENT`, `millicentsToUsd`) | 13 | 3 (in `spend-contract` only) | 0 |
| B10 | Inline `/ 100_000` or `* 100_000` money maths | 16 | 0 | 0 |
| B11 | Inline `(cents / 100).toFixed(2)` | 7 | 0 | 0 |
| B12 | Price picked by billing cycle (`yearly ? … : …`) | 5 | 1 | 5 |
| B13 | Checkout starts: `!env.STRIPE_SECRET_KEY` guards plus daily idempotency keys | 15 | 2 (one `startCheckout`) | 0 |
| B14 | Raw `Bearer` Stripe fetches beside `stripePost` | 10 | 1 | 0a |
| B15 | Signed-metadata `tenantId` parse and check | 10 | 1 | 0 |
| B16 | Webhook route: infrastructure imports plus the `event.type ===` if-chain | 14 | 0 (event registry) | 2 |
| B17 | Repeated `plan_limit_reached` shape in `planLimitsGuard` | 3 | 1 | 2 |
| B18 | Sequential per-row awaits (N+1) in `extensionBilling` | 2 | 0 | 0 |

#### LLM gateway and keys (G)

| ID | Signal | Now | Target | Phase |
|---|---|---|---|---|
| G1 | Pool-key "configured?" gate copied into routes | 4 | 1 | 7 |
| G2 | "Tenant can self-fund" check, three different ways | 3 | 1 | 7 |
| G3 | Inline `routingMode` whitelist | 2 | 1 | 7 |
| G4 | `byoProvider` stamp and the zero-usage literal | 9 | 2 (`EMPTY_USAGE`, one stamp) | 0 |
| G5 | Failover and auth-alert logging pair | 2 | 1 | 7 |
| G6 | Hand-written usage parsing outside `toLlmUsage` | 3 | 0 | 0a |
| G7 | Hand-split SSE lines beside `createSseFrameParser` | 5 | 0 | 0 |
| G8 | Provider-prefix stripping re-implemented | 4 | 1 | 0 |
| G9 | `:free` model test written three ways | 3 | 1 | 0 |
| G10 | Price lookups that bypass tiered pricing (`priceOf`, `listPriceOf`) | 9 | 1 (`priceForUsage`) | 0a |
| G11 | Fail-open daily-cap copies | 2 | 1 | 0 |
| G12 | `tenant_api_keys` hash lookups | 4 | 1 | 7 |
| G13 | Per-route auth try/catch (`respondToAccessError(c, err`) | 51 | 0 (one middleware) | 7 |
| G14 | `isPremiumModel` definitions (the server and client rules differ) | 2 | 1 (shared contract) | 0a |
| G15 | Model ids hard-coded outside the vendor catalogs (api 58, frontend 17) | 75 | 0 | 2 |
| G16 | Swallowed catches in the gateway | 14 | 0 | 0a |
| G17 | Mutable module-level `Map` caches in `application/llm` | 9 | 0 (`getOrSetCached`, or a written reason) | 7 |
| G18 | Gateway mounts mirrored by hand in `gatewayApp.ts` and `index.ts` | 4 | 2 (one mount function) | 7 |
| G19 | Vendor `fetch('https://…')` calls in routes | 2 | 0 | 7 |

#### Scheduled work, admin and email (O)

| ID | Signal | Now | Target | Phase |
|---|---|---|---|---|
| O1 | `crons` / `scheduled(` (api 43, `wrangler.toml` 3, frontend 2) | 48 | 0 | 1 |
| O2 | Per-sweep `[cron:x]` log tags (the runner already logs each one) | 54 | 0 | 1 |
| O3 | Per-row `reportCaughtError` try/catch in sweep bodies | 53 | ≤ 10 (`runOperation` per-row helper) | 1 |
| O4 | Hand-written `lastRunAt`/`nextRunAt` re-arming | 7 | 1 (`dueSchedules`) | 0 |
| O5 | `nextCronTime(` handled three different ways | 4 | 1 | 0a |
| O6 | Unbounded sweep selects (no `.limit`) | 4 | 0 | 1 |
| O7 | N+1 queries inside sweep loops | 4 | 0 | 1 |
| O8 | `MAX_*_PER_TICK` constants | 32 | 0 (a field on the operation's data) | 1 |
| O9 | Hand-rolled capped backoff beside `retryTransient` | 11 | 0 | 0 |
| O10 | Non-atomic KV "ran this window" markers | 5 | 0 (`workIndicators`) | 1 |
| O11 | Primary-or-transactional database pick | 4 | 1 | 0 |
| O12 | `as unknown as Parameters<typeof buildDatabase>` casts | 10 | 0 | 1 |
| O13 | `APP_URL ?? 'https://…'` beside `resolveAppBaseUrl` | 17 | 0 | 0 |
| O14 | Superadmin recipient queries | 6 | 1 | 0 |
| O15 | Owner-email queries that bypass `getManagerEmails` | 5 | 0 | 0 |
| O16 | `emailCopy(locale)` openers with no template registry | 12 | 0 | 0 |
| O17 | Direct Resend `fetch` calls | 2 | 1 (`EmailProvider`) | 0 |
| O18 | Hand-written admin audit calls, plus `c.env as Env` casts, in `adminRoutes` | 42 | 1 | 1 |
| O19 | Admin panels with hand-rolled loading and error state beside `useAdminData` | 14 | 0 | 1 |
| O20 | Hand-built sweep summary strings in `cronSweeps.ts` | 57 | 0 (structured result) | 1 |

The signal counts add up to 1,055 today and 99 at target. The remaining 31 of the 130 goal is headroom for regexes that over-match.

**Dead exports:**
- **Deleted in Phase 0.** Each was checked across api, frontend and packages, including tests, before deletion:
  - **Durable Objects:** `CONTROL_SECRET_ENV`, `RELAY_HEARTBEAT_INTERVAL_MS`, `RelayPresencePoller`.
  - **Billing and usage:** `computeSavedCostMillicents`, `readMemoryEffect`, `DEFAULT_PREMIUM_DAILY_CAP_MILLICENTS`, `consumptionSnapshotCacheKey`.
  - **Compare pages:** `COMPARE_VENDOR_FACT_SOURCES`.
  - **Scheduled work and email:** 16 value exports: `ALL_SWEEPS_TARGET`, `CRON_CONTROLS_KV_KEY`, `MARKER_TTL_SECONDS`, `PRESSURE_WARN_RATIO`, `PRESSURE_CRITICAL_RATIO`, `measureEndpointStorage`, `measureStorage`, `platformSection`, `planPoolsSection`, `operatorPoolsSection`, `databasesSection`, `appendAnonId`, `buildUnsubscribeUrl`, `MAX_SESSION_HOURS`, `RECLAIM_MAX_PER_CONNECTION`, `LIVE_SAMPLE_PERCENT`.
  - **Exported types** with no reference outside their own file (about 60).
- **Test-only exports:** `pricingForTier`, `BATCH_PRICE_MULTIPLIER`, `sanitizeUsage`, `storedIdempotencyKey`, `resolveMeterLimits` and `priceBookFrom`. For each one, decide whether it is obsolete (delete it with its test) or simply not yet wired (wire it).

### 0.4 Correctness bugs found by the walkthrough (Phase 0a: fixed first)

These are bugs, not clean-ups. Most of them make the platform charge the wrong amount or lose work, so they come before the 70% margin can be measured.

| # | Bug | Where | Gap |
|---|---|---|---|
| 1 | Translated `/v1/messages` streams are billed with no cache or reasoning tiers, because three hand-written usage parsers skip `toLlmUsage`. | `proxyResponseCache.ts:16-28`, `anthropicMessagesBridge.ts:261,348` | COM-G030 |
| 2 | The ledger and the run budget record the **flat** price, while routing uses **tiered** prices, so long-context calls are under-recorded. | `usageLedger.ts:625`, `runBudget.ts:57`, plus 4 more lookups (G10) | COM-G031 |
| 3 | When the model catalog is down, usage rows are written at $0 with no "unpriced" flag. | `modelCatalog.ts:141`, `catalogView.ts:68` | COM-G032 |
| 4 | `/v1/responses` writes no usage row and applies no token caps. | `messagesRoutes.ts:52-86` | COM-G033 |
| 5 | The Stripe card-validation checkout sends no `Idempotency-Key`, and 9 other raw fetches skip `stripePost`. | `StripeProvider.ts:567` and others (B14) | COM-G034 |
| 6 | `/v1/messages` skips six checks that chat completions runs: the `max_tokens` clamp, strict pin, premium gate, `Idempotency-Key` validation, trace and the undispatched-outcome guard. Its errors are also not in Anthropic's shape. | `messagesRoutes.ts` | AI-G022 |
| 7 | The BYO stream meter reads the whole stream into memory before parsing it. | `messagesRoutes.ts:196` | AI-G023 |
| 8 | The premium-model rule differs between server and client, so the UI can offer a model the server refuses. | `proxyPlanRouting.ts:103`, `frontend/src/lib/modelCatalog.ts:184` | AI-G024 |
| 9 | `tenant_api_keys`: `scopes` is stored as text, there is no `tenant_id` index and no expiry, and `publicApiAuth` hashes the key twice. | `identity.ts:266-287`, `publicApiAuth.ts:120,125` | AI-G025 (schema change in Phase 7) |
| 10 | A malformed cron string aborts the whole QA sweep, because `nextCronTime` runs outside the try. In triggers, it leaves the row due on every pass. | `runQaExplorationSweep.ts:119`, `runDueTriggers.ts:75` | HOST-G036 |
| 11 | `RelayLogPoller` never unsubscribes (a DO request leak). `TenantRateLimiterDO` parses `request.json` unguarded and writes `storage.put('counts')` on every request (a DO write cost). | relay DO, `TenantRateLimiterDO.ts` | HOST-G037 |
| 12 | Fail-open gates swallow errors without `reportCaughtError`, so a gate outage cannot be seen. | `mediaCreditGate.ts:46`, `tenantTokenAvailability.ts:343,447`, `usageLedger.ts:129`, `gatewayUsageLog.ts:133`, plus the G16 sites | HOST-G038 |

### 0.5 How the baseline is enforced

- **Code size.** `node scripts/measure-code-size.mjs` reports totals and per-scope numbers against `scripts/code-size.baseline.json`, and fails if production lines or the god-file count rise in any scope.
  - `--update` lowers the baseline after a phase lands. It never raises it.
  - Phases 7 and 8 add their new modules as new scopes with their line budgets.
- **Signals.** `api/scripts/check-code-signals.mjs` reads `scripts/code-signals.json`: the id, regex, globs, excludes and target for each signal.
  - It counts each signal through the shared `reportRatchet`, so the baseline can only shrink.
  - It is registered in `api/scripts/checks.manifest.mjs` beside `check-layering` and `check-signature-duplication`.
- **Per work run.** A work-mode agent run (not chat) measures the tree at start and end and shows "Code: X → Y lines (−N, −%)" on the run card. The run delta flags growth over 200 production lines (warn) or 1,000 (error), and any new file over 400 lines. Chat and research runs do not measure.
- **Phase report.** Each phase ends with the measure script output and the signal guard output pasted into its DONE.md entry. Lines and god files are reported per scope, and each closed signal shows its old and new count.

## 1. Unit economics: what each plan costs us

Sources (fetched 2026-12-05): Cloudflare Workers, DO, KV, R2 and Containers pricing pages; Neon pricing; Resend pricing.
The price list is in §1.4.

### 1.1 Revenue and the 70% ceiling

Prices were cut on 2026-12-05 to sit below every comparable competitor (§1.5). Allowances are sized on the **yearly** price, the lowest a customer can pay, so both billing periods clear 70%. The previous design checked only monthly prices; Teams yearly at $16/seat fell to about 63%.

| Plan | Price (was) | Payment fee (2.9% + $0.30) | Cost ceiling at 70% margin | Variable budget after fee |
|---|---|---|---|---|
| Free | $0 | — | Must cost **$0**: free-tier vendors only | $0 |
| Pro (1 seat), yearly | **$144/yr = $12/mo** (was $290) | $0.37/mo | $3.60 | **$3.23** |
| Pro (1 seat), monthly | **$15/mo** (was $29) | $0.74 | $4.50 | $3.76 |
| Teams (min **3** seats, was 5), yearly | **$120/seat/yr = $10/seat/mo** (was $192) | $0.30/seat at 3 seats | $3.00/seat | **$2.70/seat** |
| Teams, monthly | **$12/seat/mo** (was $20) | $0.45/seat at 3 seats | $3.60/seat | $3.15/seat |
| Managed AgentHost add-on | **$39/mo/host** (was $49) | $1.43 | $11.70 | **$10.27** |

Two fixed costs, about $14.50/mo together, are covered by the first two Pro subscribers and are not part of the per-tenant budgets:
- **Workers Paid:** $5/mo.
- **Neon Launch:** used only once paid data outgrows Free (§3.3). Compute is $0.106/CU-h; at 0.25 CU awake 12 h/day that is about $9.50/mo.

### 1.2 Cost per unit (our cost)

| Unit | Cost | Note |
|---|---|---|
| Container minute, `standard-1` (½ vCPU, 4 GiB, 8 GB) | **$0.00123/min** at full CPU, $0.00063 idle | Memory and disk bill while the instance is up, even when idle. CPU bills only while active. |
| Container minute, `basic` (¼ vCPU, 1 GiB, 4 GB) | $0.00047/min at full CPU, $0.00017 idle | |
| One cloud run today | **~$0.019** | Runs every run in a standard-1 container with `sleepAfter` 20 min: about 5 min of work plus 20 min idle. |
| One always-connected **non-hibernating** DO WebSocket | **~$4.10/mo** | 0.125 GB × 2.63M s = 328k GB-s at $12.50/M, once the 400k GB-s account allowance is used up |
| Neon storage | $0.35/GB-mo | Launch rate; $0 up to 1 GB per project on Free |
| R2 storage | $0.015/GB-mo | First 10 GB free |
| Email (Cloudflare Email Sending) | $0.35 per 1k, first 3k/mo free | Resend Pro is $20/mo for 50k. Resend Free allows 100/day. |
| Workers requests, CPU, KV, logs | ~$0 per tenant | Inside the included 10M requests, 30M CPU-ms, 1M KV writes and 50 GB logs |
| AI vendor cost | Varies by 100× by model | Free-tier vendors $0; budget models ~$0.40 per M tokens; mid ~$2/M; frontier ~$6–9/M |

### 1.3 Findings: what breaks the margin today

1. **Cloud runs.** Pro includes 2,000 runs a month. At ~$0.019 each that is **$38/mo against $29 of revenue** (old price). Teams runs are unlimited.
2. **Managed AgentHost on `standard-1`, always on.** That costs ~$33/mo at 20% CPU and **$54 at full CPU**, against the old $49 price, so the margin is 33% at best and can go negative.
   On `basic`, always on, it costs ~$9.94, a **77% margin**.
3. **Non-hibernating WebSockets.** `AgentHostRelayDO`, `SessionRoomDO`, `CeremonyRoomDO` and `GuestRoomDO` bill DO duration for every connected second.
   One always-connected agent host costs ~$4.10/mo. Pro allows 3 hosts, which is $12.30 against the old $7.56 budget and the new $3.23.
4. **AI allowances are counted in units, not cost.**
   - **Tokens:** Pro gets 5M a month. That is $2 on budget models but $30–45 on frontier models.
   - **Images:** Pro gets 1,000 a day. At $0.003–0.04 each that is $90–1,200 a month.
   - **Video:** Pro gets 120 s a day, about $180+ a month at the cheapest per-second vendor.
   - **Teams:** tokens are unlimited per month, and 5M a day comes to 150M a month.
5. **Storage is not a margin problem.** A 1 GB data cap costs $0.35. The reason for the cap is Neon Free's 1 GB per project.
6. **Free plan leaks.** It includes 25 cloud runs and 15 stage-sandbox runs, all containers with no revenue behind them.
   The whole account's included Containers allowance is 25 GiB-h, about 6 h of standard-1.

### 1.4 The budget per plan (the target)

| Line | Pro (budget $3.23 yearly) | Teams (budget $2.70/seat yearly) | Free ($0) |
|---|---|---|---|
| Storage: Neon at the data cap, plus R2 artifacts | 1 GB → $0.35, R2 10 GB → $0.15 | 1 GB/seat → $0.35, R2 → $0.15 | 50 MB, inside Neon Free |
| Requests, DO, KV, logs (WebSockets hibernate, see §3.2) | $0.30 | $0.20 | $0 (included) |
| Email | $0.20 | $0.10 | Inside 3k/mo free |
| **Container minutes** (new meter) | 500 min → **$0.62** | 300 min/seat → **$0.37** | **0** (runs that need no shell still work; a run that needs one is refused with an upgrade or buy-credits offer) |
| **AI credits** (new, replaces token, image and video unit counts; see §2.1) | 500 credits → at most **$1.50** of vendor cost | 450/seat → at most **$1.35** | Auto only (free vendor tiers) |
| **Cost before fee** | $3.12 | $2.52/seat | $0 |
| **Margin, yearly** | $3.49 of $12 → **70.9%** | $2.82 of $10 → **71.8%** (3 seats; higher with more) | — |
| **Margin, monthly** | $3.85 of $15 → **74.3%** | $2.97 of $12 → **75.3%** | — |
| Managed AgentHost on **`basic`** at $39 | $9.94 always on + $1.43 fee → **70.8%**; higher with idle sleep | same | n/a |

Usage beyond the included container minutes debits AI credits by the same rule as a model call (§2.1): `ceil(minutes × $0.00123 ÷ 0.30 ÷ 0.01)`, about 1 credit for every 2.4 minutes. One wallet covers both, and every overage minute earns 70%.

### 1.5 Competitor prices (researched 2026-12-05)

| Product | Individual | Team, per seat | Unit |
|---|---|---|---|
| GitHub Copilot | Pro $10, Pro+ $39 | Business $19 (with $19 of AI credits since June 2026) | dollar AI credits |
| Cursor | Pro $20 | Teams $40 ($32 yearly); Premium seat $120 | dollar pool + Auto |
| Windsurf / Devin Desktop | Pro $20, Max $200 | Teams $40 | daily and weekly quotas |
| Replit | Core $20 ($17 yearly) | Pro $100 flat, up to 15 builders (Teams retired Feb 2026) | dollar credits |
| v0 | $20 with $20 credits | Team $30 with $30 credits; Business $100 | dollar credits |
| Claude Pro, ChatGPT Plus | $20 | — | rate-limited usage |
| Devin, Emergent | $20 | — | credits |
| Lovable | Pro $25 ($21 yearly), 100 credits | Business $50 | abstract credits |
| Bolt | Pro $25, 10M tokens | Teams $30 | raw tokens |
| Base44 | $25 ($20 yearly) and up | — | message credits |
| **Builderforce (new)** | **Pro $15 ($12 yearly)** | **Teams $12 ($10 yearly), min 3 seats** | credits at 70% margin + free Auto |

- **Pro is 25% below the $20 entry price** that Cursor, Windsurf, Replit, v0, Claude, ChatGPT and Devin share, and 40% below Lovable, Bolt and Base44. Only Copilot Pro ($10) is lower, and it is an editor assistant, not an app builder.
- **Teams is the lowest per-seat team price** in the table: below Copilot Business ($19), v0 and Bolt ($30), Cursor and Windsurf ($40) and Lovable Business ($50). The minimum drops from 5 seats to 3, so the cheapest team is $30/mo instead of $100.
- **The trade-off is smaller included credits.** Competitors include credits worth roughly their price at vendor cost, which is why their reported margins are 35% or less. We include $5 (Pro) and $4.50/seat (Teams) of retail credits, and make **Auto** (free models, rolling 5-hour limit) the default for everyday work. The pricing page must say this plainly: "Auto is included. Credits are for premium models, images and video."
- Sources: [Replit](https://replit.com/blog/pro-plan), [Lovable](https://docs.lovable.dev/introduction/plans-and-credits), [Cursor](https://allaboutcookies.org/cursor-pricing), [GitHub Copilot](https://github.blog/news-insights/company-news/github-copilot-is-moving-to-usage-based-billing/), [Windsurf](https://devin.ai/blog/windsurf-pricing-plans), [v0](https://v0.app/docs/pricing), [Bolt](https://www.bolt.new/pricing), [Base44](https://allaboutcookies.org/base44-pricing), [Claude and ChatGPT](https://thenextweb.com/news/openais-new-100-chatgpt-pro-plan-targets-claude-max-with-five-times-the-codex-access), [Devin](https://cognition.ai/blog/new-self-serve-plans-for-devin).

## 2. Plan limits: changes to `api/src/domain/tenant/PlanLimits.ts` (data only, no new branches)

| Field | Free | Pro | Teams | Replaces |
|---|---|---|---|---|
| `dataStorageBytesPerSeat` (new) | 50 MB | 1 GB | 1 GB × seats | — |
| `historyRetentionDays` (new) | **90** | 365 | 730 | No retention today on `creation_session_events` / `brain_chat_messages` (HOST-G024) |
| `containerMinutesMonthlyPerSeat` (new) | 0 | 500 | 300 × seats | `stageSandboxRunsMonthly`; also bounds cloud runs that need a shell |
| `aiCreditsMonthlyPerSeat` (new; see §2.1) | 0, Auto only | 500 | 450 × seats | `tokenMonthlyLimit`, `imageCreditsDailyLimit`, `videoSecondsDailyLimit`. The daily token limit stays as a burst guard. |
| `cloudRunsMonthly` | 25 (DO only, no shell) | 2,000 (shell runs draw container minutes) | unlimited (same) | unchanged; the cost now sits in container minutes |
| `stageSandboxRunsMonthly` | **removed**. Draws container minutes; Free gets the existing `sandbox.unavailable` warning | | | |

- Each meter appears in the existing sidebar consumption meter (`GET /api/consumption`), with one registry entry per meter.

### 2.1 AI credits, modelled on how competitors protect their margin

**What the market does (researched 2026-12-05):**

| Product | Unit | Included | How margin is protected |
|---|---|---|---|
| Replit | dollar credits, "effort-based" checkpoints | Core $20 → $20–25 credits; Pro $100 → $100 | Each checkpoint is priced on the work done (from $0.06 to several dollars), not flat. A rate-limited "Free Mode" on cheap models resets every 5 h and spends no credits. |
| Lovable | abstract credits | Pro $25 → 100 credits ($0.25 each); a few daily credits | 0.5–2 credits per message, weighted by complexity. Top-ups at $0.20–0.30 per credit. Monthly credits expire after 2 months. |
| v0 | dollar credits | Plus $30 → $30, plus $2 daily login credits | Each model has a published token rate set above vendor cost. Monthly credits expire after 65 days, bought ones after a year. |
| Cursor | dollar pool at API list price | Pro $20 → about $20 | A cheap in-house "Auto" model covers everyday work; frontier models draw down the pool. |
| Bolt | raw tokens | Pro $25 → 10M | Daily cap on Free. Cost grows with project size, which users complain about. |

The same five moves recur:
1. a credit charged on real cost **with a markup**, not on a unit count;
2. a cheap default model that is rate-limited rather than metered;
3. per-action cost shown to the user;
4. expiry of unused allowance;
5. top-ups at or above the plan's own rate.

Reported gross margins for this category are low: Lovable about 35% in 2025, Replit between −14% and 36%. The usual cause is an allowance sized at vendor cost, and our 70% target sits well above that. The design therefore **bakes the markup into the credit itself**.

**The rule:**
- **1 credit = $0.01 retail.** A run debits `ceil(vendor_cost_usd ÷ 0.30 ÷ 0.01)` credits, using the cost column the usage ledger already records. Every credit spent, whether from the plan or a pack, carries a 70% margin by construction. Model, image and video prices then need no per-unit table.
- **Included:**
  - Pro gets 500 credits ($5 retail, at most $1.50 of vendor cost).
  - Teams gets 450 per seat, pooled per tenant (at most $1.35 of vendor cost per seat).
  - Container minutes past the plan allowance debit credits by the same rule (§1.4).
  - Free gets none.
- **Auto, the default model route.** Auto routes to free vendor tiers (Workers AI, free OpenRouter models) and spends no credits, with a rolling 5-hour request limit. It is the whole AI allowance on Free, and the fallback on paid plans once credits run out. Free therefore costs $0 and never hits a hard stop.
- **Per-run cost is shown** on each run and chat turn, as Replit and Lovable do. Video and image generation show an estimate before they start.
- **Expiry:** the monthly allowance does not roll over. Packs last 12 months.
- **Packs:** $10 buys 1,000 credits, the plan rate, so packs also earn 70%. Larger packs get no bonus credits, which would push them below 70%.
- **At zero:** the paid model is blocked with the same upgrade-or-pack wall as the data cap, and Auto keeps working. There is no automatic overage charge, which caused Replit and Cursor's backlash. Owners get an email at 80% and 100%.
- **One wallet:** Spawn's token wallet (`application/spawn/spawnCatalog.ts`) counts raw model tokens one for one at $10 per 1M, regardless of model. That is the same unit-count leak, and it moves to this credit unit in the same pass.

### 2.2 BYO service fee (operator decision 2026-12-06)

BYO means a tenant's **own** provider access: an API key, or a subscription connected by OAuth (Claude, ChatGPT/Codex, Kimi Code, Grok). The vendor bills the tenant for those tokens. What we charge for is the platform: routing, agents, the canvas, the run delta and the runtime.

| Plan | BYO tokens | BYO service fee |
|---|---|---|
| **Free** | $0 from us | **1 credit ($0.01) per model call** served through a BYO account, in the app and on the API |
| **Pro, Teams, Managed AgentHost** | $0 from us | **none.** The plan fee already pays for the platform. |

- **Why the fee applies only on Free.** Free costs us $0 in tokens, because Auto runs on free vendor tiers. A Free tenant running a frontier model on their own key still uses our containers, storage and egress. The fee covers that, and it makes upgrading the cheaper option for anyone using BYO heavily. Paid plans already include that platform use, so charging again would double-bill them.
- **Paying the fee.** Free includes no credits (§2.1), so a Free tenant buys a pack ($10 = 1,000 credits = 1,000 BYO calls). At zero, BYO calls hit the same upgrade-or-pack wall. Auto keeps working without a pack. On the API, the fee comes out of the `api_usd` balance instead (§8.2).
- **Not a BYO fee.** The router's savings share (§8.2) is the price of routing. It still applies when a key on a paid plan calls `builderforce/auto` with BYO models.
- **One owner for the rule:** `byoServiceFee(plan)` in the shared price module (`apiPriceCard`, §8.4). Both the in-app credit debit and the API debit read it. So do the pricing page and the at-zero wall. No other code may branch on "free and BYO".
- **What it is never used for:** an account's subscription serves only that account's own tenant. We never route one tenant's traffic through another tenant's connected subscription, or through our own. Provider terms forbid reselling subscription access, and a ban would take down every customer at once.

## 3. Infrastructure end state

### 3.1 Scheduled work becomes manual Operations

**Deleted:**
- `[triggers] crons` in `api/wrangler.toml`.
- The `scheduled()` handler in `api/src/index.ts`.
- The KV **gate** in `application/runtime/cronWorkSignal.ts`: `evaluateCronGate`, `openCronTick`, the floor interval and `CRON_FLOOR_INTERVAL_MS`.
- `CADENCE_BY_CRON` / `cadenceForCron`.

With nothing on a clock, **Neon wakes only for real user traffic or an operator action.**

**Kept, as indicators read from KV (never from Neon):**
- `signalPendingWork` ("work waiting since …"). It writes only when the key is absent.
- `publishNextDue` ("next schedule due at …"). It runs at the end of every operation that touches schedules.
- `readScheduleStall`.

**The registry stays the one source.** `CronSweepDef` is renamed `OperationDef` and `cadence` is replaced by two data fields:

```ts
type OperationMode = 'event' | 'lazy' | 'manual';
interface OperationDef {
  key: string;
  group: 'due' | 'maintenance' | 'insights' | 'billing' | 'integrations' | 'comms' | 'agents';
  mode: OperationMode;
  /** event/lazy only: the file that triggers it. A registry test fails without it. */
  triggeredBy?: string;
  /** How stale before the Operations page warns (retention: 2 d; 'due' group: 1 h). */
  staleAfterMs?: number;
  after?: string; skipIfAfterFailed?: boolean; dispatches?: boolean; available?: (env: Env) => boolean;
  run: (ctx: OperationContext) => Promise<string | null>;
}
```

**Every sweep, classified:**

| Mode | Operations |
|---|---|
| **event**: the write that creates the work runs it via `waitUntil` | `auto-exec`, `manager`, `deferred-dispatch` (at lane entry, the existing `signalPendingWork` sites, and at run settle); `wf-gate` (workflow settle); `cost-alerts` (run cost settle); `otel-audit-export` (batched at audit write); `audit-remediation` (audit save); `pr-ticket-reconciler`, `repo-delivery`, `gh-actions-reconcile`, `pr-merge`, `pr-conduct`, `repo-activity`, `orphaned-draft-prs` (GitHub webhook); `board-sync` (provider webhook and "Sync now") |
| **lazy**: the read or next write does it | `passkey-challenges` (the insert deletes expired rows); `exec-reaper` (on execution read and before dispatch); `ceremonies-reap` (when the next session opens); `execution-lifecycle-outbox` (on save, already, and on activity-log read); `approval-expiry` (status computed on read); `points-redemption-retry` (rewards view and next redemption); `custom-domains`, `sso-domains`, `publisher-domains` ("Check now", plus a client poll while the settings page is open); `mailbox-push` (renew on mailbox use inside the window); `memory-embedding-catchup` (folded into `memory-embedding-backfill`); `hit-counters` (flushed when the dashboards that show them are read); `stage-sandbox-reap`, `preview-eviction` (on the next dispatch and preview read; container `sleepAfter` is the backstop) |
| **manual, group `due`**: customer-facing schedules (operator decision: no automatic firing). The page shows "N due since HH:MM" and **Run due now** | `monitors`, `escalation`, `stakeholder-escalations`, `webhook-retry`, `reports`, `campaign-send`, `sequence-cadence`, `social-publish`, `youtube-upload`, `wf-triggers`, `ceremonies`, `lens-snapshots`, `mailbox-automation`, `llm-batch`, `qa-sweep` |
| **manual**: maintenance | `retention` → `db-vacuum` → `db-pressure`, `db-reclaim`, `tenant-storage-usage` (new, §3.3), `knowledge-storage`, `project-fact-decay`, `memory-embedding-backfill`, `demo-reseed`, `governance-auditor` |
| **manual**: insights | `object-registry` → `metric-rollups` → `canvas-triggers`; `retention` → `replay-rollup` → `proof-verdicts` → `replay-prescriptions`; `run-outcome-labels`, `eval-drift`, `alerts`, `run-anomaly-alerts`, `difficulty-router-training`, `ai-brief` → `ai-brief-email`, `stakeholder-digest`, `backlog-disposition` |
| **manual**: billing (idempotent per month or window, so a late run catches up) | `phone-allowance-grant` → `phone-number-rent`, `ai-credit-reconcile`, `extension-billing` |
| **manual**: integrations | `ledger-sync`, `ad-insights`, `job-sourcing-sync`, `job-board-applicant-import`, `hosted-listings`, `gh-agent-workflow-refresh`, `llm-health`, `byo-health`, `replay-page-captures` |
| **manual**: comms | `release-digest`, `signature-reminders`, `form-reminders`, `collections`, `job-alerts`, `spawn-trial-reminders` |
| **manual**: agents (`dispatches`, confirm first) | `agent-benchmark`, `validator`, `security`, `specialist-evals`, `webscan` |

> **2026-12-09:** the platform's own schedules above stay manual. Paid plans gain scheduled sessions and canvases, metered as container minutes and run by a per-session Durable Object alarm, not by platform cron (see the operator decision at the top). Not built yet.

Because nothing runs on a clock, the product UI must stop promising it does:
- The monitor, report, campaign and workflow-schedule editors say "runs when an operator processes due work".
- That copy is localized in all five languages.
- Monitor paging latency equals the operator's cadence. This also closes HOST-G026 (decided: manual).

### 3.2 Cloudflare: Workers Paid, inside the included allowances

- **Containers stay, cheaper:**
  - `AgentContainerDO` `sleepAfter` goes from 20 min to **3 min**.
  - Cloud runs use a container **only when the run needs a shell**: tests, build or lint. Everything else stays on CloudRunnerDO with git-API tools.
  - Shell minutes draw on `containerMinutesMonthlyPerSeat`, then on credits. A run that needs a shell with the minutes used and no credits is refused with `container_minutes_exhausted`, never run without a shell: dispatch answers 402 and opens the plan-limit wall (Upgrade or Buy credits); a run refused later in the runner fails with that code and its failure line offers the same wall.
- **Managed AgentHost** moves to a new `ManagedAgentHostContainerDO` with `instance_type = "basic"` and idle sleep. It is its own class because instance type is set per class.
- **WebSocket hibernation:** `AgentHostRelayDO`, `SessionRoomDO`, `CeremonyRoomDO` and `GuestRoomDO` move from `server.accept()` to `state.acceptWebSocket()`. A guard fails on `server.accept()` in any DO.
- **Agent-host presence leaves Postgres:**
  - The relay DO holds the connection, and attach and detach write `last_seen_at` once each.
  - The 4-minute HTTP heartbeat stops writing to core (`heartbeatThrottle.ts`).
  - This removes the "every connected host keeps Neon awake forever" driver.
- **`CACHE_L2_KV = "true"`:** Paid includes 1M KV writes a month. The L2 cache is what keeps repeat reads off Neon, and Neon compute is now the scarce free resource. The readiness panel watches the write count.
- **Email: Cloudflare Email Sending** (`send_email`) becomes the primary transport in `EmailService` through the existing provider seam. It includes 3k/mo and costs $0.35 per 1k after that. Resend becomes the fallback, so its 100/day cap no longer limits auth mail.
- **Unchanged:**
  - Workers AI and Browser Rendering stay on their free allowances.
  - SaaS hostnames: 100 are free.
  - Logs: 50 GB is included.

### 3.3 Neon Free, with per-tenant caps

- **Projects:**
  - core goes from **Launch to Free** (HOST-G021).
  - operational and apps stay on Free.
  - All three are capped at **max 0.25 CU**: 100 CU-h ≈ 400 awake hours per project per month.
- **Compute:**
  - With no crons, no floor tick and no host heartbeat writes, Neon is awake only during real use.
  - Polling loops that hit Postgres while idle are slowed:
    - agent-runtime's 1 s execution poll is replaced by a push over the relay socket;
    - VS Code activity is batched every 5 min, and chat sync and presence merge into one 15-min call;
    - the deploy-runs panel backs off from 5 s to 60 s.
- **Retention by plan:**
  - `retentionPurge` reads `historyRetentionDays` per tenant for the tenant-history tables: `creation_session_events`, `brain_chat_messages`, `brain_chat_steps` and replay recordings.
  - The platform log tables keep their existing windows.
  - Closes HOST-G024.
- **Per-tenant storage meter.**
  - New manual operation `tenant-storage-usage`. It sums `pg_column_size` per `tenant_id` over a registry of tenant-data tables, adds R2 artifact bytes, and writes `tenant_storage_usage(tenant_id, bytes, measured_at)`.
  - The registry is data, so adding a table is one entry. The table lives in the operational DB, 3NF, one row per tenant per measurement, with the latest row read through `getOrSetCached`.
- **The cap.** `assertTenantStorageAvailable(db, tenantId)` is one application-layer guard that reads the cached usage against `dataStorageBytesPerSeat × seats`.
  - **Blocked at the cap:** the append-only writers, meaning canvas history, chat messages, error, feedback and replay ingest, uploads and dataset rows. They return `402 storage_cap_reached`.
  - **Still allowed:** reads, deletes, billing and auth. A capped tenant can still clean up or upgrade.
  - The guard is called from one middleware on the routes registered as capped writers, never inline per route.
  - It emails the tenant's owners at 80% and 100% through the existing notification path, once per threshold per month.
  - The frontend renders one shared `StorageCapWall` (SlideOutPanel with an upgrade CTA) on any `storage_cap_reached`, through the API client's existing error interception.
- **Platform ceiling.** `db-pressure` reads the real per-project ceiling: `NEON_STORAGE_CEILING_BYTES` default changes from 500,000,000 to **1 GB**, the current Free cap. When paid data pushes a project past 80%, the Operations page tells the operator to move that project to Launch, which the paid margin funds.
- **Unchanged:** HOST-G022 (drop stale site tables on core) stays blocked on a live row comparison.

### 3.4 Terms and pricing pages

- **Pricing page plan comparison:**
  - new rows "Data storage", "History retention", "Container minutes" and "AI credits";
  - the token, image and video rows are restated as AI credits with example equivalents.
  - Values render **from the pricing contract** (`TenantService.PRICING` → `PlanLimits`), never typed into copy. Catalog strings hold only the labels and the ICU formats, in all five languages.
- **Terms of Service:**
  - a new "Data retention and storage limits" section stating retention per plan, the cap, and what happens at it: writes blocked, reads and export keep working, nothing is deleted until the retention window passes.
  - The terms page carries a "last updated" date.
- **Release note:** a `category=improvement` release note announces the change. There is no marketing post, because this is a policy change, not a new capability.

## 4. The Operations page (SuperAdmin)

This replaces `frontend/src/components/admin/panels/CronPanel.tsx` (374 lines). The panel is decomposed rather than extended:
- `components/admin/operations/{OperationsPanel,OperationGroupCard,OperationRow,MarginStrip,useOperationRunner,operationsClient}.tsx`.
- Routes move out of `presentation/routes/adminRoutes.ts` (2,997 lines) into `presentation/routes/admin/operationsRoutes.ts`, and every caller is migrated.
- Application code: `application/operations/{operationRegistry,runOperation,operationRunsRepository}.ts`.

What the page shows:
- **Header:**
  - "work waiting since …";
  - "**N due** since HH:MM", with a **Run due now** button;
  - stalled schedules.
  - All of it comes from KV, so opening the page does not wake Neon.
- **Groups:** one card per group. Each job shows its mode badge, last run (time, actor, result, summary, duration), a staleness warning, an enable toggle and **Run**.
- **Run group:** client-sequenced, one request per operation, honouring `after` chains. This gives a progress line per job and keeps failures isolated.
- **Last-run record:** `operation_runs(id, key, started_at, finished_at, ok, summary, actor_user_id, trigger)` in the operational DB. Retention is 90 days, registered in `SWEPT_TABLES`.

**Margin strip** (`MarginStrip`), cached 15 min. It reads **only our own data**, so no new secrets are needed:
- **Gross margin per plan for the month:**
  - revenue from active subscriptions;
  - less the AI vendor cost from the existing usage ledger's cost column;
  - less the container minutes ledger, storage at §1.2 rates, and payment fees.
- Tenants under 70% are listed.
- **Database size per project** comes from `pg_database_size()` against the 1 GB Free cap, through the existing `db-pressure` check.
- Cloudflare usage and Neon compute-hours are **not shown**. They need vendor API tokens, and the operator checks them in the Cloudflare and Neon dashboards, which the strip links to. Wiring them in later is an optional add-on.

## 5. Rollout

1. **Code all of §2–§4 in one pass.** Every behaviour change ships a `regression:` test, and existing tests stay unchanged.
2. **Deploy:**
   - remove `[triggers]`;
   - add the new container class and its `[[migrations]]` entry (`new_sqlite_classes`);
   - plan-limit changes apply to new billing periods.
   Existing subscribers are grandfathered for one cycle and get a notice email: the `release-digest` operation, run manually.
3. **Operator console actions:**
   - Neon core Launch → Free;
   - max 0.25 CU on all three projects;
   - verify the Email Sending domain;
   - in Stripe, create the new prices (Pro $15/mo and $144/yr, Teams $12/seat/mo and $120/seat/yr, Managed AgentHost $39/mo) and set `STRIPE_PRICE_*` to them. Keep the old prices active until every subscription has moved.
4. Update task-4785 and the `cloudflare-plan-paid-containers` memory to point here.

## 6. Done when

- `api/wrangler.toml` has no `[triggers]`, and `scheduled()` and the cron gate are gone.
- The registry test fails on any operation without a `mode`, on an `event`/`lazy` operation without `triggeredBy`, or on an `after` that crosses groups.
- A guard fails on `server.accept()` in any DO.
- `PlanLimits` carries the four new fields. Tests prove the cap guard blocks capped writers at 100% and allows reads and deletes, and that retention honours `historyRetentionDays` per plan.
- The pricing and terms pages render the caps from the contract in all five locales, in both themes, at 360 px.
- The margin strip shows ≥ 70% gross margin per paid plan on the month's data.
- A test proves every credit debit equals `ceil(vendor_cost ÷ 0.30 ÷ 0.01)`, Auto runs debit nothing, a zero balance blocks paid models but not Auto, and Spawn debits the same credit unit.

## 7. Codebase review (2026-12-05) and implementation phases

A read-only review of the five areas found the corrections, duplicates and decisions below. They override §2–§5 where they differ.

### 7.1 Corrections to the design

| Spec said | Code says | Resolution |
|---|---|---|
| Pricing rows render from `TenantService.PRICING` → `PlanLimits` | The pricing page reads an admin-published DB document (`pricingConfiguration.ts`) whose plan `features` are English free text. Prices sit in 3 places: `PRICING`, `DEFAULT_PRICING_DOCUMENT` and the DB row. `salesPolicy.ts` reads `PRICING`, while checkout reads the document. | The DB document keeps **prices only**. Numeric limits come from `PlanLimits` through the public pricing endpoint as structured rows. Feature labels become catalog keys. `PRICING` is deleted, and its readers (`salesPolicy`, `minimumSeats`) move to the published document. |
| "Plan changes apply to new billing periods" | `getLimits(plan)` reads the global table at call time, so a deploy changes every tenant at once. | Add `tenants.limits_effective_from` and a frozen `LEGACY_PLAN_LIMITS`. One `resolveTenantLimits(tenant)` replaces every `getLimits(plan)` caller. Existing subscribers keep current limits until their next renewal (Stripe `current_period_end`): up to 1 month for monthly plans, up to 12 months for yearly ones. **At that renewal the subscription also moves to the new, lower Stripe price** (one subscription-item update with no proration, run by the `plan-change-notice` operation's follow-up), so nobody keeps paying $29 for the new allowances. |
| A storage-cap middleware on routes | Chat and canvas history is written from about 15 use cases, webhooks and runs, not only from routes. | One `assertTenantStorageAvailable` check, used in two ways: a Hono middleware on direct ingest routes, and a call inside `brainMessageStore` and `creationGraphWriter`. System writes (consolidation, advisory, demo seed) are exempt. |
| Plan retention covers `brain_chat_steps` | Steps are run telemetry, already purged at 30 days. | Plan retention covers **`brain_chat_messages`** and **`creation_session_events`**, joined to their parent's `tenant_id`, plus `replay_recordings`. Steps stay telemetry. |
| "Export keeps working" at the cap | There is no tenant-wide export, only per-surface exports. | At the cap, reads, per-surface exports and deletes stay open. The phases confirm chats and canvas sessions are deletable from the UI. A tenant-wide export is not in scope. |
| The `release-digest` operation sends the notice email | It mails every account, including unpaid ones, and honours marketing opt-out. | A new transactional `plan-change-notice` operation mails owners of paid tenants only, deduplicated per tenant. |
| The terms page holds the retention numbers | Terms are a published Markdown version in `legal_documents`. | Add render-time tokens (for example `{{plan.free.historyRetentionDays}}`) substituted from the plan contract. Publishing the new version requires re-acceptance, because this is a material change. |
| One budget per tick for dispatch | With no tick, each event trigger would get a fresh 25-per-tenant budget. | Use a 25-dispatches-per-5-minutes window per tenant on the existing `TenantRateLimiterDO`. |
| Free costs $0 | Free can still overflow into paid models (`GUARANTEED_BACKSTOP_MODEL`, `PAID_OVERFLOW_MODELS`, up to $0.50 a day). | Remove paid overflow for Free. Auto stays free-tier only. |
| Media is priced by vendor cost | Images and video record placeholder tokens (`IMAGE_TOKEN_COST`, `VIDEO_SECOND_TOKEN_COST` = 1000). Voice cloning prices itself from an env rate. | A new `mediaCost.ts` is the one price source for image, video and voice. It writes real `cost_usd_millicents`. |
| Credit walls return 402 | Token, image, video and spend caps return **429**, which the client never shows as a wall. | Every plan-limit refusal returns 402 with a `code`. `UpgradeModal` maps the code to its copy and shows **Buy credits** next to **Upgrade**. |

### 7.2 Duplicates to remove in the same pass

1. **Due-schedule selection:** 4 sweeps (`runDueTriggers`, `runDueReports`, `runQaExplorationSweep`, `runDueCeremonies`) plus `SCHEDULE_SOURCES` → one `dueSchedules` source.
2. **Credit-pack flows:** comms, Spawn and replay each have their own catalog and start/complete top-up → one `prepaidPacks` primitive, with each product a data entry.
   - Replay's own FIFO expiry moves into `prepaidBalance`, which gains expiry.
   - Spawn's denomination becomes `ai_credits`.
3. **Price tables:** `toolDefinitions.ts:156`, `costForecastRoutes.ts:36-45` and the voice-clone env rate → `packages/model-catalog` plus `mediaCost`.
4. **Meter key unions:** `meters.ts` (api), `builderforceApi.ts:2820` and `UsageMeter.tsx` → one `meterRegistry` contract.
5. **Email:** `approvalNotifier.sendEmailNotification` calls Resend directly from 7 call sites → route it through `EmailProvider`. The fallback chain becomes an ordered list (Cloudflare → Resend → SendPulse).
6. **WebSocket room boilerplate** (accept, listeners, JSON guard, join/announce, 426 and `/broadcast` handling) in 4 DOs → one `HibernatingRoom` base. `PeerRelay` rehydrates from socket attachments.
7. **Database size SQL:** `storagePressure.ts` and `platformHealth.ts` → one query.
8. **Gate markers:** `batchWorkMarker.ts` is a second KV autosuspend gate → fold it into the work indicators.
9. **Event inserts that bypass `creationGraphWriter`:** `creationSessionRoutes.ts` (3 sites), `prospectActions.ts` (2) and `sellMotionService.ts` (1) → route them through the writer.
10. **Direct sweep calls:** `adminRoutes.ts:1576`, `releaseNoteRoutes.ts:260/269` and the nested retention call in `storagePressure.ts:221` → all go through `runOperation`, so each run is recorded.
11. **`DeployRunsPanel`'s hand-rolled 5-second poll** → `usePolledResource` at 60 seconds.
12. **The walkthrough signals in §0.3** (D, P, B, G and O). Each is closed in the phase its row names, and the phase's DONE.md entry records the count it reached.

### 7.3 Deleted

- **Cron machinery:** `[triggers]`, `scheduled()`, the cron gate and floor (`evaluateCronGate`, `openCronTick`, `FLOOR_*`, `FREQUENT_TICK_MS`), `CADENCE_BY_CRON`, `cadenceForCron`, `sweepsForCadence`, `CronPanel.tsx`, `CRON_FLOOR_INTERVAL_MS`.
- **Old limits:** `mediaCredits.ts`, `mediaCreditGate.ts`, `IMAGE_TOKEN_COST`, `VIDEO_SECOND_TOKEN_COST`, the image-credits override end to end (its column is dropped in the contract push), `stageSandboxLedger.ts`, `reconcileAiCredits.ts` and the `ai-credit-reconcile` operation.
- **Pricing leftovers:** the premium daily cap (credits replace it), `TenantService.publicPricingContract`, the `pricing.planFeatures` catalog arrays, `api/_neon-vacuum.mjs`.
- **Stale text:** "512 MB" comments, dollar amounts in env comments, and the "$29 / seat" docs-site pages.
- **Renamed:** `tokenDailyLimitOverride` → `tenantUsageOverride`. Its name currently collides with the per-host `tokenDailyLimit`.

### 7.4 God files not grown

New logic goes in new modules. These files are split where they are touched:
- `PlanLimits.ts` (638 lines) → a limit table, guest limits and one generic resolver.
- `cronSweeps.ts` (1,197) → `operations/groups/*`.
- `adminRoutes.ts` (2,997): the cron routes move out.
- `EmailService.ts` (1,050): providers move to `emailProviders.ts`.
- `PricingPageClient.tsx` (532): the comparison table moves into its own component.
- `AgentHostRelayDO.ts` (732): moves onto the shared room base.

These files only shrink:
- `usageLedger.ts` (772): the credit debit lives in `credits/creditLedger.ts`.
- `builderforceApi.ts` (9,450): meter types move to the contract.

### 7.5 Phases

The phases are ordered by dependency. Each one goes to Sonnet implementers working on separate files, ships with tests, and is not compiled, per the current strategy.

| Phase | Scope | Depends on | Review |
|---|---|---|---|
| **0a. Correctness fixes** (§0.4) | The 12 bugs in §0.4: usage through `toLlmUsage`, tiered `priceForUsage`, an unpriced flag, metering for `/v1/responses`, the shared gate pipeline for `/v1/messages`, Stripe through `stripePost` with idempotency keys, cron-string handling, the DO leaks, and gate errors reported. Each fix has a `regression:` test. | none | Opus (billing; storage format of usage rows) |
| **0. Extractions, no behaviour change** | Split `PlanLimits`. Add `meterRegistry`. Add `dueSchedules`. Add `prepaidBalance` expiry and `prepaidPacks`, migrating comms, Spawn's catalog and replay. Generalise `EmailProvider` and remove the approval-notifier bypass. Add the shared size query. Add the `HibernatingRoom` base and `PeerRelay.rehydrate`. Add a shared container base with an `onStart`/`onStop` time recorder. Remove the price-table duplicates. Existing tests run unchanged. | none | Opus (cross-package; ledger storage) |
| **1. Operations replace crons** | Split the registry into `OperationDef` groups. Add `runOperation`, `operation_runs` (expand migration plus its `SWEPT_TABLES` entry) and `workIndicators`. Wire about 15 event/lazy hooks. Approval expiry is computed on read. Add the per-tenant dispatch window. Add `operationsRoutes` and the Operations page with `MarginStrip`. Delete the §7.3 cron items. Add "runs when an operator processes due work" copy to monitors, reports, campaigns, workflow schedules, webhook retries, reminders, collections and job alerts. | 0 (`dueSchedules`) | Sonnet; Opus for the migration |
| **2. Credits, Auto and container minutes** | Add `mediaCost`, `creditLedger.debitForUsage` and the monthly grant with expiry. Add the credit pack as a `purchaseRegistry` entry. Add the Auto route with a 5-hour window on `TenantRateLimiterDO`, and remove paid overflow for Free. Add `runNeedsShell` in `RunSandboxHost.prepare`, and the container-minutes meter and gate. Make every limit refusal a 402 with a code, and update the `UpgradeModal` copy. Move Spawn onto credits, with a credit-based trial. Remove the old token, image, video and sandbox limits. | 0 | Opus (billing; storage format) |
| **3. Storage caps and retention** | Add the `PlanLimits` storage and retention fields. Add `tenantStorageRegistry` (with parent-table joins), the `tenant-storage-usage` operation and the `tenant_storage_usage` table with notify timestamps. Add `assertTenantStorageAvailable` as middleware plus the in-writer call. Route the bypassing inserts through `creationGraphWriter`. Add plan-based purge in `retentionPurge` (with autovacuum migrations). Send the 80% and 100% emails. Add `StorageCapWall`. Raise the platform ceiling to 1 GB. | 0 | Opus (migrations, write-path guard) |
| **4. Cloudflare cost** | Move the 4 room DOs onto hibernation, with auto-response pings and the `setInterval` removed. Move presence into `AgentHostRelayDO`, plus an `agent_hosts.connected` column (expand). Add `ManagedAgentHostContainerDO` on `basic` (v15 migration; re-provision on next start). Set `sleepAfter` to 3 minutes. Set `CACHE_L2_KV=true`. Add the `[[send_email]]` binding and `CloudflareEmailProvider`. Reduce polling (deploy runs; merge the VS Code extension's chat sync and presence; batch activity every 5 minutes; locate the agent-runtime 1-second poll and replace it with a push). Add the `.accept()` guard. | 0 (room base, email chain) | Opus (cross-package: api, VS Code extension, agent-runtime) |
| **5. Grandfathering, pricing and terms** | Switch Stripe price ids to the new prices (Pro $15/$144, Teams $12/$120 with a 3-seat minimum, AgentHost $39) and move existing subscriptions at renewal. Update every page in §7.7. Add `limits_effective_from`, `LEGACY_PLAN_LIMITS` and `resolveTenantLimits`. Add structured pricing rows, the catalogs in 5 languages, the JSON-LD, and the docs-site fixes. Add legal render tokens and the terms text. Add the `plan-change-notice` operation and template. Clean up stale comments. Publish an `improvement` release note. | 2, 3 | Opus (migration; contract) |
| **7. Builderforce API** (§8) | `api_usd` balance and top-ups, billed-cost capture, `builderforce/auto` with baseline and savings share, per-key budget and rpm, `apiPriceCard`, API pricing tab, docs-site API section, release note and launch post. | 0, 2 | Opus (billing, ledger, keys) |
| **8. Compare pages** (§9) | `competitorPricing.json`, the guard extension, `ComparePriceTable`, the `builders` arena, 10 leaf pages, Pricing rows, `compare-price-review` operation, 2 new posts and price embeds in 25 existing ones. | 5, 7 | Sonnet |
| **6. Contract push** (second deploy) | Drop `image_credits_daily_limit` and the retired columns. Make `agent_hosts.connected` and `limits_effective_from` NOT NULL where intended. | 1–5 deployed | Opus |

Phases 1 and 4 can run in parallel with 2 and 3 once Phase 0 lands, because their files do not overlap. Every phase follows the code-all strategy: code and tests are written, then the work stops for the user-triggered review.

### 7.6 Open points to verify during the build (none block the design)

- The agent-runtime "1 s poll" was not found by grep. Phase 4 locates it, or records that it is gone.
- Whether `basic` (1 GiB) fits the agent container image. If it does not, re-cost §1.4 for `standard-1` with idle sleep before shipping.
- What keeps a managed host warm today after provisioning.
- Whether chats and canvas sessions can be deleted from the UI (needed for "delete keeps working").
- How embeddings usage is costed.

### 7.7 Content that states prices or allowances (swept 2026-12-05)

The `/pricing` page, its JSON-LD offers and the Spawn price grid read prices from the API, so they follow the new numbers once the sources of truth change. Everything below is hand-written and changes in Phase 5. Past release-note migrations are history and are not edited; the new `improvement` release note explains the change.

| Where | What it says today | Change |
|---|---|---|
| **Sources of truth:** `TenantService.PRICING:62-80`, `pricingConfiguration.ts:53,66-68` | Pro $29/$290, Teams $20/$192 min 5, AgentHost $49; plan features "1M tokens / day", "Up to 3 AgentHosts" as English text | New prices. `PRICING` is deleted (§7.1); feature rows come from `PlanLimits`, in 5 languages. |
| **`PlanLimits.ts`** | tokens, images, video seconds, cloud runs | §2 fields. |
| **docs-site** `link/pricing.md` (28 lines) | Free / Pro **$29/seat** / Enterprise; "1,000 / 50,000 LLM requests a month"; up to 25 members; "$3–5 per 10k requests"; 7-day / 90-day chat history | **Rewrite** from §1.5 and §2: Free, Pro, Teams, Managed AgentHost, credits, Auto, packs, data caps, retention, the cap wall. |
| **docs-site** `link/go-to-market.md:93-213` | "$29/seat/mo, $23 yearly", "1,000 LLM requests", MRR projections at $29 | Update the prices. The MRR projections are internal planning on a public docs site: **move them to `docs/` (private)**. |
| docs-site `link/index.md:36` | "Free / Pro / Enterprise tiers, LLM add-ons" | "Free, Pro and Teams; AI credits". |
| **Blog** `build-roblox-games-by-talking.md:75,88` + de/es/fr/zh (10 lines) | "50,000 tokens, about four builds", "$10/$20/$50/$100 packs… a $10 pack is about eighty builds" | Credits wording; the build counts come from the new Spawn constants. |
| Blog `studio-makes-the-images-your-app-needs.md:95` + de/fr/zh | "daily image credits" | "AI credits". |
| Blog `make-video-scenes-and-movies-on-the-canvas.md:50` + 4 locales | "daily video allowance" | "AI credits". |
| Blog `hired-video-vs-linkedin-recruiter-2026-comparison.md:15` + de/zh | "monthly AI token allowance" | "monthly AI credits and unlimited Auto". |
| **i18n** `en.json` (about 75 keys, ×5 catalogs): `pricing.planFeatures`, `pricing.anonBannerDesc`, `home.pricingTeaser`, `home.faq`, `marketing.content.faq.pricing`, `usageMeter.meter.*`, `brain.allowance.*`, `board.allowance.*`, `manager.autonomyPaused.*`, `insights.autonomy.gate.*`, `creationCanvas.scene.engineCloudHint`, `spawn.*` | token / image / video / cloud-run counts, "1 AgentHost", "50,000 tokens" | Credits, container minutes, storage; counts read from the API, never typed into copy. |
| Admin i18n + `adminApi.ts:86,94,1092,1111`, `TenantPaidOverflowCapEditor`, `TenantPremiumCapEditor`, image-credit override | "free $0.50/day", "$10/day", "Daily image credits" | **Deleted** with the overflow, premium cap and image override (§7.3). |
| API strings `costForecastRoutes.ts:114,116`, `tenantTokenAvailability.ts:313-319` | "Upgrade to Pro for a 1M token/day limit" | Replaced by the 402 upgrade-or-pack codes (§7.1). |
| **Email** `spawnParentEmail.ts:42,62` + 4 locales | "{{Tokens}} tokens", "packs from $10" | Credits wording. |
| **Design file** `.design/Main.dc.html:446-472` (and its copy in `builderforce-founder-site.html`) | "$29 /month", "$20 /seat/month" | New prices. |
| `register/page.tsx:10`, `en.json:7477` | "14-day Pro trial" | Kept; the trial uses the new Pro allowance. |
| Code comments: `env.ts:595-599`, `StripeProvider.ts:18-22`, `payment/index.ts:13-16`, `schema/agents.ts:121`, `managedAgentHostRoutes.ts:4`, `spawnMembership.ts:2`, `PlanLimits.ts:213,251` | old dollar amounts and run counts | Remove the amounts (a comment must not restate a price). |
| `PricingPageClient.tsx:386` | seat slider `max={50}`, minimum from the contract | No change; the 3-seat minimum comes from the pricing document. |

**Spawn in the credit unit.** The $1.99 membership stays; it is already the lowest price in its market. Packs become $10 / $20 / $50 / $100 → 1,000 / 2,000 / 5,000 / 10,000 credits, with no bonus (§2.1). The trial is no longer `PLAN_LIMITS[FREE].tokenMonthlyLimit`, which §2 removes: it becomes its own constant, `SPAWN_TRIAL_CREDITS = 150` (at most $0.45 of vendor cost), and "about N builds" divides by a typical build's credit cost from the usage ledger.

## 8. The Builderforce API: pay-as-you-go pricing

**What exists (mapped 2026-12-05).**
- `POST /llm/v1/chat/completions`, `/v1/messages`, `/v1/responses`, `/v1/embeddings`, `/v1/models` and `/v1/catalog`, authenticated with `bfk_*` keys from `tenant_api_keys` (Settings → API keys). External callers can use it today, but only through a tenant plan's token caps.
- **The router is already built**, though it has no public name. When `modelStrict` is unset, `body.model` is only a hint. `resolveRouting` picks a pool, then reorders it on these signals:
  - task class (`classifyTask`: lexical first, the free pool second);
  - role and arc stage;
  - context-window fit;
  - learned rankings from `run_model_outcomes`;
  - catalog price, for cost-first calls.
- **The "pennies" already exist:** `PREMIUM_REQUEST_SURCHARGE_MILLICENTS = 1_000`, one cent per request, at `usageLedger.ts:66`. The UI says "billed at OpenRouter cost plus 1¢ per request" (`en.json:322, 18078, 18082`).

**Defects found** (fixed in Phase 7, logged in the Gap Register):
1. **No code collects LLM or surcharge spend.** Nothing turns `llm_usage_log` cost or the 1¢ surcharge into a Stripe charge or a ledger debit; `addInvoiceItem` is used only by extension billing. The surcharge is recorded and never billed.
2. **Recorded cost is an estimate.** `computeRecordedCostMillicents` multiplies catalog price by tokens. OpenRouter's billed `usage.cost` is never read, and the UI admits it ("Cost is estimated from catalog per-token prices").
3. **No per-key budget or rate limit.** Rate limits are per tenant (`TenantRateLimiterDO`), and per-key usage is reporting only.
4. **No public documentation for `/llm/v1`.** The docs-site gateway pages describe the local agent-runtime gateway.

### 8.1 What the market charges (researched 2026-12-05)

| Gateway / router | Token price | Fee | BYOK | Routing |
|---|---|---|---|---|
| OpenRouter | provider list | **5.5% on credit purchases, $0.80 minimum** | no fee up to a monthly list-price allowance | provider fallback, not task routing |
| Requesty | provider list | **5% markup on tokens** | yes | basic |
| Vercel AI Gateway | provider list | **none** | no fee | none |
| Cloudflare AI Gateway | provider list | none; 5% on unified-billing credits | free | none |
| Portkey | provider list | subscription, about $49/mo, with request overages | yes | rules |
| Not Diamond, Martian | n/a | **custom / enterprise only** | — | task routing, the closest match to ours |

Pass-through is a commodity priced at 0–5.5%. **Task routing is the part nobody sells self-serve at a published price.** That is where our margin goes.

### 8.2 The price card

An API account is any tenant, Free included. It carries a **prepaid USD API balance**: a new `ledger_entries` denomination, `api_usd`, using the `prepaidBalance` primitive with 12-month expiry from Phase 0. In-app AI credits (§2.1) and the API balance are separate wallets. In-app credits already price in the product's 70% margin, while API customers pay for tokens.

| Product | How it is called | Price |
|---|---|---|
| **Pass-through** | `model: "<vendor>/<model>"` with `strict: true` (the public name for `modelStrict`) | the vendor's **billed** cost + **5.5%** (OpenRouter's fee, passed on at cost) + **1¢ per request** |
| **Builderforce Router** | `model: "builderforce/auto"`, optionally with `baseline: "<vendor>/<model>"` | the routed model's billed cost + 5.5% + 1¢ per request + **25% of what routing saved against the baseline**. **The total never exceeds what the baseline model would have cost** (plus the 1¢), so routing can only save money. |
| **BYOK** (the tenant's own provider keys or connected subscription) | either of the above | tokens $0 from us. **Free plan:** the 1¢ request fee applies (the BYO service fee, §2.2). **Paid plan:** no request fee. The router's savings share applies on any plan when `builderforce/auto` is called. |
| **Free models** (`:free`, Workers AI) | either | $0 tokens + 1¢ per request; rate-limited per key |
| **Volume** | automatic | requests past 100k in a calendar month: **0.5¢**; past 1M: **0.2¢**. Each tier's fee is at least 0.5% of the call's vendor cost, so a frontier call never runs at a loss. |

- **Top-ups:** $10 minimum. Auto-reload is **opt-in**, with a monthly ceiling the owner sets. This is the one place auto-charging is allowed, because API customers expect it; plans keep the no-overage rule.
- **No free credit**, so the Free plan stays at $0 cost. Free models plus the 1¢ fee give a $10 top-up 1,000 requests to try the API.
- **Baseline:** when `baseline` is omitted, the key's default baseline applies. Each key has one, set when the key is created; the platform default is the strongest model in the role's pool. Savings are computed on the actual input tokens and the routed output tokens. The router's fee and savings are returned per call in headers (`x-builderforce-routed-model`, `x-builderforce-baseline-cost`, `x-builderforce-saved`) and appear on the usage page.

### 8.3 Margin

The 1¢ request fee is where pass-through makes its money; the 5.5% only covers OpenRouter's fee. Stripe takes about 4.4% of revenue: 2.9%, plus $0.30 spread over a $20 average top-up.

| Average vendor cost per request | Margin at 1¢ | at 0.5¢ (volume) | at 0.2¢ (volume) |
|---|---|---|---|
| $0.001 (budget model, short chat) | 86% | 78% | 61% |
| $0.003 (typical) | **72%** | 57% | 34% |
| $0.01 (mid model, long context) | 44% | 28% | 12% |
| $0.05 (frontier) | 12% | 4% | **−1%** (the 0.2¢ tier needs a floor: the fee is at least 0.5% of vendor cost) |

The router adds 25% of the savings on top, at almost no cost to us: the classifier is lexical plus a KV table, and falls back to the free pool. A call routed from a $0.01 baseline to a $0.002 model earns 1¢ + $0.002 = $0.012 against $0.002 of vendor cost. **The API is therefore not held to the plans' 70% floor per call. The target is 70% blended across routed and pass-through traffic.** The Operations margin strip (§4) shows the API as its own line, so the blend is visible.

### 8.4 Build (Phase 7, after Phase 0 and Phase 2's ledger work)

- **Billing:**
  - Read OpenRouter's billed `usage.cost` (`usage: { include: true }`) and the direct vendors' usage. Record it with `cost_source: 'billed' | 'estimated'`.
  - Debit `api_usd` per call, right after the `llm_usage_log` row is written. They are separate writes, because the wallet and the usage log live in different databases (amended 2026-12-07; see §8.5).
  - At zero balance, return 402 `api_balance_exhausted` with a top-up link.
  - Stripe checkout for top-ups goes through `purchaseRegistry` (`ONE_OFF_SETTLERS`); auto-reload goes through a saved payment method.
- **Router as a product:**
  - Register `builderforce/auto` in `/v1/models` and `/v1/catalog`.
  - Add `strict` and `baseline` to the request contract.
  - Add the per-key default baseline, plus `monthly_budget_cents` and `rpm` on `tenant_api_keys`. The rate limiter keys on the API key as well as the tenant.
  - Add one `apiPriceCard` module that both the debit and the public price page read.
- **The 1¢ constant** moves into `apiPriceCard`. The in-app premium surcharge is deleted, because in-app usage moves to credits (§2.1). Its three catalog strings and `PremiumModelUnlock` copy are rewritten.
- **Pages and docs:**
  - `/pricing` gets an **API** tab that reads `apiPriceCard`.
  - The docs-site gets an API section: quickstart, authentication, models, `builderforce/auto` and baselines, pricing, limits and headers.
  - `/compare` gateway arena: see §9.
- **Release note and launch post:** a release note (category `new`, since the public router is a new capability) and the launch blog post (§9.4 #2).
- **Tests:**
  - The debit equals the billed cost × 1.055 plus the fee tier.
  - The routed total never exceeds the baseline plus the fee.
  - A zero balance returns 402, and so does a key over its budget.
  - BYOK on a Free account debits only the fee. BYOK on a paid account debits nothing, except the savings share on `builderforce/auto`.
  - The volume tiers switch at 100k and 1M requests.
- **Review:** Opus (billing, ledger, auth on keys).
- **Collection:** see §8.5. Without it, every number above is recorded and never paid.

### 8.5 Collecting the money (Phase 7; the plan that closes defect 1)

**Today nothing is collected.** `llm_usage_log` records a cost and a 1¢ surcharge per premium request, but no code turns either into a ledger debit or a Stripe charge. Plan subscriptions are the only revenue that is actually collected. The end state is **prepaid everywhere**: money arrives before usage, every chargeable call debits a wallet at the moment it is recorded, and nothing is billed after the fact. That gives us no invoices to chase, no dunning, and no bad debt beyond chargebacks.

**1. One charge rule, computed once per call.**
- A pure `chargeFor(call, account)` lives in the `apiPriceCard` module. It returns a list of charge lines: `{ wallet: 'credits' | 'api_usd', amountMinor, reason: 'tokens' | 'request_fee' | 'byo_service_fee' | 'savings_share' | 'container_minutes' }`.
- It reads the plan, the surface (in-app or API), whether the call was BYO-funded (`byoFunded` / `byo_provider`, already stamped on the usage row), the billed cost, and the volume tier.
- The in-app credit debit (§2.1), the BYO service fee (§2.2) and the API price card (§8.2) are all lines of this one function. No route computes a price itself.

**2. Reserve, then settle, in the ledger.**
- **Before the vendor call:** place a hold on the wallet for the call's maximum: the price of `max_tokens` output plus the prompt at list price, plus the fees. When the hold cannot be covered, return 402 `api_balance_exhausted` on the API, or show the upgrade-or-pack wall in the app. Auto calls skip the hold.
- **After the call:** settle right after the `llm_usage_log` row is written. The two cannot share a transaction, because the ledger and the usage log are in different databases (amended 2026-12-07). Correctness rests on two things: the debit is idempotent on the usage row id, and `billing-reconcile` lists any usage row that has no debit. Write the debit lines from `chargeFor` using the billed cost (`cost_source: 'billed'`, or `'estimated'` for a vendor that reports none), and release the rest of the hold.
- **Idempotency:** the debit's key is the usage row id, so a retried write never debits twice.
- **Streams:** settled when the stream closes. A client that disconnects is charged for the tokens the vendor billed.
- **Failed calls:** a vendor 5xx, our own error, or a timeout before the first token releases the hold and charges nothing. A 4xx caused by the caller's request is charged the request fee only, and only on the API. That stops retry floods from being free.
- **Holds** expire after 10 minutes, so a crashed worker cannot lock a balance. Holds are released lazily on the next wallet read, because there are no crons (§3.1).

**3. Funding the wallets (Stripe, through `purchaseRegistry`).**
- **Credit packs (in-app) and API top-ups** use Stripe Checkout one-off payments, registered in `ONE_OFF_SETTLERS`. The `checkout.session.completed` webhook credits the wallet, using the Stripe event id as the idempotency key. Packs expire after 12 months (`prepaidBalance` expiry, Phase 0). Stripe Tax applies at checkout.
- **Plan allowances** are granted on `invoice.paid` for the subscription period, as a grant entry that expires at the end of the period (no rollover, §2.1). A failed renewal grants nothing, so the plan's paid models stop at zero, and Stripe's own subscription retries handle the dunning.
- **API auto-reload** is opt-in. It uses an off-session PaymentIntent on the saved card when the balance falls below the owner's threshold, capped by a monthly ceiling. A declined charge turns auto-reload off and emails the owner. Usage then stops at zero like any prepaid balance.
- **Refunds and chargebacks:** the `charge.refunded` and `charge.dispute.created` webhooks write a negative entry. A wallet driven below zero blocks paid usage until it is topped up again. Auto keeps working.

**4. What the customer sees.**
- The usage page lists every charged call: model, tokens, billed cost, fee lines, and wallet. The API returns the same lines in the `x-builderforce-*` headers.
- A monthly statement email shows opening balance, top-ups, debits by reason, and closing balance. It is sent when the owner opens Billing or at the first debit of a new month, not by a cron.
- Stripe receipts cover every top-up and pack purchase.

**5. Reconciliation (a manual Operations task, §4).**
- `billing-reconcile` compares one period's ledger debits with what the vendors actually billed us (OpenRouter's credit spend, and the direct vendors' usage exports).
- It flags any provider whose drift exceeds 2%, and lists usage rows that have no debit. Those are the "recorded but never billed" class this section closes.
- The Operations margin strip (§4) reads the same ledger, so the margin and the revenue come from one source.

**6. Retired in the same pass:** the premium surcharge accrual that was recorded and never billed (`PREMIUM_REQUEST_SURCHARGE_MILLICENTS`, `usageLedger.ts:66`), and any per-route price arithmetic `chargeFor` replaces. Rows from before the cutover keep their recorded cost as history and are never charged retroactively.

**Tests:**
- `chargeFor` gives the right lines for each plan × surface × BYO combination. On Free with BYO it gives the fee only; on a paid plan with BYO it gives nothing, except the savings share on `builderforce/auto`.
- A hold above the balance returns 402.
- A replayed settlement debits once, and a usage row whose debit failed is listed by `billing-reconcile`.
- A failed vendor call charges nothing.
- A Stripe webhook replayed twice credits once. A refund drives the wallet negative and blocks paid usage.
- An expired hold is released on the next read.
- Reconciliation flags a usage row that has no debit.
- **Review:** Opus (billing, ledger, webhooks).

## 9. Competitor comparison pages with prices

**Today.** `/compare` and `/compare/{slug}` already exist (`lib/content/compare.ts`, `CompetitorMatrix`, `CompareArenaTabs`, 30 leaf pages). They are built **criteria-first and state no vendor price**: any sentence that states a vendor fact needs a record in `compareVendorFactSources.json` (source URL, date observed, reviewer, `reviewBy` at most 30 days later), and `scripts/check-compare-vendor-facts.mjs` fails CI once a record expires. The file is empty today. The four `builderforce-vs-*` blog posts avoid prices for the same reason.

**End state.** Prices go into the comparison as **data with a source per number**, never as numbers typed into copy, so the 30-day review stays enforceable.

### 9.1 Data

- **`competitorPricing.json`** (new, next to `compareVendorFactSources.json`), one row per competitor:
  `{ key, entryMonthlyUsd, entryYearlyMonthlyUsd?, teamSeatMonthlyUsd?, teamMinimum?, unit: 'dollar-credits' | 'credits' | 'tokens' | 'quota' | 'requests' | 'markup-percent', includedNote?, markupPercent?, source, observed, reviewer, reviewBy }`.
  `check-compare-vendor-facts.mjs` reads it with the same expiry rule. Numbers are formatted per locale; only the labels live in the catalogs.
- **Builderforce's own column** reads the public pricing contract (`GET /api/pricing`, Phase 5) and the API price card (§8), never a typed number, so it cannot drift from what checkout charges.
- **Re-checking prices is a manual operation** (`compare-price-review`, mode `manual`, §4). It lists rows whose `reviewBy` is within 7 days and links each source. The operator confirms "unchanged" (new `observed` and `reviewBy`) or edits the price in a PR, because the JSON ships in the frontend bundle and is the only input (built 2026-12-06: no confirmation table, so CI and the data can never disagree). This replaces a calendar reminder and fits the no-cron rule. Until confirmed, an expired row fails CI, so a stale price cannot ship. Beyond the §9.1 shape, a row may carry `markupBasis` (`tokens`, `credit-purchases` or `unified-credits`) so a gateway percentage lands in the right row, and `entryMonthlyUsd` is omitted for a vendor with no subscription price.

### 9.2 Arenas and pages

| Arena | Change | New leaf pages (`/compare/{slug}`) |
|---|---|---|
| `agentic` (AI coding agents) | Split Cursor and Windsurf into two columns, since their prices now differ. | `windsurf` |
| **`builders` (new, AI app builders)** | Lovable, Replit, v0, Bolt, Base44. Categories: idea to running app, where it runs, who owns the code, team workflow, **pricing**. | `lovable`, `replit`, `v0`, `bolt`, `base44` |
| `gateway` (LLM gateways) | Add Requesty, Vercel AI Gateway, Cloudflare AI Gateway and Not Diamond (router). Builderforce's column reads `apiPriceCard` (§8). | `requesty`, `vercel-ai-gateway`, `cloudflare-ai-gateway`, `not-diamond` |

Every arena gets a **Pricing** category in `CompetitorMatrix`, with these rows: entry price, team price per seat, team minimum, what is included, what happens at the limit, and whether a cheap default model is included. The gateway arena uses gateway rows instead: token markup, top-up fee, BYOK fee, routing fee, free allowance.

### 9.3 Components (one each, reused)

- **`ComparePriceTable`** (new, presentational; data from a `useComparePricing` hook over a typed client). It renders the Pricing rows for one arena or one competitor, with a "Prices checked {date}, source" footnote per cell. It is used by the leaf pages, by the arena tab and by a "How we compare" strip on `/pricing`, with no edits between them. It must work in both themes and at 360 px; the table scrolls sideways, and the first column stays pinned.
- **Leaf pages** reuse `CompetitorMatrix` and `MarketingFaq` and add `ComparePriceTable` for that competitor. Each new slug gets a `COMPETITOR_SEO` row; the existing check fails any column without one.
- **Structured data:** `competitorCompareSchema` gains Builderforce's `Offer` rows from the same contract. Competitor prices are not emitted as structured data.

### 9.4 Copy and blog

- **Catalogs:** labels, category names, row names, FAQ and SEO copy for 10 new pages in all five catalogs (real translations). No number appears in catalog text.
- **New blog posts** (5 locales each, using the `run-your-app-on-the-canvas.md` template: the gap, `bf-figure` compare visuals, "Where it sits in the method"):
  1. `builderforce-vs-lovable-replit-v0` (the app-builder arena);
  2. `llm-api-pricing-pass-through-vs-routing` (the §8 API against OpenRouter, Requesty and the gateways).
  Prices in posts are shown by a `ComparePriceTable` embed, not typed, so a post never goes stale.
- **Existing `builderforce-vs-*` posts** (Copilot, Cursor and Windsurf, Claude Code, Devin, best-agents-compared; 25 files) gain the same embed under a "Price" heading. Their criteria-first text stays.

### 9.5 Phase

This goes in **Phase 5** (pricing). It depends on the public pricing contract and the §8 price card. Review: Sonnet. The guard script change and the new operation are small.
