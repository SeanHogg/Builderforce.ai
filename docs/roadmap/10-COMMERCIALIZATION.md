# COM — Commercialization

**Priority: P1.** Monetize execution and hosting. Begins alongside technical delivery; revenue depends on execution, environments, intelligence and hosting rather than per-user subscriptions alone.

Part of the [strategic roadmap](../../ROADMAP.md). Entry fields are defined in [00-STRATEGY.md](./00-STRATEGY.md#entry-format).


## Commercial model

| Product | Model |
|---|---|
| WebContainers | SDK licensing, managed runtime services |
| Autonomous Execution | Subscription and execution allowances |
| Agent Workforces | Workforce subscriptions and usage |
| Application Hosting | Compute, storage and network usage |
| Local AI Runtime | Advanced runtime capabilities |
| Evermind | Knowledge capacity and intelligence services |
| Agent Marketplace | Transaction fees |
| Enterprise | Private deployments, governance and support |

## Entries

### COM-01 — Stripe provisioning and tenant upgrades

```yaml roadmap
id: COM-01
program: commercialization
priority: P0
status: in-progress
arc: reach
source: PRD-18
dependencies: []
objective: Stripe provisioning and tenant upgrades.
design: Use the Stripe checkout adapter and signed webhook as the source of payment confirmation. Deduplicate Stripe event IDs before applying entitlement changes.
acceptance:
  - Run a Stripe test-mode checkout for a dedicated tenant against the deployed test Worker and verify the signed event upgrades that tenant exactly once. Reject a bad signature and verify cancellation or downgrade releases access.
evidence:
  - Operator reported Stripe provisioned. Read-only checks found no Stripe references in the workflows, no Stripe-named repository Actions or production environment secrets, and no Stripe-named repository Actions variables. The runtime reads Worker-side bindings, which could be configured separately. No paid tenant upgrade has been demonstrated.
  - 2026-12-01 operator confirmed Stripe is configured through GitHub Actions CI/CD, so provisioning is not a blocker. A deployed test-mode checkout upgrade for a dedicated tenant is still needed to close the entry.
```

### COM-02 — Execution metering

```yaml roadmap
id: COM-02
program: commercialization
priority: P0
status: planned
arc: reach
source: PRD-18
dependencies:
  - AE-11
objective: Execution metering.
design: Record usage from authoritative runtime events keyed by tenant, execution and meter. Aggregate by billing window and reconcile with provider totals.
acceptance:
  - A synthetic execution reports known units exactly once through retry and replay. The tenant statement agrees with the source ledger and omits foreign records.
evidence:
  - CI acceptance results
blocker: null
```

### COM-03 — Cost-per-outcome reporting

```yaml roadmap
id: COM-03
program: commercialization
priority: P0
status: planned
arc: reach
source: PRD-18
dependencies:
  - COM-02
objective: Cost-per-outcome reporting.
design: Join usage to verified terminal outcomes and put unlinked events into an explicit unattributed bucket.
acceptance:
  - Given successful, failed and unattributed usage fixtures, reconcile total spend to the ledger and show that cost per success divides by verified successes only.
evidence:
  - CI acceptance results
blocker: null
```

### COM-04 — Runtime and hosting entitlements

```yaml roadmap
id: COM-04
program: commercialization
priority: P1
status: planned
arc: reach
source: PRD-18
dependencies: []
objective: Runtime and hosting entitlements.
design: Evaluate subscription-derived entitlements at resource admission through the shared plan resolver and an auditable quota reservation.
acceptance:
  - Free, paid, expired and over-quota fixtures yield the documented decisions. Verify downgrade blocks new paid allocations and preserves the tenant data under retention policy.
evidence:
  - CI acceptance results
blocker: null
```

### COM-05 — WebContainer starter kit marketplace

```yaml roadmap
id: COM-05
program: commercialization
priority: P1
status: planned
arc: reach
source: PRD-18
dependencies: []
objective: WebContainer starter kit marketplace.
design: Publish immutable versioned templates keyed by manifest digest. Use the registry for discovery, validation and tenant installation.
acceptance:
  - Publish a version, install it into an independent tenant and boot the declared services. Reject an invalid manifest and verify a revoked version cannot be installed.
evidence:
  - CI acceptance results
blocker: null
```

### COM-06 — Agent workforce marketplace

```yaml roadmap
id: COM-06
program: commercialization
priority: P1
status: planned
arc: reach
source: PRD-18
dependencies: []
objective: Agent workforce marketplace.
design: Package agent manifests with publisher identity, signatures, requested grants and terms in the starter-kit registry.
acceptance:
  - Install a signed workforce into a separate tenant with an approval step for requested grants. Reject a tampered package and verify the tenant can revoke or remove it.
evidence:
  - CI acceptance results
blocker: null
```

### COM-07 — Enterprise licensing

```yaml roadmap
id: COM-07
program: commercialization
priority: P1
status: planned
arc: reach
source: PRD-18
dependencies: []
objective: Enterprise licensing.
design: Represent enterprise terms as explicit plan and deployment entitlements with renewal and audit events.
acceptance:
  - Provision a test tenant with enterprise terms, apply a renewal and verify expiry removes only the licensed capabilities and records the decision.
evidence:
  - CI acceptance results
blocker: null
```

### COM-08 — First paying execution customer

```yaml roadmap
id: COM-08
program: commercialization
priority: P1
status: blocked
arc: reach
source: PRD-18
dependencies: []
objective: First paying execution customer.
design: Use the standard checkout, entitlement and metering paths with an operator-authorized customer account.
acceptance:
  - Record payment settlement and one successfully verified production execution for the same consenting customer tenant. Link redacted invoices and execution evidence.
evidence:
  - CI acceptance results
blocker: Operator must identify a consenting paying production tenant and authorize its billing and verified-run evidence for review.
```

### COM-09 — First measured customer proof

```yaml roadmap
id: COM-09
program: commercialization
priority: P1
status: blocked
arc: reach
source: PRD-18
dependencies: []
objective: First measured customer proof.
design: Agree on a customer baseline and analysis window, then calculate verified outcomes and spend from the metering ledger.
acceptance:
  - Deliver one customer-approved case with before and after measurements, sample size, methodology and attributable spend.
evidence:
  - CI acceptance results
blocker: Operator must secure a customer participant and approval to use the baseline and measured outcomes in a case study.
```

### COM-10 — Evidence-backed marketing claims

```yaml roadmap
id: COM-10
program: commercialization
priority: P0
status: done
arc: reach
source: PRD-18
dependencies: []
objective: Evidence-backed marketing claims.
design: Check comparison catalogs against dated primary-source records keyed by localization path. Enforce source URL, unique ownership and a maximum review window in the release guard.
acceptance:
  - Run the release guard across every supported locale. A fixture with a canonical HTTPS source and current review date passes, and missing, malformed, expired and duplicate records each fail.
evidence:
  - Five CLI fixture tests passed for current, missing, malformed, expired and duplicate facts. The release guard passed against 3,120 vendor strings across five live catalogs. The guard enforces source record structure, and source review remains a reviewer responsibility.
blocker: null
```
