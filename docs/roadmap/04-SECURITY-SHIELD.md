# SEC — Security Shield

**Priority: P0.** Secure code and runtime execution. Every WebContainer and agent environment runs a mandatory Security Shield in its trusted runtime layer, integrated with enforcement outside the guest where the host offers stronger isolation.

Part of the [strategic roadmap](../../ROADMAP.md). Entry fields are defined in [00-STRATEGY.md](./00-STRATEGY.md#entry-format).


## Layers

| Layer | Responsibility |
|---|---|
| Admission | Validate manifest, dependencies and execution permissions |
| Identity | Runtime-minted identities and scoped credentials |
| Code scanning | Malware, malicious scripts, suspicious code |
| Dependency scanning | CVEs, malicious packages, supply-chain risk |
| Network ingress | Authenticate and authorize incoming traffic |
| Network egress | Destination allowlists and declared external APIs |
| Runtime behavior | Tool calls, processes, resource consumption |
| Data protection | VFS isolation, secret redaction, tenant boundaries |
| Agent security | Prompt injection, privilege escalation, tool misuse |
| Response | Block, quarantine, suspend or terminate |
| Governance | Immutable or tamper-evident audit evidence |
| Recovery | Restore verified state and revoke compromised credentials |

## Open-source integrations

YARA / YARA-X, ClamAV, Semgrep, CodeQL, OSV-Scanner, Trivy, Gitleaks, Syft, Sigstore / Cosign, Open Policy Agent; OWASP ASVS and agentic-AI guidance, NIST SSDF, SLSA.

Native scanners need a WASM port or an external trusted scanning service. None is advertised as browser-native until that execution path is verified.


## Entries

### SEC-01 — Complete PRD 31 W10

```yaml roadmap
id: SEC-01
program: security-shield
priority: P0
status: in-progress
arc: run
source: PRD-31-W10
dependencies: []
objective: Complete PRD 31 W10.
acceptance:
  - Meets the program definition of done in this file.
evidence:
  - Runtime Shield events, incidents and HTTP routes are implemented in api/src/application/security and presentation/routes/runtimeShieldRoutes.ts. The complete W10 acceptance remains open.
blocker: null
```

### SEC-02 — Correct application identity and origin isolation

```yaml roadmap
id: SEC-02
program: security-shield
priority: P0
status: in-progress
arc: run
source: PRD-31-W10
dependencies:
  - SEC-01
objective: Correct application identity and origin isolation.
acceptance:
  - Meets the program definition of done in this file.
evidence:
  - Preview identity has implementation and tests in api/src/application/runtime/previewOriginKey.ts and previewIngress.test.ts. Deployed origin isolation is still awaiting the SEC-03 verification.
blocker: null
```

### SEC-03 — Mandatory ingress and egress enforcement

```yaml roadmap
id: SEC-03
program: security-shield
priority: P0
status: blocked
arc: run
source: PRD-31-W10
dependencies:
  - SEC-01
objective: Mandatory ingress and egress enforcement.
acceptance:
  - Cloud sandbox egress and browser preview worker egress apply scoped policy before running guest code. Missing, expired, altered and cross-project grants must never widen the default allowlist.
  - Preview and application ingress reject requests that lack a valid app-scoped grant for protected routes. A valid grant only opens its declared port and route in its own environment.
  - Runtime integration checks show both the allowed and denied requests through the actual enforcement paths for each supported host, including a replacement runtime after revocation.
evidence:
  - 2026-11-30 signed egress policy, worker policy route, browser preview origin and egress allowlist suites passed 117 tests in 4 files.
  - Container preview ingress, preview origin key, preview dev server and sandbox egress handler suites passed 83 tests in 6 files, including the Cloudflare container library contract with a local double.
  - December 8 local rerun passed all 21 tests in previewIngress.test.ts, workerEgressPolicy.test.ts and previewOriginKey.test.ts. The deployed API health endpoint reported b8d255990b11. The protected preview and egress checks on ticket 7056 still require deployed evidence.
  - Production enforcement awaits the deployed isolation probe and `SANDBOX_EGRESS_ENFORCE` rollout (AE-G035), and container ingress is gated per execution on the project being published by the execution's own tenant, with the QA allow-lists as the only override (HOST-G007). External API declarations and runtime/API relay compatibility remain open in HOST-G003 and HOST-G034.
  - December 8 authenticated browser sign-in reached the scoped project check. GET /api/projects/11 returned HTTP 428 TERMS_ACCEPTANCE_REQUIRED before any protected preview or egress request.
  - After terms acceptance the scoped project request returned HTTP 200. The project had no available preview and ticket 7056 had no executions. Its standard Run now action accepted the existing QA fixture (execution 32752). The execution trace identified the durable executor with sandbox set to none. The execution preview endpoint returned HTTP 200 with available=false.
blocker: The project 11 fixture needs a live preview and recorded deployed ingress and egress results.
```

### SEC-04 — Manifest-declared external APIs

```yaml roadmap
id: SEC-04
program: security-shield
priority: P0
status: planned
arc: run
source: PRD-31-W10
dependencies:
  - WC-02
  - SEC-03
objective: Manifest-declared external APIs.
acceptance:
  - Meets the program definition of done in this file.
evidence:
  - CI acceptance results
blocker: null
```

### SEC-05 — Malware signature engine

```yaml roadmap
id: SEC-05
program: security-shield
priority: P0
status: planned
arc: run
source: PRD-31-W10
dependencies: []
objective: Malware signature engine.
design: Scan staged artifacts before promotion with a versioned signature catalog and persist the scanner verdict alongside the artifact digest.
acceptance:
  - Use an inert positive-control fixture and a clean artifact. Require quarantine on a positive, promotion on a clean scan and fail-closed behavior when the scanner is unavailable.
evidence:
  - CI acceptance results
blocker: null
```

### SEC-06 — Static and dependency scanning

```yaml roadmap
id: SEC-06
program: security-shield
priority: P0
status: planned
arc: run
source: PRD-31-W10
dependencies: []
objective: Static and dependency scanning.
design: Run source, dependency and secret scanning over the exact candidate revision and retain machine-readable findings keyed to commit.
acceptance:
  - Verify a clean fixture passes, a known vulnerable dependency stops release, and an approved exception expires and blocks the next run.
evidence:
  - CI acceptance results
blocker: null
```

### SEC-07 — Prompt injection defenses

```yaml roadmap
id: SEC-07
program: security-shield
priority: P0
status: planned
arc: run
source: PRD-31-W10
dependencies: []
objective: Prompt injection defenses.
acceptance:
  - Meets the program definition of done in this file.
evidence:
  - CI acceptance results
blocker: null
```

### SEC-08 — Agent permission enforcement

```yaml roadmap
id: SEC-08
program: security-shield
priority: P0
status: planned
arc: run
source: PRD-31-W10
dependencies:
  - AVR-06
objective: Agent permission enforcement.
design: Resolve tenant grants at tool dispatch on the server and local host. Bind each grant to agent, role, resource, scope and expiry.
acceptance:
  - Verify the same permitted request and same revoked or foreign-tenant request yield matching browser, IDE and cloud decisions. Audit the grant identifier on each denied action.
evidence:
  - CI acceptance results
blocker: null
```

### SEC-09 — Tenant and workspace isolation

```yaml roadmap
id: SEC-09
program: security-shield
priority: P0
status: in-progress
arc: run
source: PRD-31-W10
dependencies: []
objective: Tenant and workspace isolation.
acceptance:
  - Meets the program definition of done in this file.
evidence:
  - The tenant query boundary has tests in api/src/infrastructure/database/tenantScope.test.ts. Whole-runtime workspace isolation requires separate evidence.
blocker: null
```

### SEC-10 — Automated incident response

```yaml roadmap
id: SEC-10
program: security-shield
priority: P0
status: planned
arc: run
source: PRD-31-W10
dependencies:
  - SEC-05
objective: Automated incident response.
design: Consume classified detection events into a deterministic containment handler. Preserve an audit record and require explicit approval for any destructive action.
acceptance:
  - Verify a synthetic finding suspends the affected deployment only, repeated events are idempotent, and restore requires recorded approval.
evidence:
  - CI acceptance results
blocker: null
```

### SEC-11 — Runtime behavioral monitoring

```yaml roadmap
id: SEC-11
program: security-shield
priority: P1
status: planned
arc: run
source: PRD-31-W10
dependencies: []
objective: Runtime behavioral monitoring.
design: Emit tenant-scoped decision counters and lifecycle events from execution hosts with sampled traces and redacted inputs.
acceptance:
  - Simulate policy denials, timeout and quota exhaustion. Verify all three trigger the configured alert, correlate to the run and omit secret-bearing arguments.
evidence:
  - CI acceptance results
blocker: null
```

### SEC-12 — Artifact signing and provenance

```yaml roadmap
id: SEC-12
program: security-shield
priority: P1
status: planned
arc: run
source: PRD-31-W10
dependencies: []
objective: Artifact signing and provenance.
acceptance:
  - Meets the program definition of done in this file.
evidence:
  - CI acceptance results
blocker: null
```

### SEC-13 — Adversarial and scale testing

```yaml roadmap
id: SEC-13
program: security-shield
priority: P0
status: planned
arc: run
source: PRD-31-W10
dependencies:
  - SEC-03
objective: Adversarial and scale testing.
design: Run isolated policy admission, tenant separation and fault-tolerance suites against synthetic tenants in the load harness.
acceptance:
  - Verify all critical denied policy fixtures stay denied under load. Record zero cross-tenant routing or data reads and publish p95 policy decision time under the agreed reference load.
evidence:
  - CI acceptance results
blocker: null
```

### SEC-14 — Governance auditor integration

```yaml roadmap
id: SEC-14
program: security-shield
priority: P1
status: planned
arc: run
source: PRD-31-W10
dependencies: []
objective: Governance auditor integration.
design: Export tenant-scoped release and policy attestations to the governance auditor with immutable references and a replay cursor.
acceptance:
  - Run a synthetic release and match its resulting evidence to the expected control IDs. Missing evidence produces a tracked finding and replay creates no duplicate.
evidence:
  - CI acceptance results
blocker: null
```

### SEC-15 — SIEM and SOC 2 evidence integration

```yaml roadmap
id: SEC-15
program: security-shield
priority: P1
status: blocked
arc: run
source: PRD-31-W10
dependencies: []
objective: SIEM and SOC 2 evidence integration.
design: Map release, access and incident evidence to owner-approved controls. Deliver retained, signed event batches to the operator-selected SIEM.
acceptance:
  - Verify one accepted and one rejected evidence batch, replay with deduplication, audit retention and a CPA-issued Type I report for the approved scope.
evidence:
  - CI acceptance results
blocker: Operator must name control owners, confirm the scope and SIEM destination, approve the written controls and engage a CPA to issue the Type I report.
```
