# AVR — Agent Virtualization Runtime

**Priority: P0.** Self-contained agent workforces. An environment hosts an entire autonomous workforce, including an Agent Factory that creates further agents and child environments.

Part of the [strategic roadmap](../../ROADMAP.md). Entry fields are defined in [00-STRATEGY.md](./00-STRATEGY.md#entry-format).


## Architecture decision

Do not virtualize the whole of VS Code. Extract the Brain execution engine and provide compatible adapters for the VS Code APIs it needs, so one agent implementation is portable across WebContainers, desktop, cloud and the VSIX.

Nested runtimes inherit parent restrictions: maximum depth, execution budgets, permissions and resource quotas. A child runtime never acquires a privilege its parent lacks.

**Amended 2026-12-09:** "cloud" in this program means the same web container running in a cloud container (launcher + headless Chromium in a Container DO), not a separate cloud host. See the next section.


## Operating model and decisions (operator, 2026-12-09)

The assessment, the research behind each decision and the plan are in [AGENT-WORLD-CONVERGENCE-2026-12-09.md](./AGENT-WORLD-CONVERGENCE-2026-12-09.md). It measures about **35%** complete against this model (its §9). Nothing in this section is built yet unless an entry's evidence says so.

**The model.**
1. `/starter-kit` scaffolds a manifest (`.builderforce/builderforce.json`). The manifest runs in the cloud (builderforce.ai) and in VS Code.
2. The manifest defines the behaviour. On every host, the agents execute in their Agent World.
3. The Agent World is the Canvas. Board, Chat, App and the 3D Room are renderings of one node graph.
4. Play on a canvas executes its workflows. Workflows can be scheduled, timed or event-driven.
5. An agent is an independent "computer person": a personality plus rules, actions and configuration. It executes orders and can build and add the canvas components its task needs.
6. Agents join the Chat. The Chat (the Brain) is itself an agent: it directs the agents and changes their world through MCP and tool calls.

**Decisions.**
1. **One agent spec and memory.** Personality and memory unify on the existing registered-agent `AgentSpec` (`packages/agent-tools/src/spec.ts` `lowerAgentSpec`: bio, title, skills, psychometric, personas, agent-scoped memory). Cloud agents, canvas cards and manifest agents all use it. No new personality field.
2. **Schedules are paid and metered.** Timers and cron are a paid capability that consumes the plan's compute (today metered as container minutes per seat). They are configured in Session and Canvas settings and run in the cloud: a per-session Durable Object alarm starts a headless container. Platform-wide cron stays forbidden ([zero-cost-platform.md](../specs/zero-cost-platform.md)). Free plans run while the session is open, or by "Run now".
3. **An agent card on a board with an app writes a manifest agent.** Roster seats stay platform agents.
4. **No separate cloud host.** The Canvas/Studio and all its components (workforce, scheduler, runtime tools) run inside the web container. The container runs in a browser tab, in VS Code, or in a cloud container (launcher + headless Chromium).

**Phases mapped to entries.** The phases are the convergence document's §8. Order: A and B first, then C–D, then E, then F.

| Phase | Work | Entries |
|---|---|---|
| A. One agent spec + memory | Manifest agent = `AgentSpec`, lowered by `lowerAgentSpec`; an `agent` scope in `agent_memory` backs the workforce `memory` namespace | AVR-04, AVR-08 |
| B. Workforce inside the container | Workforce host assembly, scheduler and `runtime.workforce_*` dispatch move into the runtime's `agents`/`workforce` capability; hosts keep renderings only | AVR-01, AVR-03, AVR-09 |
| C. One model on the canvas | Manifest agents projected as `manifest:<id>` agent nodes, read by card, room figure, station and chat | AVR-17 |
| D. Agents in Chat + one Play | Workforce messages on the canvas timeline; `@agent` assigns and steers; the session bar's Run starts app, workforce and schedules | AVR-07, AVR-16, AVR-17 |
| E. Agents build the canvas | Canvas actions as tool keys an agent may be granted; the same catalog exposed over MCP | AVR-06 |
| F. Paid schedules in the cloud | Plan entitlement metered as container minutes; Session + Canvas schedule settings; per-session DO alarm starts the headless container | [HOST-11](./06-APPLICATION-HOSTING.md#host-11--scheduled-and-background-workloads) |


## Entries

### AVR-01 — Portable Brain execution host

```yaml roadmap
id: AVR-01
program: agent-virtualization
priority: P0
status: in-progress
arc: make
source: PRD-49
dependencies: []
objective: Portable Brain execution host.
acceptance:
  - Run the same deterministic agent fixture in the IDE and a WebContainer using the same entry point and manifest. It must produce equivalent tool, checkpoint, and terminal events even when host-specific APIs differ.
  - Start without browser or Node globals in the core package. Reject a missing mandatory host capability before accepting a run.
evidence:
  - Shared agent-run tests passed 120 of 120 across compaction, recall and child behavior. Brain IDE progress and completion tests passed 51 of 51.
  - The same reference workload still needs a real WebContainer run with comparable event traces.
  - 2026-12-09 operating model (phase B): the cloud host is the web container in a cloud container (launcher + headless Chromium in a Container DO), not a separate server-side executor. Today nothing server-side runs manifest agents: `api/` does not import `agent-workforce`, and the server answers `runtime.workforce_*` with not-attached. No headless image exists yet.
blocker: null
```

Keep the Brain execution and run policy in the shared runtime. Bind filesystem, model transport, persistence and event delivery at host startup through explicit capability ports.

### AVR-02 — Virtualized VSIX-compatible host APIs

```yaml roadmap
id: AVR-02
program: agent-virtualization
priority: P0
status: planned
arc: make
source: PRD-49
dependencies:
  - AVR-01
objective: Virtualized VSIX-compatible host APIs.
acceptance:
  - Run the VSIX adapter contract suite against the real IDE host and a WebContainer adapter. Cover workspace-relative reads and writes, cancellation, configuration and process output.
  - Reject absent capabilities and paths escaping the authorized workspace, and report a typed error the caller can handle.
evidence:
  - CI acceptance results
blocker: null
```

Define the minimal VSIX-facing port surface consumed by Brain. Translate its inputs through the WebContainer filesystem and process adapters and reuse the shared workspace path policy.

### AVR-03 — Agent lifecycle management

```yaml roadmap
id: AVR-03
program: agent-virtualization
priority: P0
status: planned
arc: make
source: PRD-49
dependencies:
  - AVR-01
objective: Agent lifecycle management.
acceptance:
  - Create, start, pause, resume, cancel and dispose an agent using one stable ID. A repeated request must not allocate another agent or leave an orphan job.
  - Kill the host during each active transition and assert that reconciliation reaches a recoverable or terminal state and releases resources.
evidence:
  - CI acceptance results
blocker: null
```

Persist transitions in the execution journal and bind each agent to a workspace owner and capacity lease. Reconcile the journal and lease after host restart.

### AVR-04 — Agent manifests and role contracts

```yaml roadmap
id: AVR-04
program: agent-virtualization
priority: P0
status: in-progress
arc: make
source: PRD-49
dependencies:
  - AVR-03
objective: Agent manifests and role contracts.
acceptance:
  - Load the same manifest in the IDE and WebContainer. Reject unknown versions, invalid role references and grants that exceed the parent policy.
  - Use a fixture to prove the loaded role limits model routing, tools and resources at invocation.
evidence:
  - 2026-12-01 `packages/agent-tools` `agentRoleManifest` passed 18 tests (22 with `modelRoles`) and type-checks. The loader rejects unknown versions, invalid roles, unknown tools and grants that exceed the parent policy, and omitted limits inherit the parent's; `checkInvocation` refuses role, tool, model and resource violations. A test asserts the module uses no host globals.
  - WebContainer load of the same manifest remains unverified.
  - 2026-12-09 operating model (phase A): a manifest agent becomes the registered-agent `AgentSpec` (personality in the instructions file's front matter or a `ref` to a registered agent), lowered through `lowerAgentSpec`. Today manifest agents carry no personality and canvas cards keep a separate `personality` field. Not started.
blocker: null
```

Version the agent manifest separately from runtime state. Resolve role references through registries and reject requested grants that exceed the parent policy at launch.

### AVR-05 — Agent-specific LLM configuration

```yaml roadmap
id: AVR-05
program: agent-virtualization
priority: P0
status: in-progress
arc: make
source: PRD-49
dependencies: []
objective: Agent-specific LLM configuration.
acceptance:
  - Run two agents with different model and role settings in one workspace and verify their requests retain their own model, reasoning and fallback settings across turns.
  - A missing or denied credential cannot fall through to another agent's credential. A legacy manifest without settings uses the documented workspace default.
evidence:
  - The agent-tools suite passed 87 of 87, including the shared model-role cases. It proves role resolution in isolation.
  - The two-agent concurrent credential and fallback case remains open.
blocker: null
```

Resolve each agent's model policy from its own manifest and the existing role router. Pass a credential reference through the authorized transport without persisting credentials in an agent manifest.

### AVR-06 — Scoped MCP tool registry

```yaml roadmap
id: AVR-06
program: agent-virtualization
priority: P0
status: in-progress
arc: make
source: PRD-49
dependencies:
  - AVR-04
objective: Scoped MCP tool registry.
acceptance:
  - A role sees only granted workspace MCP tools, and an out-of-scope direct call fails even if its tool name is known.
  - A child cannot grant itself a parent-denied tool, and a revoked grant applies to the next catalog refresh and invocation.
evidence:
  - The VS Code suite passed 36 of 36 after installing lockfile dependencies. It exercises authenticated Workspace MCP discovery, writes through a scoped transport and the local code index.
  - A child trying to invoke a revoked or parent-denied tool through the catalog still needs a shared conformance fixture.
  - 2026-12-09 operating model (phase E): canvas actions become tool keys an agent may be granted, and the same catalog is exposed over MCP. Today manifest agents have no canvas tool keys and no MCP server exposes canvas tools. Not started.
blocker: null
```

Have one scoped catalog serve discovery and dispatch. Evaluate the effective workspace, agent and ancestral grants at dispatch with the same policy used for discovery.

### AVR-07 — Agent-to-agent communication

```yaml roadmap
id: AVR-07
program: agent-virtualization
priority: P0
status: in-progress
arc: make
source: PRD-49
dependencies:
  - AVR-04
objective: Agent-to-agent communication.
acceptance:
  - Two agents in one workspace exchange a typed invitation, progress event and reply tied to their run IDs. Duplicate delivery produces one logical inbox message.
  - Denied senders and recipients in another tenant cannot read or write the inbox. Restart a recipient and verify it resumes consuming from its saved cursor.
evidence:
  - The shared agent-run suite passed 120 of 120 including the child supervision and handoff cases. IDE child journal and spawner cases passed in the 53-test VS Code run.
  - The two-agent cross-workspace rejection and restart of a recipient's durable inbox require a paired fixture.
  - 2026-12-07 the in-page workforce bus (`packages/agent-workforce`) routes `{ event }` triggers between manifest agents: one `opportunity.detected` wakes content, sales and knowledge exactly once, with a depth limit and content-keyed duplicate suppression (unit tests and the Chromium launcher test). It is per page, not a durable cross-host inbox, so the acceptance above stays open.
  - 2026-12-09 operating model (phase D): agents join the Chat. Workforce message events are to append to the canvas timeline authored by the agent, and `@agent` becomes assign or steer. Today workforce agents talk only on their own bus and never enter the canvas timeline. Not started.
blocker: null
```

Route envelope messages through durable run inboxes with tenant and workspace IDs, sender and recipient claims, delivery IDs and an acknowledgement cursor.

### AVR-08 — Shared and private agent memory

```yaml roadmap
id: AVR-08
program: agent-virtualization
priority: P0
status: planned
arc: make
source: PRD-49
dependencies:
  - MEM-02
objective: Shared and private agent memory.
acceptance:
  - Two authorized agents share a workspace fact, and neither recalls the other's private fact through tool, search or export paths.
  - Revoke workforce membership and assert shared facts stop resolving. Restart an authorized agent and assert its private facts still resolve.
evidence:
  - CI acceptance results
  - 2026-12-09 operating model (phase A): private memory is the platform store with a new `agent` scope in `agent_memory` (today scopes are tenant, project and ticket), backing the workforce `memory` namespace when connected and host-backed when offline. Not started.
blocker: null
```

Bind both stores to authenticated scope using the Evermind ports. Put the owner or workforce membership on every read and write and preserve source attribution through recall.

### AVR-09 — Agent checkpoint and restart

```yaml roadmap
id: AVR-09
program: agent-virtualization
priority: P0
status: in-progress
arc: make
source: PRD-49
dependencies:
  - WC-13
objective: Agent checkpoint and restart.
acceptance:
  - Terminate the environment after a checkpoint and resume the agent on a replacement host with the same objective, transcript cursor, roles and remaining budget.
  - Reject corrupt or incompatible checkpoints and uncertain in-flight mutations. Successful restore must preserve one owner and avoid repeating acknowledged side effects.
evidence:
  - VS Code run recovery, chat rail and host lifecycle passed 44 of 44. API recovery tests covered receipt gaps, safe redispatch and a one-retry limit.
  - A replacement WebContainer recovering the full checkpoint and its policy fingerprint remains unverified.
  - 2026-12-07 a manifest workforce checkpoints to IndexedDB when `capabilities.state.checkpoints` is `durable`; after a reload it recovers history, knowledge, audit and spend, re-dispatches unfinished work and repeats no model call or recorded action (Chromium launcher test). Same origin only, not a replacement host.
  - 2026-12-09 operating model (phase B): the replacement host includes a cloud container running the same web container, so a checkpoint must restore there as well as in a tab or VS Code. Not verified.
blocker: null
```

Use the WC-13 environment checkpoint ID in the durable run journal alongside policy fingerprints and write-ahead status. Reacquire ownership before restoring any tool access.

### AVR-10 — Agent Factory

```yaml roadmap
id: AVR-10
program: agent-virtualization
priority: P1
status: blocked
arc: make
source: PRD-49
dependencies:
  - AVR-04
  - SEC-08
objective: Agent Factory.
acceptance:
  - A parent in an authorized environment can register a versioned child template, spawn one child, deliver one delegated task, verify the result and terminate the child.
  - A duplicate spawn request results in one child. Max-child, depth and budget ceilings reject at admission. Closure releases resources and revokes access.
evidence:
  - The Agent Factory has no verified parent-to-child lifecycle on the product hosts.
blocker: Finish the AVR-04 manifest contract and SEC-08 scoped permissions, then validate a parent-to-child task with cleanup.
```

**Design.** Persist a versioned template and spawn intent beside the existing run journal. Resolve the role, tool and budget constraints through AVR-04 and SEC-08, and create or recover the child under an idempotency key.

### AVR-11 — Runtime-within-runtime

```yaml roadmap
id: AVR-11
program: agent-virtualization
priority: P1
status: blocked
arc: make
source: PRD-49
dependencies:
  - AVR-10
objective: Runtime-within-runtime.
acceptance:
  - A child boots with a separate file overlay, process namespace and service identifiers. It can read only its own files and parent mounts granted at admission.
  - Termination of the child removes its worker, processes and ephemeral files. Parent and sibling remain responsive after normal stop and forced termination.
evidence:
  - The WebContainers child-runtime code is present. Its sibling-workspace browser suite could not collect because the installed memory package lacks the idb subpath.
blocker: AVR-10 must supply the authorized parent-to-child product entry point for isolation and teardown tests.
```

**Design.** Use the WebContainer child-runtime capability to issue scoped handles. Track parent-child leases in the environment registry and reap through the same stop path on expiry.

### AVR-12 — Agent-generated agent code

```yaml roadmap
id: AVR-12
program: agent-virtualization
priority: P1
status: blocked
arc: make
source: PRD-49
dependencies: []
objective: Agent-generated agent code.
acceptance:
  - The factory produces a reviewable source tree, versioned manifest and provenance for a bounded reference task.
  - Build and reference-task checks run in a restricted runtime. A failing check or approval denial keeps the artifact in draft and prevents promotion.
evidence:
  - The factory-generated source workflow has no verified reference run.
blocker: AVR-14 must define the artifact evaluation and promotion interface before generated artifacts can be approved.
```

**Design.** Store generated source as an immutable draft, validate the declared entrypoint and execution policy, and pass the artifact digest to AVR-14 for evaluation and approval.

### AVR-13 — Specialized knowledge pack generation

```yaml roadmap
id: AVR-13
program: agent-virtualization
priority: P1
status: in-progress
arc: make
source: PRD-49
dependencies: []
objective: Specialized knowledge pack generation.
acceptance:
  - Two pack builds from the same pinned source and policy produce the same index digest. Packs preserve attribution and refer only to permitted tenant sources.
  - Installing or removing a pack changes the selected agent's retrieval as expected without changing retrieval for sibling agents.
evidence:
  - The VS Code knowledge pack suites passed 28 tests in 6 files, including the existing review and import paths. Deterministic generation and per-agent pack retrieval still need end-to-end evidence.
  - 2026-12-07 `capabilities.intelligence.packs` (WebContainers 2026.11.53) declares Industry Intelligence Packs by id, validation only. No pack is built, installed or read by the workforce yet.
blocker: null
```

**Design.** Run the Evermind indexer against authorized, content-addressed snapshots. Publish the index and manifest as a read-only scoped mount with a revocable installation record.

### AVR-14 — Agent evaluation and promotion

```yaml roadmap
id: AVR-14
program: agent-virtualization
priority: P1
status: blocked
arc: make
source: PRD-49
dependencies: []
objective: Agent evaluation and promotion.
acceptance:
  - A candidate runs against a versioned held-out suite, with measured correctness, authorization and cost evidence tied to its artifact digest.
  - Only a candidate meeting its configured thresholds can be promoted by an authorized reviewer. A failed evaluation or interrupted promotion leaves the active revision intact.
evidence:
  - No held-out promotion run has been verified.
blocker: Select the approved Agent Factory reference suite and agree the correctness, authorization and cost thresholds used for promotion.
```

**Design.** Add an evaluation ledger and a single active-version pointer. Promotion compares the evaluated digest and records the previous version in the same transaction.

### AVR-15 — Model training and adaptation

```yaml roadmap
id: AVR-15
program: agent-virtualization
priority: P2
status: in-progress
arc: make
source: PRD-49
dependencies: []
objective: Model training and adaptation.
acceptance:
  - An approved training job records dataset, model and quota provenance and produces a versioned adapter that passes the held-out task.
  - Quota exhaustion or cancellation stops the job and releases resources. An unapproved adapter cannot become the agent's active model.
evidence:
  - The browser LoRA trainer passed 12 tests in 1 file. Its fixtures cover trainer control and artifact handling. An approved factory job still needs a real dataset-to-evaluation run.
blocker: null
```

**Design.** Submit through the bounded WebContainer training service and register the resulting adapter in the same artifact catalog as AVR-14, with separate permission to promote.

### AVR-16 — Workforce starter kits

```yaml roadmap
id: AVR-16
program: agent-virtualization
priority: P1
status: in-progress
arc: make
source: PRD-49
dependencies: []
objective: Workforce starter kits.
acceptance:
  - Install a versioned starter kit into an empty workspace and start its agents from the generated manifests. A repeat install is idempotent and a partial failure permits retry.
  - Show requested grants before activation and exercise least-privilege defaults with the kit's reference workload.
evidence:
  - 2026-12-07 the versioned growth-workforce kit composes a manifest with five agents. The local Chromium launcher test starts the workforce, exercises approval gates for simulated actions, and recovers on reload with published WebContainers 2026.11.53.
  - Empty-workspace install retry, installer idempotency and the pre-activation grant review still need acceptance evidence.
  - 2026-12-08 F1–F9 (moved to DONE.md):
    - Agent kits can be found: a focused `/help starter-kit` lists every value, agent kits first, and `/starter-kit growth-workforce` works alone.
    - A model can create an agent team in both hosts, through `workspace_add_agent_team` (VSIX) and `canvas_add_agent_team` (web). Both run one shared `applyAgentTeam`.
    - Repeat installs are idempotent and report "already installed", and a partial write can be retried.
    - Grants are reviewed before activation.
    - Shipped with WebContainers 2026.11.55 and VSIX 2026.11.256.
    - Still open: acceptance evidence from an empty-workspace install run.
blocker: null
```

Package declarative role manifests, default scopes and sample objectives in a versioned catalog. Validate with AVR-04 and journal the installation and rollback.

### AVR-17 — 3D workforce visualization

```yaml roadmap
id: AVR-17
program: agent-virtualization
priority: P1
status: in-progress
arc: make
source: PRD-49
dependencies: []
objective: 3D workforce visualization.
acceptance:
  - Render a three-agent fixture with waiting, running and failed states in a browser. State changes match the same execution transitions seen in the accessible workforce list.
  - Keyboard and reduced-motion modes provide equivalent status and navigation. The view avoids stale or cross-tenant agent events.
evidence:
  - 2026-12-07 the local Chromium launcher test renders the isometric Agent World, displays the workforce state and approvals, and recovers the view on reload.
  - December 8 assessment §7 records F5 and F9 implementation. The three-agent browser fixture, equivalent keyboard and reduced-motion navigation, and event-scope acceptance still need verification.
  - 2026-12-07 the same Agent World (`packages/agent-world`) mounts in Studio and Canvas: the preview panel's Agents view over the workforce launched in the browser run, and cloud agents launch it with `runtime.workforce_launch` (frontend workforce-tool tests and the per-locale label test pass).
  - 2026-12-08 (`4e380bbe5`) an agents-only app (the growth-workforce starter kit, no services) runs in the Studio browser preview, and each agent's station in the Canvas 3D room launches the workforce, reviews and accepts its grants, starts the team and answers that agent's approvals (`AgentWorkforceSection`, `roomWorkforce`; unit tests pass, not yet exercised in a browser).
  - 2026-12-09 operating model (phases C and D): the Agent World is the Canvas. Manifest agents are to be projected as `manifest:<id>` agent nodes that the card, room figure, station and chat all read; the separate station, occupant and launch-panel paths fold into that projection, and Play becomes one verb. Not started.
blocker: null
```

Connect the read-only workforce event projection to the existing 3D renderer and the accessible workforce list. Share the projection and lifecycle labels with UX-07.

### AVR-18 — Local coding agents in the web composer

```yaml roadmap
id: AVR-18
program: agent-virtualization
priority: P1
status: planned
arc: make
source: VSIX 2026.11.248 local ACP agents
dependencies: []
objective: The web composer's "Acting as" picker offers the coding agents installed on the person's registered agent host, and runs a chat turn on one through the existing ACP relay.
acceptance:
  - With an agent host online that has Claude Code, Codex or Kimi installed, the web PersonaPicker lists them in its "Local agents" group (the same `LocalAgentOption` contract and `local-agent:<id>` choice the VSIX uses), and a turn streams text, tool calls and approval cards into the web chat.
  - With no agent host online, the group shows the agents as unavailable with the reason, and no turn is sent.
evidence:
  - CI acceptance results
blocker: null
```

The VSIX side shipped in 2026.11.248: catalog `clients/vscode/src/agents/localAgentCatalog.ts`, runner `localAgentWebviewRun.ts`, and the shared contract `packages/brain-embedded/src/localAgents.ts`. The web app already has an ACP relay (`frontend/src/lib/acpRelayClient.ts`, `hooks/useAcpSession.ts`) to an agent host. The work is to have the host report its detected agents, using the VSIX catalog moved into a package both can import, and to route a web turn for a `local-agent:` choice through that relay.

### AVR-19 — One local-agent catalog for the VSIX and the agent runtime

```yaml roadmap
id: AVR-19
program: agent-virtualization
priority: P1
status: planned
arc: make
source: VSIX 2026.11.248 local ACP agents
dependencies: []
objective: agent-runtime `cliBackends` runs Claude Code, Codex, Kimi and Gemini as full ACP agents from the same catalog the VSIX uses, instead of the one-shot, tools-disabled `claude -p` / `codex exec` defaults.
acceptance:
  - `resolveCliBackendConfig("kimi")` and `resolveCliBackendConfig("gemini")` resolve with no user config, using `protocol: "acp"` and the catalog's launch command. Claude and Codex default to their ACP adapters, and the old CLI mode stays available by override.
  - There is one catalog definition per agent, imported by both `clients/vscode/src/agents` and `agent-runtime/src/agents/cli-backends.ts`, and no second copy.
evidence:
  - CI acceptance results
blocker: null
```

`agent-runtime/src/agents/cli-backends.ts` builds in only `claude-cli` and `codex-cli`, as one-shot processes with "Tools are disabled". `acp/provider-runner.ts` already drives any `protocol: "acp"` backend, so the work is moving the catalog to a shared package and switching the defaults.
