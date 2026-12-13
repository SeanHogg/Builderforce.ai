# Operator decisions and actions

Work only an operator can do: repository settings, secrets, provider accounts and production data access. Each row names the entry it unblocks. "Blocker" entries in the program files point here.

| Action | Unblocks | Needed |
|---|---|---|
| Confirm the designated CI QA account and review its terms | `REL-03` | The retry using BF_QA_EMAIL reported accepted v2.1.0 and required v2.2.0. The local project 11 identity passed the project access check. |
| Enable branch protection on `main`, require the release checks, and decide whether coverage and CodeQL are required | `REL-10`, `REL-G002` | GitHub branch rules or rulesets and required check names |
| Grant read access to production run data for the autonomous baseline | `AE-01`, `AE-04` | A manager-role API token for the production tenant (`BF_API_TOKEN`, local env only) |
| Supply a dedicated Stripe test-mode tenant and run a deployed test-mode upgrade | `COM-01`, `COM-G001` | Stripe is configured in GitHub Actions CI/CD (operator confirmed 2026-12-01). Only the upgrade evidence is open |
| Allow "npm publish" on the `@seanhogg/builderforce-mcp` npm trusted publisher (SeanHogg/Builderforce.ai, `release.yml`) | `REL-G021` | npmjs.com package settings (web 2FA) |
| Decide whether a red commit may publish to the CDN | `REL-G008` | Release order is currently deliberate |
| Provide a Cloudflare token scoped to the `builderforce.ai` zone (Zone Settings: Edit, WAF: Edit) | `HOST-G028` | Token |
| Complete the burnrateos.com provider actions, identity-cutover comms and redirect verification | [Retirement](./DISPOSITIONS.md#retirement) | Provider actions |
| Review tenant-scoped empty unmapped chat candidates and explicitly authorize deletion of superseded server rows | `AE-G002` | Written approval covering the candidate IDs and tenant |
| Approve changes to Ideas surface copy, request-shaped Capture and the no-data reply | `UX-G004` | Product go-ahead on the linked mockup and behavior |
| Choose survey anonymity, close window, publishing and sending roles, and suppression defaults | `UX-G007` | Product decision on the proposed anonymous, 14-day and role-gated defaults |
| Select the pilot console location and access mechanism for contact data | `UX-G008` | Product decision on authenticated access or time-limited signed access |
| Confirm the SOC 2 scope and SIEM destination, assign four control owners, approve policies and engage a CPA firm | `SEC-15`, `SEC-G001`, `SEC-G004` | Operator approval and CPA-issued Type I report |
| Provide a staging domain and confirm Cloudflare for SaaS settings and scoped Worker bindings | `HOST-05` | Test domain, `CLOUDFLARE_ZONE_ID` and `CLOUDFLARE_SAAS_API_TOKEN` on the staging Worker |
| Enable staged preview ingress and authorize the deployed egress isolation probe before enforcement rollout | `HOST-02`, `SEC-03`, `HOST-G007`, `AE-G035` | Approved 2026-12-02 for the authenticated test harness in tenant 1, project 11 (`builderforce.ai`), including ingress and egress. Record deployed enforcement results before closing these items. |
| Enable the Workers for Platforms dispatch namespace and authorize Neon project-per-app provisioning for the W5 reference deployment | `HOST-06`, `HOST-G008` | Cloudflare dispatch namespace and a scoped Neon credential |
| Identify a consenting paying tenant and authorize invoice and verified execution evidence | `COM-08` | Customer and evidence approval |
| Secure a customer participant and approve use of baseline and measured outcomes | `COM-09` | Customer approval and measurement access |
| Approve the proposed allocation, schedule and targets in [00-STRATEGY.md](./00-STRATEGY.md) | All | Product decision |
