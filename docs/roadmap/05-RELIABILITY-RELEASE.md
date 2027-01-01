# REL — Reliability and Release Engineering

**Priority: P0.** Verified releases and recoverable runs. Too much work is committed, partially tested, unreviewed, unpackaged or undeployed; that process changes before autonomous execution expands.

Part of the [strategic roadmap](../../ROADMAP.md). Entry fields are defined in [00-STRATEGY.md](./00-STRATEGY.md#entry-format).


## Mandatory release pipeline

Static analysis and type checking → unit and contract tests → integration tests → security and malware scanning → WebContainer golden-path tests → autonomous execution acceptance → performance regression tests → package and deployment verification → **publish verified release**. Every stage is required. No release is classified as shipped merely because the code exists on `main`.

Stage-to-job mapping, and the stages that have no job yet: [ACCEPTANCE-GATES.md](./ACCEPTANCE-GATES.md).


Completed entries and their acceptance evidence are in [DONE.md](../../DONE.md#engineering-program-entries-december-8-2026).

## Entries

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
