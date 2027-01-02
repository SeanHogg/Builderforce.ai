# Product strategy and stage specifications

The five stages describe what a customer can accomplish. Platform defines contracts shared across the stages. Use the stage files for the product requirements and standing designs, the [roadmap](../../ROADMAP.md) for engineering acceptance counts, and [DONE.md](../../DONE.md) for completed work and evidence.

The [shared agent pipeline](pipeline-bench.md) covers Web (including Canvas), Rovr and VSIX, the seven execution hosts, replay metrics and the deterministic improvement tool.

The [Web local execution spec](web-local-execution.md) defines browser-only inference by default, BFI laptop qualification and the [Own Model](own-model.md) release decision.

| Domain | File | Holds |
|---|---|---|
| 💡 Idea | [idea.md](./idea.md) | Ideas, sessions, briefs, creation-canvas sessions, experiments, surveys |
| 🔨 Make | [make.md](./make.md) | Agent runs and the kernel, autonomous delivery, knowledge graph and local-first, canvas runtimes, the customer app platform, the agent pipeline map, the app-manifest `ai` contract |
| ⚙️ Run | [run.md](./run.md) | Governance and SOC 2, BurnRateOS consolidation, hiring and HR, advisors |
| 📊 Measure | [measure.md](./measure.md) | Vertical KPI dashboards, Insights (session replay), creation outcome metrics |
| 📣 Reach | [reach.md](./reach.md) | Marketing campaigns, the blog capability register, the company directory, marketing content |
| 🧰 Platform | [platform.md](./platform.md) | Data model, the UI design system and collection view, browser performance, identity federation, close-out, search, typed ids, cutover |

## Implementation review, December 8 2026

| Scope | Implementation evidence | Remaining proof or work |
|---|---|---|
| Idea | The Canvas session routes record outcomes. The stage PRD keeps its delivery contract and operations runbook. | UX-G004 covers idea capture and UX-G005 covers the experiment verdict that returns to Measure. |
| Make | The browser and IDE share manifest acceptance scenarios. The deploy registry offers static R2, GitHub Actions and Cloudflare Workers. | Protected preview enforcement (SEC-03), full-stack managed deployment (HOST-G015) and a golden-path autonomous ticket (AE-06). |
| Run | The governance service and PolicyPacksPanel implement policy-pack management. | SOC 2 scope, SIEM destination, control owners and independent attestation (SEC-15). |
| Measure | **15 of 20 inventory items implemented (75%)**. The KPI producers, dashboard integrations and delivery-cost attribution are archived by ID. | Design-partner use, event lake, replay site key, replay checkout and a live experiment measurement source. |
| Reach | PRD 30 has **1 of 5 tracks implemented (20%)**, the C0 journey prompt. The Growth campaign engine handles audiences, rendering and delivery. | PRD 30 C1–C4 cover Canvas mailbox connection, the executive catalog entry, the ICP picker and attributed campaign ROI. |
| Platform | The Documents Worker serves render, watermark, extract and health routes over the API service binding. | REL-G015 retains clean-install and launch verification. |

The 154 engineering entries have stable IDs and acceptance gates. The stage PRDs cover additional customer outcomes and overlap those entries. The Measure inventory above has its own denominator. A product-wide completion percentage would require comparable acceptance inventories for the other stages.

## Supporting specifications

| Owner | Detail |
|---|---|
| Make | [Agent World](./agent-world.md), [Agent World systems](./agent-world-systems.md) (menu, sessions, objects, agents, 3D models), [Meetings and Voice](./agent-voice.md) (notes in any call, hosted rooms, moving from other notetakers, agents acting on minutes), [Next move](./next-move.md), [Code dossier](./code-dossier.md), [visualizer](./visualizer-three-questions.md), [knowledge host memory](./knowledge-host-memory-plan.md) |
| Reach | [Daily AI Brief](./daily-ai-brief.md) |
| Platform | [Documents service](./documents-service.md), [zero-cost platform](./zero-cost-platform.md) |

## Where a numbered PRD went

A citation like `PRD 38 §4.3` resolves to the `## PRD 38` section of its domain file when that section is
still open. If the section is missing there, it shipped, and you'll find it in DONE.md under
"PRD 38: finished sections archived on consolidation" or an earlier PRD 38 entry. Numbers are never reused.

| PRD | Title | Domain file | State on 2026-11-17 |
|---|---|---|---|
| 05 | Integration, embed-back & identity federation | platform | Mostly built |
| 08 | Agentic security & governance | run | Partly built |
| 09 | Cloud agent validation & hardening | make | Mostly built |
| 18 | hired.video port | run (hiring), make (studio), reach (content), platform (cutover) | Mostly built |
| 19 | burnrateos.com consolidation | run | Mostly built; shutdown gates open |
| 20 | Consolidated data model | platform | Mostly built |
| 21 | Unified experience: the design system (start here for UI work) | platform (rules + build), reach (company claim) | Mostly built |
| 22 | Browser performance & code health | platform | Partly built |
| 23 | Manager PR review & ticket recovery | make | Mostly built, dry-run only |
| 25 / 25a | Vertical KPI dashboards | measure | Partly built (Slice A) |
| 26 | Advisor platform | [run](./run.md#prd-26--advisor-platform-epic-2522) | Partly built |
| 30 | Prompt-driven marketing campaign | reach | Partly built |
| 31 | Customer app platform | make | Partly built |
| 33 | Insights: session replay | measure | Shipped in code; provisioning open |
| 35 | One agent, one kernel | — | Shipped (DONE.md) |
| 37 | Coordinated role participation | make | Shipped except 3 gaps |
| 38 | Knowledge graph & extraction | make | Mostly built |
| 39 | Platform close-out | platform | Mostly built |
| 40 | Portable knowledge packs | — | Shipped (DONE.md) |
| 41 | Offline understanding & the run delta | make | Mostly built |
| 43 | Knowledge 3D stage | make | Mostly built |
| 45 | Deterministic run gates | make | Mostly built |
| 46 | Agent-run findings | — | Shipped (DONE.md) |
| 47 | One Collection view | platform | Partly built (W0 landed) |
| 48 | Ship policy: runs ship by rule, never by mid-run question | — | Shipped 2026-11-20 (DONE.md) |
| 49 | Methodology personas and the `.builderforce/` workspace layout (TIP Code parity) | [make](./make.md#prd-49--methodology-personas-and-the-builderforce-workspace-layout-tip-code-parity) | Opened 2026-11-21; end-state design reviewed (in make.md) |
| 50 | One pipeline above the kernel | [make](./make.md#prd-50--one-pipeline-validation-and-diagnostic-gaps) | Shipped 2026-11-23; live capture open; slice contract in DONE.md |
| — | SOC 2 Type I checklist | run | Partly built |
| — | Internet search subsystem | platform | Phases 1–2 shipped |
| — | Blog capability gap register | reach | Open |
| — | Agent framework registrations | make | Shipped; legacy-table drop open |

## Also here

- PRD 50's executable acceptance block must stay the first `builderforce-acceptance` block in `make.md`. To run it, ask to validate PRD 50 in `docs/specs/make.md`.
- [API contracts](./platform.md#reference--api-contracts): the standing wire contracts (in `platform.md`).
- [Merge process](./platform.md#reference--merge-process): how a change reaches `main` and what gates it (in `platform.md`).
- [`data-model/`](./data-model/): the consolidation coverage map read by the `check:burnrate-parity` and
  model-coverage guards.
- [`tasks/`](./tasks/): per-ticket PRDs (`task-<id>.md`) committed by the platform
  (`api/src/application/repos/commitPrdToRepo.ts`). The 42 numbered files preserve per-ticket snapshots. Four named reviews cover [workspace convergence](./tasks/one-stage-one-editor.md), [duplication](./tasks/platform-duplication-audit.md), the [editor fork](./tasks/synapse-vscode-fork.md) and [platform gaps](./tasks/unified-platform-gap-review.md). Historical snapshots may cite retired PRD paths;
  use the table above.

The end-state design docs were folded into the domain files on 2026-11-18. [`../design/`](../design/) keeps only
the one-agent-one-kernel diagram and the Creation Canvas release-evidence folder and images. The email and sign-in references are in `platform.md` ([email](./platform.md#design--email-implementation-guide), [multi-auth](./platform.md#design--multi-auth-implementation-guide)); the ticket-progress contract is [there too](./platform.md#design--progress-handling-guide).
