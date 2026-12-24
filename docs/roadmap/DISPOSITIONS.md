# Work outside the engineering programs

## Maintenance

Existing customer obligations and critical defects. No new capability work. Detail is in [Roadmap gaps](../../ROADMAP.md#consolidated-gap-register) under the `MAINT` prefix.

| Area | Disposition | Notes |
|---|---|---|
| Ceremonies and meetings | Maintenance | |
| Recruiting and ATS | Maintenance / deferred | Contractual obligations only |
| Finance dashboards | Maintenance | |
| Marketing campaign automation | Maintenance | |
| Collection views (PRD 47) | Maintenance | |
| Hired.video absorption (PRD 18) | Maintenance / cutover | Redirect shell, data preservation and contractual obligations still complete. Full feature parity needs an explicit business justification ([PRD 18](../specs/platform.md#prd-18--hiredvideo--builderforceai-port-cutover-and-retirement)). Every table maps to a primitive (`docs/specs/data-model/source-to-target.tsv`) |
| Data model consolidation (PRD 20) | Execution-critical work only | |
| General code health (PRD 22) | Execution-critical work only | |
| SEO and public product surfaces | P1 when supporting commercialization | Tracked as `COM` |

The preferred end state for specialized business capabilities is to package them as applications, agents or starter kits running on the WebContainer platform, rather than as core platform features.

## Deferred

No active engineering allocation. Entries stay in [Roadmap gaps](../../ROADMAP.md#consolidated-gap-register) (prefix `DEFER`, or `MAINT` where a maintenance obligation remains). An item leaves this list only by a stated case under the rules in [00-STRATEGY.md](./00-STRATEGY.md#entry-format).

| Area | Disposition |
|---|---|
| General creative Canvas runtimes | Deferred |
| Video generation and creative AI | Deferred |
| Mobile application development | P2 |
| HR and Career 360 | Deferred |
| Business phone | Deferred / retirement decision |
| Investor and advisor platform | Deferred |
| Freelance and Upwork parity | Deferred |
| General marketplace expansion | Deferred |
| Knowledge graph visualization | P2 (`MEM-14`, `UX`) |

## Retirement

Explicitly approved removals, and the commitments that must finish before one completes.

### burnrateos.com shutdown (PRD 19)

Disposition: retirement ([PRD 19](../specs/run.md)).

An unbuilt, unretired capability is lost at shutdown. Held by `check:burnrate-parity`, `check:no-burnrate-runtime` and `check:burnrate-policy`.

*Blocker: operator provider actions, identity-cutover comms, redirect verification* ([OPERATOR-DECISIONS.md](./OPERATOR-DECISIONS.md)).

Existing contractual obligations, security issues, data preservation and redirect requirements are still completed. Feature parity is not pursued without an explicit business justification.

### Hired.video

Not retired outright: it moves to [maintenance](#maintenance) as a cutover to a redirect shell.

### Business phone

A retirement decision is pending; it is listed in [deferred](#deferred) until then.
