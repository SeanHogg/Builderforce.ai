# REL — Reliability and Release Engineering

**Priority: P0.** Verified releases and recoverable runs. Too much work is committed, partially tested, unreviewed, unpackaged or undeployed; that process changes before autonomous execution expands.

Part of the [strategic roadmap](../../ROADMAP.md). Entry fields are defined in [00-STRATEGY.md](./00-STRATEGY.md#entry-format).


## Mandatory release pipeline

Static analysis and type checking → unit and contract tests → integration tests → security and malware scanning → WebContainer golden-path tests → autonomous execution acceptance → performance regression tests → package and deployment verification → **publish verified release**. Every stage is required. No release is classified as shipped merely because the code exists on `main`.

Stage-to-job mapping, and the stages that have no job yet: [ACCEPTANCE-GATES.md](./ACCEPTANCE-GATES.md).


Completed entries and their acceptance evidence are in [DONE.md](../../DONE.md#engineering-program-entries-december-8-2026).

## Entries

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
  - [December 8 QA job](https://github.com/SeanHogg/Builderforce.ai/actions/runs/48014622548/job/147300634713) passed credential preflight and installation. Tenant selection returned HTTP 428 (required terms v2.2.0, accepted v2.1.0). The job failed before Playwright started, so no tests ran and no report was produced.
  - [Retry job](https://github.com/SeanHogg/Builderforce.ai/actions/runs/48016107959/job/147305502769) again returned HTTP 428 during tenant selection, with accepted v2.1.0 and required v2.2.0. No Playwright tests ran. The job uses the identity configured by the repository secret BF_QA_EMAIL.
  - [Manual workflow validation at afc3007c3](https://github.com/SeanHogg/Builderforce.ai/actions/runs/48018816076/job/147314520512) logged the authenticated account ID, failed the setup step on HTTP 428 and marked Playwright skipped. The overall manual run failed. Separately, all three deployed smoke routes passed locally with the authorized workspace account.
  - [December 30 QA run 52760719009](https://github.com/SeanHogg/Builderforce.ai/actions/runs/52760719009) confirmed frontend deployment, passed credential and authentication checks and uploaded the report. Playwright recorded 48 passes and 20 failures across five files (REL-G034). The QA workflow failed independently of Release.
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
status: in-progress
arc: other
source: PRD-45
dependencies:
  - REL-03
objective: Runtime contract testing.
acceptance:
  - Meets the program definition of done in this file.
evidence:
  - The chromium job in .github/workflows/webcontainer-manifest.yml runs the manifest and agent-recovery Playwright specs for browser and IDE. Release coverage across supported runtimes remains open.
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
  - "VSIX activation startup bytes gate: `clients/vscode/src/contracts/activationStartupBudget.test.ts` (injected-regression check runs; the budget is not measured yet, so the size gate skips)"
blocker: null
```
