# REL — Reliability and Release Engineering

**Priority: P0.** Verified releases and recoverable runs. Too much work is committed, partially tested, unreviewed, unpackaged or undeployed; that process changes before autonomous execution expands.

Part of the [strategic roadmap](../../ROADMAP.md). Entry fields are defined in [00-STRATEGY.md](./00-STRATEGY.md#entry-format).


## Mandatory release pipeline

Static analysis and type checking → unit and contract tests → integration tests → security and malware scanning → WebContainer golden-path tests → autonomous execution acceptance → performance regression tests → package and deployment verification → **publish verified release**. Every stage is required. No release is classified as shipped merely because the code exists on `main`.

Stage-to-job mapping, and the stages that have no job yet: [ACCEPTANCE-GATES.md](./ACCEPTANCE-GATES.md).


## Entries

### REL-01 — Capture current benchmarks and test results

```yaml roadmap
id: REL-01
program: reliability-release
priority: P0
status: done
arc: other
source: PRD-45
dependencies: []
objective: Capture current benchmarks and test results.
acceptance:
  - `docs/roadmap/BASELINE-<date>.md` records pass/fail and duration for every workspace test suite.
evidence:
  - `docs/roadmap/BASELINE-2026-11-30.md` (api, frontend, brain-embedded and every package with a `test` script)
  - Benchmark capture is deprioritized by the operator; only test results are in scope
blocker: null
```

### REL-02 — Fix failing frontend unit tests

```yaml roadmap
id: REL-02
program: reliability-release
priority: P0
status: done
arc: other
source: PRD-45
dependencies:
  - REL-01
objective: Fix failing frontend unit tests.
acceptance:
  - A lockfile install resolves every declared frontend dependency and required source-package subpath in both the frontend test runner and the CI frontend test job.
  - `npm test` in `frontend` exits 0 locally. In CI the frontend guards and all shards of the same Vitest suite exit 0. Record the file and test counts and the CI run link.
evidence:
  - Historical 2026-11-30 baseline: 227 of 848 files and 24 tests failed (`BASELINE-2026-11-30.md`). Current frontend dependencies include the locked memory and engine exports for `./tokens`, `./idb` and `./device`, and the shared MCP SDK is installed.
  - Focused Vitest verified the embedded canvas auth boundary, Shield reason copy, catalog validation and the retired workflow redirect exclusion (4 files, 149 passed). The generated Open Graph cards passed both assertions.
  - Eight corrected fixtures passed 49 assertions. The ratchet fixture passed all 6 assertions on Node 24 after the pure baseline functions moved out of the CLI entry point.
  - Frontend `npm test` on Node 26 passed all 30 guards, then passed 843/853 test files and 7,505/7,527 tests with one teardown error. This run began before the fixture repairs. The repaired modality fixture passed all 10 tests, the knowledge surface passed all 9, and the selected canvas and auth regressions passed all 3. The quota and setup suites passed 13 tests each on Node 24 and Node 26.
  - The first full Node 24 run passed 852/854 files and 7,540/7,542 tests with zero teardown errors. Its two remaining fixtures, token renewal and visitor journey, subsequently passed all 24 focused assertions on Node 24.
  - Final local `npm test` on Node 24.22.3 exited 0 with 30/30 guards, 854/854 files and 7,542/7,542 tests passing. Vitest logged a worker shutdown warning for `evermindEngineGraph.test.ts` and reported no test or process errors.
  - Four release workflow matrix legs now run the full Vitest suite in shards. The four frontend specs implicated in release 46563049943 subsequently passed 37 tests locally in UTC after the calendar and fixture fixes. At 40e78ae2d all four frontend Vitest shards exited successfully, covering 854 files with 7,550 tests passed and 2 skipped. All 30 frontend guards passed. The combined job failed in its separate package tests. See [release run 46569867671](https://github.com/SeanHogg/Builderforce.ai/actions/runs/46569867671).
blocker: null
```

### REL-03 — Run `qa-e2e` in CI

```yaml roadmap
id: REL-03
program: reliability-release
priority: P0
status: in-progress
arc: other
source: PRD-45
dependencies:
  - REL-01
objective: Run `qa-e2e` in CI.
acceptance:
  - Run the advisory qa-e2e workflow after a successful frontend deployment on main. Require a successful Playwright job and record pass and skip counts.
  - When Playwright fails, retain its red job, summary warning and report artifact while allowing the completed release to stand. When no frontend deploy succeeds, skip Playwright.
evidence:
  - [QA run 45835093207](https://github.com/SeanHogg/Builderforce.ai/actions/runs/45835093207) exercised Playwright after deployment. The job recorded 3 passed, 27 failed and 1 skipped. GitHub reports workflow success because the job is advisory.
  - [QA run 46422979993](https://github.com/SeanHogg/Builderforce.ai/actions/runs/46422979993) skipped Playwright after the release skipped frontend deployment.
  - The Studio spec type-checks and Playwright discovers 10 cases locally. A clean post-deploy Playwright job is pending.
blocker: null
```

### REL-04 — Eliminate swallowed CI failures

```yaml roadmap
id: REL-04
program: reliability-release
priority: P0
status: done
arc: other
source: PRD-45
dependencies:
  - REL-01
objective: Eliminate swallowed CI failures.
acceptance:
  - No step in `release.yml` or `builderforce-agent.yml` turns a failure into success without a stated reason.
  - `qa-e2e`'s `ci` script exits with Playwright's status after reporting.
evidence:
  - `qa-e2e/package.json` `ci` script
  - Audit comments (`fail-open by design`) at each remaining `|| true` / `continue-on-error`
  - `publish-extension` Open VSX step fails only on a missing secret, a failed publish or an unreachable registry; an existing version, including one accepted but inactive or pending review, is a no-op with a warning (REL-G003)
  - `publish-extension` VS Marketplace step treats only `vX already exists` as a no-op; any other publish failure fails the job
blocker: null
```

### REL-05 — Fix Worker bundle size

```yaml roadmap
id: REL-05
program: reliability-release
priority: P0
status: done
arc: other
source: PRD-45
dependencies:
  - REL-01
objective: Fix Worker bundle size.
acceptance:
  - Linux CI completes frontend cf-build and check-worker-size records a compressed bundle at or below 90% of the Worker limit.
evidence:
  - [Release 46420401350, Build frontend](https://github.com/SeanHogg/Builderforce.ai/actions/runs/46420401350/job/141854215104) completed cf-build. One Worker size check passed at 8.90 MiB compressed across 393 modules, 89.0% of the 10.00 MiB limit.
blocker: null
```

### REL-06 — Enforce release dependency ordering

```yaml roadmap
id: REL-06
program: reliability-release
priority: P0
status: done
arc: other
source: PRD-45
dependencies:
  - REL-04
objective: Enforce release dependency ordering.
acceptance:
  - In a main release that exercises all paths, db:migrate exits successfully before deploy:worker starts, Deploy API completes before Deploy frontend starts, and Package VS Code extension completes before Publish VS Code extension starts. Record job outcomes and timing.
evidence:
  - [Release 45832497238](https://github.com/SeanHogg/Builderforce.ai/actions/runs/45832497238) passed all four package, publish and deploy jobs, verifying three order checks. The API log starts db:migrate at 13:53:59Z and deploy:worker at 13:54:01Z on 2026-11-26. Deploy API completed at 14:01:42Z before Deploy frontend started at 14:02:05Z. Package VS Code extension completed at 13:52:13Z before Publish VS Code extension started at 13:52:15Z.
  - The later 2026-11-30 version-bump release 46420401350 skipped the deployments and VS Code publish after failing verification. Rerun the evidence check when the current versions ship.
blocker: null
```

### REL-07 — Verify VSIX packaging and publishing

```yaml roadmap
id: REL-07
program: reliability-release
priority: P0
status: planned
arc: other
source: PRD-45
dependencies: []
objective: Verify VSIX packaging and publishing.
acceptance:
  - Meets the program definition of done in this file.
  - Open VSX and Marketplace publishes fail the job on any error except an already-published version.
evidence:
  - CI acceptance results
blocker: null
```

### REL-08 — Database migration dry-run

```yaml roadmap
id: REL-08
program: reliability-release
priority: P0
status: planned
arc: other
source: PRD-45
dependencies: []
objective: Database migration dry-run.
acceptance:
  - Meets the program definition of done in this file.
evidence:
  - CI acceptance results
blocker: null
```

### REL-09 — Cross-platform determinism testing

```yaml roadmap
id: REL-09
program: reliability-release
priority: P0
status: planned
arc: other
source: PRD-45
dependencies: []
objective: Cross-platform determinism testing.
acceptance:
  - Meets the program definition of done in this file.
evidence:
  - CI acceptance results
blocker: null
```

### REL-10 — Branch protection and required checks

```yaml roadmap
id: REL-10
program: reliability-release
priority: P0
status: blocked
arc: other
source: PRD-45
dependencies: []
objective: Branch protection and required checks.
acceptance:
  - Meets the program definition of done in this file.
evidence:
  - CI acceptance results
blocker: Operator action: branch protection and required checks are GitHub repository settings.
```

### REL-11 — Runtime contract testing

```yaml roadmap
id: REL-11
program: reliability-release
priority: P0
status: planned
arc: other
source: PRD-45
dependencies:
  - REL-03
objective: Runtime contract testing.
acceptance:
  - Meets the program definition of done in this file.
evidence:
  - CI acceptance results
blocker: null
```

### REL-12 — Network-denied acceptance testing

```yaml roadmap
id: REL-12
program: reliability-release
priority: P0
status: planned
arc: other
source: PRD-45
dependencies:
  - REL-03
objective: Network-denied acceptance testing.
acceptance:
  - Meets the program definition of done in this file.
evidence:
  - CI acceptance results
blocker: null
```

### REL-13 — Restore production source maps

```yaml roadmap
id: REL-13
program: reliability-release
priority: P1
status: planned
arc: other
source: PRD-45
dependencies: []
objective: Restore production source maps.
acceptance:
  - Meets the program definition of done in this file.
evidence:
  - CI acceptance results
blocker: null
```

### REL-14 — Coverage and OpenAPI instrumentation

```yaml roadmap
id: REL-14
program: reliability-release
priority: P1
status: planned
arc: other
source: PRD-45
dependencies: []
objective: Coverage and OpenAPI instrumentation.
acceptance:
  - Meets the program definition of done in this file.
evidence:
  - CI acceptance results
blocker: null
```

### REL-15 — Automated crash and fault injection

```yaml roadmap
id: REL-15
program: reliability-release
priority: P0
status: planned
arc: other
source: PRD-45
dependencies: []
objective: Automated crash and fault injection.
design: Use deterministic fault points in synthetic worker, queue and persistence fixtures to inject interruption around durable writes and dispatch acknowledgments.
acceptance:
  - Restart the system after interruption before and after acknowledgment. Verify committed effects land once and the run reaches an allowed recovery outcome.
evidence:
  - CI acceptance results
blocker: null
```

### REL-16 — Performance regression gates

```yaml roadmap
id: REL-16
program: reliability-release
priority: P0
status: planned
arc: other
source: PRD-45
dependencies:
  - REL-01
objective: Performance regression gates.
design: Capture baseline, sample size and runtime conditions beside repeatable CI benchmarks. Diff p95 and error rates against per-workload budgets.
acceptance:
  - CI accepts an in-budget fixture and rejects an injected regression. Upload raw measurements and link repeatable commands for cold boot, recovery and Worker size.
evidence:
  - CI acceptance results
blocker: null
```
