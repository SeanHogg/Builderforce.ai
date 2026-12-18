# HOST — Application Hosting

**Priority: P1.** Persistent, commercially hosted applications: thousands of logically isolated applications managed through shared Cloudflare infrastructure, without an individually managed Worker per application.

Part of the [strategic roadmap](../../ROADMAP.md). Entry fields are defined in [00-STRATEGY.md](./00-STRATEGY.md#entry-format).


## Shape

A shared Worker is the gateway and control plane (domain mapping, authentication, WAF, routing) in front of an application registry and runtime scheduler (tenant identity, manifest, placement, quotas). Arbitrary customer code needs an isolated execution tier: dispatch namespaces, sandboxed runtimes or container infrastructure. Thousands of registered applications do not imply thousands of processes in one Worker isolate.

Today's deploy targets live in one registry, `DEPLOY_TARGETS` in [`api/src/application/deploy/deployTargets.ts`](../../api/src/application/deploy/deployTargets.ts) (`static-r2`, `github-actions`, `cloudflare-workers`), served by `GET /api/ide/projects/:projectId/deploy-targets` with a decline code per unavailable target; a new target is a new entry there. One-click publish already hosts a WebContainer-built app on a subdomain together with its datastore, end-user sign-in and canvas-handler server code (`/api/<route>`). Hand-written server code (an Express/Hono entry) is not hosted as-is: at publish its routes are converted to canvas handlers, and any route that cannot convert (WebSockets, timers, child processes, native modules, database drivers) is listed with its reason without blocking publish ([`HOST-G015`](./GAP-REGISTER.md)).

Rollback covers both targets ([`DEP-G005`](../../DONE.md)). Static publishes restore an earlier release (`SiteReleasePanel`). The GitHub Actions Worker target is rolled back by re-dispatching its workflow with the `workflow_dispatch` input `ref` set to a previously deployed commit. Only SHAs recorded in `deployment_events` (environment `backend-worker`) are accepted (`POST /api/ide/projects/:projectId/deploys/worker/redeploy`). The deploy-runs panel (`DeployRunsPanel`, fed by `GET /api/ide/projects/:projectId/deploys`) shows the latest site and Worker runs. It shows each running run's live steps and polls every 5 s only while a run is queued or in progress. Repos that enabled deploys before the `ref` input existed must re-run "Enable GitHub deploys" to get the updated workflow. Until then, GitHub answers the dispatch with 422, and the panel asks the user to update the workflow (409 `workflow_outdated`).


## Entries

### HOST-01 — Shared application gateway

```yaml roadmap
id: HOST-01
program: application-hosting
priority: P0
status: in-progress
arc: run
source: PRD-31
dependencies: []
objective: Shared application gateway.
design: Resolve a normalized host to a published tenant application revision at the gateway. Pass tenant and revision identity to a separate execution adapter.
acceptance:
  - Verify two tenants resolve to distinct revisions and unknown or unpublished hosts return 404. Verify the gateway strips inbound identity headers before forwarding.
evidence:
  - The published-site Worker routes static requests through tenant-owned site records and hands dynamic work to the API binding. The site hosting, site server, custom-domain and route suites passed 54 tests. Persistent application revision routing and the ingress identity contract still need verification.
blocker: null
```

### HOST-02 — Enable live preview

```yaml roadmap
id: HOST-02
program: application-hosting
priority: P0
status: blocked
arc: run
source: PRD-31
dependencies:
  - WC-06
  - SEC-03
objective: Enable live preview.
design: Reuse the signed preview session and wildcard ingress from WC-06. Bind the route to environment and tenant and keep it separate from public application routing.
acceptance:
  - Load the reference frontend and backend from a browser preview session. Expired tokens and a second tenant cannot reach HTTP or WebSocket routes.
evidence:
  - Live preview client and ingress are implemented. There is no deployment-wide flag. Ingress is allowed per execution when the execution's project is published by its own tenant, meaning a `project_sites` row with `status = 'active'` and a `published_at` (`previewPublished.ts`, cached and invalidated on publish, release restore and project delete). The `PREVIEW_INGRESS_EXECUTIONS` / `PREVIEW_INGRESS_TASKS` QA allow-lists override this for unpublished projects. The full-stack reference preview has yet to pass on the deployed host.
blocker: WC-06 and SEC-03 must pass the signed HTTP and WebSocket preview tests on the staged Worker against a published reference project, or one on the QA task allow-list (ticket 7056).
```

### HOST-03 — Application registry

```yaml roadmap
id: HOST-03
program: application-hosting
priority: P1
status: planned
arc: run
source: PRD-31
dependencies:
  - HOST-01
objective: Application registry.
design: Persist tenant-owned application records and immutable generation references. Use a stable application identifier and a unique normalized route.
acceptance:
  - Create, list, revise and archive an application. Parallel registration of one route yields one owner, and a foreign tenant cannot read or change it.
evidence:
  - CI acceptance results
blocker: null
```

### HOST-04 — Custom domain mapping

```yaml roadmap
id: HOST-04
program: application-hosting
priority: P1
status: in-progress
arc: run
source: PRD-31
dependencies: []
objective: Custom domain mapping.
design: Use the site TXT challenge and match the hostname and challenge token at the point of applying a verification result. Resolve hostnames only through the verified gateway route.
acceptance:
  - Claim and verify a domain, then resolve it only to the claiming tenant application. Verify failed TXT checks, duplicate claims, transfers and removals.
  - Verify a result from an outdated claim leaves the current claim unchanged and reports a conflict. Cover both successful and unsuccessful TXT results.
evidence:
  - The site hosting, site server, domain and route suites passed 54 tests, including both stale-claim conflict cases. Gateway fixtures verify hostname normalization, missing owners and disabled sites. Live cross-tenant domain transfer and removal are pending.
blocker: null
```

### HOST-05 — TLS certificate automation

```yaml roadmap
id: HOST-05
program: application-hosting
priority: P1
status: blocked
arc: run
source: PRD-31
dependencies: []
objective: TLS certificate automation.
design: Track certificate lifecycle in a provider adapter after domain ownership is verified. Reconcile pending, active, renewal and revoked states. Cloudflare for SaaS was declined (user, 2026-12-18, $0 platform), so certificates are issued in the customer's own Cloudflare account by the own-account proxy Worker (HOST-G016); until then custom domains show "coming soon" and record demand.
acceptance:
  - Serve HTTPS for a test domain after issuance. Verify invalid and revoked domains cannot serve, and renew the test certificate before expiry.
evidence:
  - None yet. The Cloudflare for SaaS adapter and its tests were removed on 2026-12-18 (HOST-G016); every stored claim was cleared by migrations 1416 / apps 0003.
blocker: Cloudflare for SaaS declined (user, 2026-12-18, $0 platform). TLS for custom domains waits on the own-account proxy Worker (HOST-G016) and a staging domain in a customer-owned Cloudflare test account.
```

### HOST-06 — Persistent cloud execution

```yaml roadmap
id: HOST-06
program: application-hosting
priority: P1
status: blocked
arc: run
source: PRD-31
dependencies:
  - HOST-03
  - WC-13
objective: Persistent cloud execution.
design: Builderforce never hosts arbitrary server code (user, 2026-12-18, $0 platform; Workers for Platforms declined). Hand-written Express/Hono routes are converted to canvas handlers at publish (HOST-G015) and run on the shared site Worker; routes that cannot convert are listed per route with the reason and never block publish. An app that needs a real long-lived server deploys into the customer's own cloud (PRD 31 W4/W6) and restores declared durable storage from WC-13.
acceptance:
  - Close the authoring browser and verify HTTP availability. Terminate and restart the runtime, then verify committed state and cross-tenant storage isolation.
evidence:
  - The existing static site Worker demonstrates a shared frontend, and the W5 persistent execution control plane is pending.
blocker: Workers for Platforms declined (user, 2026-12-18, $0 platform). Persistent execution of apps that cannot convert to handlers waits on customer-own-cloud deploy (PRD 31 W4/W6) and the Neon project-per-app decision (PRD 31 D3). HOST-03 and WC-13 also gate the reference run.
```

### HOST-07 — Scale-to-zero lifecycle

```yaml roadmap
id: HOST-07
program: application-hosting
priority: P1
status: planned
arc: run
source: PRD-31
dependencies: []
objective: Scale-to-zero lifecycle.
design: Use shared ingress to signal activation. Keep persisted state outside the idle instance and serialize startup with a lease.
acceptance:
  - After the idle period a subsequent request starts one instance, restores data and completes successfully. Exercise concurrent wake requests and a failed startup.
evidence:
  - CI acceptance results
blocker: null
```

### HOST-08 — Per-application resource metering

```yaml roadmap
id: HOST-08
program: application-hosting
priority: P1
status: planned
arc: run
source: PRD-31
dependencies: []
objective: Per-application resource metering.
design: Capture per-application compute seconds, storage bytes and network bytes as idempotent usage events using tenant and revision labels.
acceptance:
  - Compare recorded usage against a reference workload and reconcile duplicated and late events. Verify costs are visible only to the owning tenant.
evidence:
  - CI acceptance results
blocker: null
```

### HOST-09 — Development, staging and production

```yaml roadmap
id: HOST-09
program: application-hosting
priority: P1
status: planned
arc: run
source: PRD-31
dependencies: []
objective: Development, staging and production.
design: Assign separate route, secrets and state references per environment. Promote immutable artifact revisions through explicit authorization.
acceptance:
  - Promote the same artifact digest through development, staging and production while verifying each environment has distinct secrets and state.
evidence:
  - CI acceptance results
blocker: null
```

### HOST-10 — Deployment versioning and rollback

```yaml roadmap
id: HOST-10
program: application-hosting
priority: P1
status: in-progress
arc: run
source: PRD-31
dependencies: []
objective: Deployment versioning and rollback.
design: Record immutable deployment versions and use compare-and-swap to move the active revision pointer after readiness.
acceptance:
  - Activate a new revision, roll back to the previous digest and verify both outcomes are audited. A failed health check leaves the active revision reachable.
evidence:
  - api/src/application/ide/siteReleases.ts and the deployed-commit rollback path implement version selection and rollback (DEP-G005). Failed-health-check continuity for the application runtime remains open.
blocker: null
```

### HOST-11 — Scheduled and background workloads

```yaml roadmap
id: HOST-11
program: application-hosting
priority: P1
status: planned
arc: run
source: PRD-31
dependencies: []
objective: Scheduled and background workloads.
design: Dispatch scheduled and queued work with deterministic event keys, bounded retries and tenant-specific concurrency limits.
acceptance:
  - Replay a duplicated scheduled event and verify one durable result. Exercise retries and terminal dead-letter handling while another application continues running.
evidence:
  - CI acceptance results
  - 2026-12-09 operator decision: scheduled sessions and canvases are a paid capability metered as container minutes, configured in Session + Canvas settings and run by a per-session Durable Object alarm that starts a headless web container; platform cron stays forbidden ([zero-cost-platform.md](../specs/zero-cost-platform.md)). 2026-12-17: WC-G023 added approved per-object schedules to `SessionScheduleDO` (phase F, [DONE.md](../../DONE.md)). Replay, retry and dead-letter acceptance remains open.
blocker: null
```

### HOST-12 — Customer infrastructure providers

```yaml roadmap
id: HOST-12
program: application-hosting
priority: P2
status: planned
arc: run
source: PRD-31
dependencies: []
objective: Customer infrastructure providers.
design: Use a common provider interface for placement, status and deletion. Scope customer credentials to individual installation records.
acceptance:
  - Provision, redeploy and remove the reference application through a second provider using only its assigned credentials. Revocation fails closed.
evidence:
  - CI acceptance results
blocker: null
```

### HOST-13 — Multi-tenant scale validation

```yaml roadmap
id: HOST-13
program: application-hosting
priority: P1
status: planned
arc: run
source: PRD-31
dependencies: []
objective: Multi-tenant scale validation.
design: Exercise routing and provisioning through production-equivalent limits with tenant-labelled telemetry and an isolated synthetic workload.
acceptance:
  - Publish latency and error percentiles for the documented 10,000-environment inventory target. Show zero cross-tenant routes and zero lost acknowledged durable writes during recovery.
evidence:
  - CI acceptance results
blocker: null
```
