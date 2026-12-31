# @builderforce/qa-e2e — Agentic Tester runner

The **execution surface** (browser runner) for the Agentic Tester agent. The
product — config, scheduling, results — lives in the platform; this image is the
managed Cloudflare Container the platform dispatches to drain the queue:

```
capture (frontend) → heatmap + schedule (api: /api/qa/*) → dispatch (QaRunnerContainerDO) → THIS RUNNER → findings (api → Observability ▸ Agentic QA)
```

## Two modes

The harness uses the platform-injected `BF_AGENT_TOKEN` or signs in as the configured operator to access the QA API. What it then tests
depends on `BF_PROJECT_ID`:

### Self-test (no `BF_PROJECT_ID`) — test the Builderforce app itself

1. **`global-setup.ts`** logs into the auth API and writes `.auth/state.json`
   with the operator tokens in both `localStorage` and cookies. Every spec runs
   already-authenticated.
2. **`pull-tests.ts`** fetches `status=active` specs and writes them to
   `tests/generated/<slug>.spec.ts`.
3. **`playwright test`** runs `tests/smoke.spec.ts` (baseline) + the generated
   specs against `BF_BASE_URL`.
4. **`report.ts`** POSTs one run per spec to `/api/qa/runs`.

### Project (`BF_PROJECT_ID=<id>`) — test a customer project's site

1. **`pull-tests.ts`** calls `GET /api/qa/projects/:id/runner-bundle` → the
   project's **target URL**, its **active per-persona tests**, and the redacted
   **credential library**. It writes the target URL to `.auth/config.json`.
2. For each persona a test needs, it fetches the decrypted secret
   (`GET /api/qa/credentials/:id/secret`) and **`persona-login.ts`** drives the
   site's own login form, saving one `storageState` per persona
   (`.auth/cred-<id>.json`).
3. Each generated spec gets a `test.use({ storageState })` injected so it runs
   **as its assigned persona**. (The static `smoke.spec.ts` is skipped.)
4. **`report.ts`** attributes each run to its project + persona via
   `.auth/tests.json` and POSTs to `/api/qa/runs`.

> Configure targets + personas in the app: **Observability ▸ Agentic QA**, pick
> the project, add a Target (root URL) and Credentials (logins). Passwords are
> AES-GCM encrypted at rest; the harness retrieves them over TLS only to type
> into the site's login form (arbitrary sites have no token API to inject).

## Local run

```bash
cp .env.example .env   # fill in BF_QA_EMAIL / BF_QA_PASSWORD (+ BF_PROJECT_ID for project mode)
(cd .. && pnpm install --filter "{./qa-e2e}...")   # one pnpm workspace: install from the repo root
npx playwright install chromium
npm run ci             # pull → test → report
```

Or step by step: `npm run pull`, `npm test`, `npm run report`.

A failed test leaves a screenshot in `playwright-report/`. A local run also keeps a trace of the first attempt; a CI run
records none, so reproduce the failure locally to get one. Specs that call the workspace API use `workspaceFetch`
(`src/canvasSyncChecks.ts`).

`playwright.anon.config.ts` runs the guest cases with no account. Cases that need one then fail or skip.

## Configuration

Local commands load `qa-e2e/.env`. Exported environment variables take precedence.
For unattended operator sign-in, set `BF_QA_EMAIL` and `BF_QA_PASSWORD`. In GitHub Actions, the **Authenticate and load QA specs** step logs the Builderforce user ID returned by password sign-in before workspace selection. Use that ID in member administration to identify the account if setup stops at a terms check. Manual QA runs report failure when setup or Playwright fails. Automatic post-deploy runs remain advisory.
For Canvas sync tests, set the repository variable `BF_QA_TENANT_ID` to a dedicated QA workspace where the account already has Contributor or higher access. With no value the harness uses the default workspace. A Contributor can sync boards and nothing else; Viewer accounts can read but receive `403 destination_bind_forbidden` on sync pushes. Selecting a workspace does not grant permissions. In GitHub Actions the sign-in also logs the workspace ID and role it uses; when that role is below Contributor it warns and lists the IDs and roles of the account's workspaces that are Contributor or higher, one of which can be the value of `BF_QA_TENANT_ID`. The harness never switches workspace by itself. Specs that push canvas sync can check `canPushCanvasSync(role)` from `src/workspaceRole.ts`.

For OAuth or MFA, set `BF_QA_BROWSER_LOGIN=1`, `BF_QA_EMAIL` and `BF_BASE_URL`.
Run `pnpm run auth` and complete sign-in and workspace selection in the Chromium window. The harness checks the account
with the API and exchanges its web token for a workspace token. Set `BF_QA_TENANT_ID`
to select a specific workspace. Each independent sign-in opens its own window, so use
`pnpm exec playwright test --workers=1` for interactive runs.

For the production Builderforce.ai project, set `BF_BASE_URL=https://builderforce.ai`
and `BF_PROJECT_ID=1`. The auth command verifies project access with the workspace
token before saving browser storage state.

In project mode, the site logins are the project's **Credentials**
(personas), managed in-app, not env vars.

## How it's run in production (no CI)

This is **not** a GitHub Action. The platform owns the lifecycle:

- **Schedule** — a per-project `qa_schedules` row (configured in Observability ▸
  Agentic QA) is swept by the API's `*/5` cron (`runQaExplorationSweep`), which
  enqueues a `qa_explorations` row.
- **Dispatch** — the sweep (and the "Run" button) call `dispatchQaRunner`, which
  mints a short-lived tenant token and proxies `POST /run` to
  `QaRunnerContainerDO` — a managed Cloudflare Container. Its image is the
  self-contained **`api/qa-container/`** (a no-build-step Node port of this
  explorer, wired in `api/wrangler.toml` exactly like `api/container`). No human
  credentials, no CI runner.
- **Drain** — the container claims the exploration, drives the browser, and posts
  findings back to `/api/qa/*`.

This package is the **local-dev mirror**: `npm run explore` runs the same
exploration on your machine (set `BF_AGENT_TOKEN`, or operator
`BF_QA_EMAIL`/`BF_QA_PASSWORD`, in `.env`). Keep its capture logic in sync with
`api/qa-container/server.mjs`.

## Cloud Agents live acceptance

Run `pnpm qa:cloud-agents` from this directory against a dedicated deployed
workspace. From `api/`, run `pnpm qa:cloud-agents:live`. The API's
`pnpm qa:cloud-agents` command runs the offline regressions.

Set `BF_API_URL` explicitly and authenticate with `BF_AGENT_TOKEN` or the
dedicated QA user settings above. Point `BF_CLOUD_QA_REPO_PROJECT_ID` to a QA
project linked to the disposable `BF_CLOUD_QA_GITHUB_REPO` (GitHub `owner/repo`).
Use a project with previews, unattended automation and auto-merge disabled.
Point `BF_CLOUD_QA_NO_REPO_PROJECT_ID` to a separate project without a repo
and set `BF_CLOUD_QA_AGENT_REF` to a named agent configured for the container
runtime. Supply `BF_CLOUD_QA_GITHUB_TOKEN` scoped to the fixture repository
with permission to close fixture pull requests and delete fixture branches.

The spec submits new tickets and verifies first-tick timing, clone branch,
attributed edits, live and late steering, terminal outcomes, usage parity
and sandbox disposal after completion and cancellation. It deletes fixture
tasks and closes PRs and deletes branches pinned to those tasks. Use the test
report to record the deployment revision and execution IDs for three consecutive
passing runs. The separate deployed isolation checklist is in Make's PRD 09.

## In-browser performance harness

`pnpm perf` measures, in a real Chromium, the numbers that were pending a browser harness
(roadmap item 30). It uses `playwright.perf.config.ts` (serial, long timeout, WebGPU flags)
and the specs in `tests/perf/`; there is no login (`global-setup.ts` is not needed), because
the pages are served by the harness's own loopback server (`tests/perf/lib/moduleServer.ts`,
`node:http` only, no new dependency). It serves the built `dist` of the repo's packages with
bare imports rewritten to URLs, so the real engines run unbundled in the page.

```
pnpm perf                                  # all areas
pnpm perf tests/perf/knowledge.spec.ts     # one area
pnpm perf:unit                             # the pure helpers only (no browser)
```

Prerequisites: the packages the pages import must be built (`packages/brain-embedded/dist`, the
installed `@seanhogg/builderforce-webcontainers` and `@seanhogg/builderforce-memory`
under `frontend/node_modules`), and the machine needs internet (model downloads from
Hugging Face and the WebLLM CDN, the BuilderForce Runtime preview relay, the npm package CDN).

| Spec | Drives | Measures |
|---|---|---|
| `inference.spec.ts` | `/page/inference`: `createPageEngineSet` as `frontend/src/lib/brain/localFirst.ts` builds it. Variants `bfi-webgpu`, `bfi-cpu`, `webllm`, `browser` (the built-in Prompt API) | time to first token (model already loaded), decode tok/s, prefill tok/s, peak JS heap, cold download vs warm load, KV prefix reuse on a repeated prompt |
| `webcontainer.spec.ts` | `/page/webcontainer`: `startPreviewRuntime` against the preview relay | cold and warm start-up to a ready preview; Next.js first-page time with `node: { warmWorker }` on and off |
| `knowledge.spec.ts` | `/page/knowledge`: `createKnowledgeMemory` | embedding latency and retrieval p50/p95 at 1k and 10k chunks, exact and HNSW indexes |

**Targets** (reported pass/fail, ~1B Q4 model only, judged on the median):
time to first token < 5 s after load, and decode >= 5 tok/s. A model counts as ~1B between
0.7B and 1.6B parameters; the quantization is whatever the catalog ships and its label is
recorded beside the numbers. A miss is printed, not thrown.

**Results.** Each measurement is the median of N runs and keeps every run. The files are
`perf-results/<timestamp>.json` (git-ignored: the numbers are **machine-specific**, so
compare only runs from the same machine) and a table printed at the end. Each area records
the environment: GPU adapter info, `deviceMemory`, `hardwareConcurrency`, the user agent
and the browser version. An engine or feature that is unavailable here (no WebGPU adapter,
no Prompt API, the relay unreachable, a model that does not fit) is recorded as
`skipped: <reason>`: never a failure, never an invented number.

Knobs (`tests/perf/lib/config.ts`): `BF_PERF_RUNS` (default 3), `BF_PERF_COLD_RUNS` (1; a
cold run is a full model download), `BF_PERF_MODELS_PER_ENGINE` (1), `BF_PERF_MODELS`
(pin `local/<runtime>/<model>` refs), `BF_PERF_RELAY_URL`, `BF_PERF_SIZES` (`1000,10000`).
Browser: `BF_PERF_BROWSER_PATH` or `BF_PERF_CHANNEL=chrome` for a real Chrome with hardware
WebGPU, `BF_PERF_CHROME_FLAGS` for extra flags (e.g. the Prompt API's), `BF_PERF_HEADED=1`.
The bundled headless Chromium usually has no GPU adapter, so the WebGPU rows read `skipped`.

What the numbers do and do not cover:
- Peak JS heap is the page's main-thread heap (CDP `JSHeapUsedSize`). `bfi` runs in a Web
  Worker and WebLLM's weights live in GPU memory, so neither is in it.
- The built-in Prompt API model must already be installed in the browser profile; its
  download needs a user gesture, so an absent model is `skipped`.
- Knowledge numbers use a deterministic feature-hashing embedder (recorded as `embedder`):
  they measure the index and the pipeline, not a neural model's latency.
- Decode rate counts completion tokens after the first (the engine's usage when it reports
  one, else content chunks) over decode seconds.
