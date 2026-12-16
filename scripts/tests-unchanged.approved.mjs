/**
 * The test changes PRD 35 §5.1 lets stand, as DATA for `check:tests-unchanged`.
 * §5.1: a test on this program may change only an import line or a `vi.mock` path. Anything else needs the planning model, and
 * each approval is one entry here: the file, what changed, why, and who approved it. The guard passes on a change that is import-only
 * or listed here, and fails on anything else. A new entry is the planning model's decision, never the implementer's.
 * `cases` on an entry is the number of cases the file may LOSE against its original (an approved drop); omitted means none.
 */
/** The commit before the program's first (WS1). Originals of brought-along tests are read from here. */
export const PROGRAM_BASE = '468d080d2~1';
export const APPROVED_BY = 'planning model';
/**
 * Approvals that OUTLIVE the ship gate: each is bound to `blob`, the git blob hash of the file's content as it was approved. The guard
 * fails when the file's current blob differs, so the next editor must re-approve (a new blob, a new reason) instead of riding an old
 * exemption. Compute it with `git hash-object <file>`.
 * @type {{ file: string; blob: string; changed: string; reason: string; approvedBy: string; cases?: number }[]}
 */
export const APPROVED_PERMANENT = [
  {
    file: 'frontend/src/components/runDelta/ProjectRunDeltas.test.tsx',
    blob: '3ed70f114f204641b90d343dad24e0dc84f2cbc6',
    changed: 'Exercises navigation from the stored before.baseCommit to the same project World timeline.',
    reason: 'P5 routes the existing project entry point into the shared shell.',
    approvedBy: APPROVED_BY,
  },
  {
    file: 'frontend/src/components/creation-canvas/room-stations/agentStation.test.tsx',
    blob: '837ed64f85261c8c0535499725fae50385b77c48',
    changed: 'Adds a regression for the focused HQ agent opening the shared World.',
    reason: 'P5 routes the existing project entry point into the shared shell.',
    approvedBy: APPROVED_BY,
  },
  {
    file: 'packages/agent-tools/src/knowledge/replicatedStore.unchangedBody.test.ts',
    blob: 'cd158d69cebbe4db3ae8e5e6bc701ba056429cb4',
    changed: 'Uses the typed ref/key pair for the changed-body fixture. The original write-count assertion is preserved.',
    reason: 'The upstream fixture used a string where Extracted requires a source reference and key, preventing the agent-tools type check.',
    approvedBy: APPROVED_BY,
  },
  {
    file: 'frontend/src/components/creation-canvas/BuildCanvasRedirect.test.tsx',
    blob: '1a681fee37667e8505cc622a2f4171ec282bdd5f',
    changed: 'Asserts the exact canonical /create destination for the requested Code reading and Chat as the linked-ticket surface. Retains the foreign-project and publish checks.',
    reason: 'The unified workspace route preserves legacy deep links and opens their requested reading or surface.',
    approvedBy: APPROVED_BY,
  },
  {
    file: 'clients/vscode/webview/src/visualization/useAgentWorld.test.ts',
    blob: 'a6a8ff8df0448e57302a50db6141521e5a3b912f',
    changed: "Checks live mutation counts and focus through the new drawer predicate while retaining replay filtering.",
    reason: "Changes now opens in the World drawer.",
    approvedBy: APPROVED_BY,
  },
  {
    file: 'clients/vscode/src/panels/visualizationPanel.test.ts',
    blob: '4e68de938de8888292949be7bd087becc43cb5f6',
    changed: "Adds regressions for project labels and deep links, board authorization and historical audit source revisions; adds a regression that a failed gitContext import on Open on GitHub is surfaced (mocks gain workspace and surfaceError).",
    reason: "The shared panel owns these actions for all entry points.",
    approvedBy: APPROVED_BY,
  },
  {
    file: 'clients/vscode/src/contracts/authPanelSync.test.ts',
    blob: 'c43a3c5493b2d1b711b32df9bd264eeee05f8a88',
    changed: "Checks the one remaining embedded canvas authentication gate and removes assertions that read deleted panel files.",
    reason: "Every World place receives the workspace authentication frame.",
    approvedBy: APPROVED_BY,
  },
  {
    file: 'clients/vscode/src/audit/auditExecution.test.ts',
    blob: '06a52a9e397184fa79822be46c0401ccb0550511',
    changed: "Routes the audit panel spy to the shared World and retains the original lifecycle checks.",
    reason: "The audit report and source navigation now open in Reviews.",
    approvedBy: APPROVED_BY,
  },
  {
    file: 'packages/knowledge-graph-view/src/compute/placementCache.test.ts',
    blob: 'a77dd638957bdea05f5bf439b45cfbe99269efea',
    changed: 'The simulated worker reply includes the required empty planes array. Every cache assertion is preserved.',
    reason: 'P4 transfers placement planes through the shared codec for cached and fresh results.',
    approvedBy: APPROVED_BY,
  },
  {
    file: 'frontend/src/components/creation-canvas/CanvasKnowledgeSurface.test.tsx',
    blob: 'aee3ecdaee0b74d9da3b51de403ec79345788f33',
    changed: 'Supplies Next.js search parameters from browser history and preserves all existing assertions, including the empty-project action and Escape handling.',
    reason: 'The shared World reads search parameters through the router and uses its site sign and header search for Knowledge.',
    approvedBy: APPROVED_BY,
  },
  {
    file: 'clients/vscode/src/composerCommands/launcherAgents/pluginManifestBudget.test.ts',
    blob: '4e6b43b37a5d411751591121e630d1c619573b25',
    changed: 'The launch harness spies on the workforce controls mount under its new name.',
    reason: 'The DOM office has been removed. The budget and cleanup assertions stay intact.',
    approvedBy: APPROVED_BY,
  },
  {
    file: 'clients/vscode/src/composerCommands/launcherAgents/plugin.test.ts',
    blob: '07c465c4554eedd95665e84a940ebf1b6f82ff97',
    changed: "Checks the launcher open button and fixed host event, and scopes the original no-model text assertion to its notice.",
    reason: "The launcher now opens the shared World while preserving its workforce lifecycle.",
    approvedBy: APPROVED_BY,
  },
  {
    file: 'packages/agent-world/src/access.test.ts',
    blob: '68033721237d03b6f2352606212cca932a7e3380',
    changed: "Checks keyboard selection, focus, localized states, announcements and reduced motion on native roster buttons and the scoped controls stylesheet.",
    reason: "The independent SVG drawing was removed. Native buttons carry the equivalent keyboard and selection contract.",
    approvedBy: APPROVED_BY,
  },
  {
    file: 'packages/agent-world/src/world.test.ts',
    blob: 'f693e73fc3e6dcc9b870cbc1c0231b375ab38ef6',
    changed: "Replaces desk geometry checks with roster coverage and a no-second-scene assertion. Message delivery is verified in the feed.",
    reason: "World geometry and communication now belong to the common stage. The workforce panel retains controls, events and governance.",
    approvedBy: APPROVED_BY,
  },
  {
    file: 'frontend/src/components/creation-canvas/CanvasWorldSurface.test.tsx',
    blob: 'b8e4fab06b568fc64c53764fc1c54257e94293f8',
    changed: 'Changes the Knowledge link on the mounted World, checks the updated chat and replay, and verifies that returning to Room restores live mode.',
    reason: 'The shared World applies Knowledge links and restores live mode as users navigate within the same mounted workspace.',
    approvedBy: APPROVED_BY,
  },
  {
    file: 'packages/knowledge-graph-view/src/stage/overlay/stageCard.test.tsx',
    blob: '01b1eec58c403b03f9a87593f8527384b9c7f760',
    changed: "Wait for the elevator to mount before selecting a room by its existing file proxy.",
    reason: "The World interior exposes file rooms and an elevator in place of the former list of leaf stations. The card and selection checks remain.",
    approvedBy: APPROVED_BY,
  },
  {
    // The fixture decodes the transferred planes before checking renderer coordinates.
    file: 'packages/knowledge-graph-view/src/compute/tasks/placement/world.test.ts',
    blob: 'd083066cbfdf9cd00c3cb332ab9a485fb6a03dbf',
    changed: 'The hidden file anchor is checked against the shared building-door clearance.',
    reason: 'P4 grounds avatars at the building entrance. The invisible overview slot now carries that entrance directly.',
    approvedBy: APPROVED_BY,
  },
  {
    file: 'packages/knowledge-graph-view/src/stage/renderer.layers.test.ts',
    blob: 'fc88cad758fe908c7ed2c0e2501ab59cb9146cac',
    changed: 'The first-allocation single-slab fixture requests the retained architecture 3D camera. Every assertion remains.',
    reason: 'The World camera places multiple storeys and districts. Its batch growth and reuse have independent regression coverage.',
    approvedBy: APPROVED_BY,
  },
  {
    file: 'packages/design-system/src/tokens.regression.test.ts',
    blob: '3afd9c9848fbe00c840ec915279b4f5707f7379a',
    changed: 'Checks both themes for the materials and overlays used by the World placement.',
    reason: 'P3 introduces district and road materials. Missing values made the browser render these surfaces white.',
    approvedBy: APPROVED_BY,
  },
  {
    file: 'packages/knowledge-graph-view/src/compute/tasks/placement/cacheKeys.test.ts',
    blob: '65467d4e25fc93d7b208048f59a846da17583936',
    changed: 'The exact camera-name matrix covers canonical cameras. World alias equality has a worker regression.',
    reason: 'AE-G082 P3 aliases the persisted map request to the same world placement, cache key and rig.',
    approvedBy: APPROVED_BY,
  },
  {
    file: 'packages/knowledge-graph-view/src/compute/tasks/placement/placement.test.ts',
    blob: '2caa280e95e7203703cb008fa14e3d98332b2926',
    changed: 'The two single-slab geometry and extrusion cases use the 3D camera. Assertions are unchanged.',
    reason: 'AE-G082 P3 keeps the original geometry on 3D. World topology and elevation are exercised through the worker.',
    approvedBy: APPROVED_BY,
  },
  {
    file: 'packages/knowledge-graph-view/src/compute/tasks/placement/level.test.ts',
    blob: 'dbab18cf4d6ab8afa362cfcc89996f47d9a30a16',
    changed: 'The existing level-scene fixture requests 3D. Assertions are unchanged.',
    reason: 'AE-G082 P3 replaces the Map scene with world placement. The single-floor level scene remains a 3D camera.',
    approvedBy: APPROVED_BY,
  },
  {
    file: 'packages/knowledge-graph-view/src/stage/overlay/useCodeDock.test.tsx',
    blob: '17d998b10b840f059ca71d2aeb18ce683eb4916f',
    changed: 'Adds a hidden → shown → hidden regression on the same mounted stage.',
    reason: 'The responsive code dock previously changed React hook order when its visibility changed. Existing cases remain intact.',
    approvedBy: APPROVED_BY,
  },
  {
    file: 'frontend/src/components/creation-canvas/world3d/StageViewport.test.tsx',
    blob: '0eb56b70cae8eed37b6cf143d981f8537e8b6056',
    changed: 'The room-walk harness mocks the default export of the shared stage orbit input with the upstream named mock component. Its assertions are unchanged.',
    reason: 'AE-G059 P2 removes the drei OrbitControls implementation. The room-walk test still observes the parked camera and gesture enablement.',
    approvedBy: APPROVED_BY,
  },
  {
    file: 'brain-embedded/src/run/parity/recorder.ts',
    blob: 'f69fdaac4cd6fce4e61b415ac37af27d4ecf4a0a',
    changed: 'The recording persistence fake takes `chatId: RunKey`: the persisted row records `savedChatOf(chatId)` (a string key records chat 0) and getMessages compares the stored RunKey. Every recorded field and expectation is unchanged for numeric chats.',
    reason: 'Intended change (6c00eec96, 2026-12-08): BrainRunPersistence.sendMessages/getMessages widen chatId to RunKey so canvas session runs type-check; the fake must implement the widened port or the brain-embedded dts build (and VSIX packaging) fails.',
    approvedBy: APPROVED_BY,
  },
  {
    file: 'brain-embedded/src/test/continueHarness.ts',
    blob: 'c4291ead95f27dc67ccbcc07bff57c9c0b83838e',
    changed: "The harness's saved-row type `Saved.chatId` widens from number to RunKey; no behaviour or expectation changes.",
    reason: 'Intended change (6c00eec96, 2026-12-08): the harness persistence implements the widened BrainRunPersistence port (chatId: RunKey).',
    approvedBy: APPROVED_BY,
  },
  {
    file: 'agent-runtime/src/agents/candidate-ranking.test.ts',
    blob: '9b955f3fde1d576bd1a4693080820b196bd84901',
    changed: "\"plan keeps the operator's order exactly\" becomes \"plan and review lead with the strongest tier\"; the balanced-order and learned-evidence cases move from `plan` to `chat`. Every other expectation is unchanged.",
    reason: "Intended change (6e6911185, BYO role routing, chat #153027): MODEL_ROLE_OBJECTIVE makes plan and review strongest-first (+1); chat (0) is now the balanced role that keeps the operator's order. User-approved 2026-11-18.",
    approvedBy: APPROVED_BY,
  },
  {
    file: 'agent-runtime/src/agents/model-routing.test.ts',
    blob: 'e60e8e87b4cfaf1a9a15923d6b8749a3cc578443',
    changed: "\"a plan turn keeps the operator's lead\" now expects the strongest model; the keeps-the-lead case is kept under `chat`.",
    reason: "Intended change (6e6911185, BYO role routing, chat #153027): plan is strongest-first; chat is the balanced role. User-approved 2026-11-18.",
    approvedBy: APPROVED_BY,
  },
  {
    file: 'api/src/application/runtime/cloudAdapter.sharedTask.test.ts',
    blob: 'c2582d26a0d692fd0518dcceca225cccbd768a1b',
    changed: "The host fixture's `verifyPin: undefined` becomes `reviewPin: undefined`; every expectation is unchanged. Re-approved 2026-11-25 for an append-only case (2a9de14d9): 'attributes the child to its owner even when the durable cursor describes the child itself'; every existing line unchanged. Re-approved 2026-12-03: the cloudLoopControl mock follows the source rename applyPendingSteering → drainSteers; no assertion changed.",
    reason: "Intended change (6e6911185, BYO role routing, chat #153027): code review is its own `review` role, so the cloud host's review pin is named for it. A rename only. The appended case pins sub-agent dispatch attribution (parentRunId is the owner's run, not the child's).",
    approvedBy: APPROVED_BY,
  },
  {
    file: 'brain-embedded/src/hostModelStream.test.ts',
    blob: '69e2ef5071d57d32f5d274612b801d260461fb32',
    changed: "Ten account mocks change from `async () => [kimi]` to `async () => ({ accounts: [kimi] })`; the import gains `ByoOrderQuery`; cases are added for lead/trail placement, free-first and the Hybrid Auto account-first order. Every original routing outcome is asserted as before. 2026-11-27: the local-engine fixtures' runtime id and model refs change from `synapse` / `local/synapse/…` to `bfi-serve` / `local/bfi-serve/…`; no assertion changes. 2026-11-28: the one import line changes from `@builderforce/local-inference` to `@seanhogg/builderforce-local-inference` (the package was renamed for its npm publish); nothing else changes.",
    reason: "Intended change (6e6911185, BYO role routing, chat #153027): the accounts port now returns the server-ordered `{ accounts, freeFirst }` so a host-called account takes its place in the tenant's order instead of always leading. Re-approved 2026-11-27 for INF-G012 push 1: the `bfi serve` runtime id was renamed from `synapse` to `bfi-serve` (the typed registry no longer lists `synapse`; legacy refs are covered by alias tests in local-inference).",
    approvedBy: APPROVED_BY,
  },
  {
    file: 'brain-embedded/src/localFirstTransport.test.ts',
    blob: 'd27ec2ab6360a85ede74258b47f034e780471c02',
    changed: "The local-engine fixtures' runtime id and model refs change from `synapse` / `local/synapse/…` to `bfi-serve` / `local/bfi-serve/…` (10 lines). Every assertion is otherwise unchanged. 2026-11-28: the one import line changes from `@builderforce/local-inference` to `@seanhogg/builderforce-local-inference` (the package was renamed for its npm publish); nothing else changes.",
    reason: "INF-G012 push 1 (2026-11-27): the `bfi serve` runtime id was renamed from `synapse` to `bfi-serve`; the typed runtime registry no longer accepts `synapse`, so fixtures use the canonical id. Legacy `synapse` refs are covered by alias tests in packages/local-inference and clients/chrome.",
    approvedBy: APPROVED_BY,
  },
  {
    file: 'packages/agent-run/test/model/model.test.ts',
    blob: 'a790f6155aa942a9097945ce2b832ecc5812654d',
    changed: "`policyRole(\"verify\")` now expects `{ startPhase: \"verify\", fixedRole: \"verify\" }`; `review` cases are added.",
    reason: "Intended change (6e6911185, BYO role routing, chat #153027): verify-phase review turns are sent as `review` (strongest models), so a delegated build-and-test `verify` child pins `fixedRole: 'verify'` to stay on the cheapest model.",
    approvedBy: APPROVED_BY,
  },
  {
    file: 'brain-embedded/src/run/brainCloseOut.test.ts',
    blob: 'dd0b5c60393809d25ca731135f88058075ce55ca',
    changed: "Four expectations: a close-out over a self-review now finishes with reviewRecorded false (was true) and records no review, while the ticket still moves to done. (chat #276) The fixture request's `tools` now lists builtin_chats_list_tickets; no assertion changed.",
    reason: "Intended change (5e1c0144c, chat #230): the ship close-out records a review only when an approved INDEPENDENT review of the shipped diff exists; a self-review the review gate refuses is no longer recorded as one. The old assertions pinned that bug. Intended change (chat #276, 2026-11-19): the ticket backstops read the chat's tickets only where the host's catalog carries the listing tool, so the fixture host must declare it.",
    approvedBy: APPROVED_BY,
  },
  {
    file: 'packages/agent-run/test/learnedFacts.test.ts',
    blob: '661db4bd8d61e04215c202baf000c75be0e2935c',
    changed: "The readChangedExcerpt case is not carried. Re-approved 2026-11-25 (74adb8001): the import adds `finishedRun` and a 'read-only investigations' describe is appended; every existing expectation is unchanged. Re-approved 2026-12-13 (AE-G090): one `regression:` case is appended for the fact key now slugged by the shared slugify; every existing expectation is unchanged.",
    reason: "It reads the workspace with node fs and git; the package may not import node:*. The case runs unchanged in clients/vscode/src/changedExcerpt.test.ts (the editor, readChangedExcerpt).",
    approvedBy: APPROVED_BY,
    cases: 1,
  },
  {
    file: 'packages/agent-run/test/verify/runEndMemory.test.ts',
    blob: '38879dc8945accaa29601a415ea744acf5a03bb1',
    changed: "The three run-end tail cases run over timeline and store.commitMemory port fakes instead of a stub Drizzle db; the seven pure cases are import-only. Re-approved 2026-11-25 (e7c70fdfd): two cases appended (confirmed branch CI counts as a check; a failing on-prem check is preserved); every existing line unchanged.",
    reason: "The cloud keeps the three original tail cases unchanged in api/.../runEndMemory.test.ts; these are additional port-level variants.",
    approvedBy: APPROVED_BY,
  },
  {
    file: 'packages/agent-run/test/steering/steering.test.ts',
    blob: '161c4cad2d718e6d6dbc0ff45a42574386ac6443',
    changed: "drainRunSteering(7) expects [{ text: \"write the update now\", attachments: undefined }] where the Brain test expected [\"write the update now\"]. Re-approved 2026-12-13: the import now reads `queueSteerMessage as queueRunSteering` (agent-run's export was renamed off brain-embedded's same-named wrapper, duplicate group 27); every case and assertion is unchanged.",
    reason: "The steer row carries attachments in the one home, so the shape extended; the 2026-12-13 edit is an import alias only.",
    approvedBy: APPROVED_BY,
  },
  {
    file: 'clients/vscode/src/brain/brainRunHost.stopHooks.test.ts',
    blob: '9dc4266d1c89750b49b0688158f07a1731e30127',
    changed: 'The stop-during-policy-setup regression moved to brainRunHost.stopDuringSetup.test.ts in 85418ebab. Code health is no longer a stop hook, so the three code-health cases here (workspace then health; workspace nudge wins; sub-agent gets no code-health hook) are removed, and the grounding case now expects ["workspace", "grounding"].',
    reason: 'Intended change (25be6498a): code health became the request\'s own finish-policy port. The three removed cases live on as regression tests in brainRunHost.codeHealth.test.ts (onStop carries only the workspace hooks; workspace nudge fires first; a sub-agent gets no code-health port).',
    approvedBy: APPROVED_BY,
    cases: 3,
  },
  {
    file: 'packages/agent-run/test/guards/loopGuards.test.ts',
    blob: 'f824173f4639ca120fb90fd2b62cde1fb11851b5',
    changed: "vi.hoisted telemetry, difficulty-gate and env-lever mocks replaced by GuardPorts and GuardLevers. All 12 source cases have a counterpart (one is split: its levers-off pass-through case is guards/leversOffPassThrough.test.ts); one case is new. (chat #276, 2026-11-19) One case appended — 'never escalates on a finish held for open linked work' — every existing line unchanged. (PRD 48, 296818c0b) The harness's `pause` port is removed, and 'steers on the first trip, escalates on the second, pauses on the third' becomes '… finishes on the third': the third trip expects finalTurnDue, no pendingPause in the snapshot and a final-report tail note, instead of an ask_human park from beforeDispatchPause.",
    reason: "The engine read levers from env strings and wrote telemetry through module imports; the policy takes them as ports. Re-approved 2026-11-19 for an append-only case: a linked_work_open finish hold is owed work, not a failed verifier, so it must not escalate the model. Re-approved 2026-11-20 for PRD 48 (ship policy, chat #157440): the progress guard ladder is steer -> escalate -> finish and never asks a person whether to continue; the pause rung and its port are deleted, so the old assertions pinned the superseded behaviour.",
    approvedBy: APPROVED_BY,
  },
  {
    file: 'packages/agent-run/test/finish/finish.test.ts',
    blob: '521ae95a07e59c4de6cd6379effb7bdc9c1e9bb3',
    changed: "Two expectation lines: enterVerify toHaveBeenCalled became a counter > 0; the record-mock calls became a reasons list. The six evaluateFinishGates cases run over FinishGatePorts; the cloud file carries five cloudFinishPorts cases. Re-approved 2026-11-25 (2a9de14d9): initialFinishGateState loses its `isChild` argument, so every call drops `, false`; the case \"a sub-agent's no-deliverable gate starts spent\" becomes \"starts the no-deliverable gate unspent\", and the snapshot case passes noDeliverableBlocked: true in the resume instead of isChild.",
    reason: "evaluateFinishGates over module mocks no longer exists in the cloud; the gates take ports. The sub-agent pre-spent deliverable gate was removed from the source (gates.ts, shipGates.ts) in the same commit, so the assertion on it pinned superseded behaviour; the snapshot case still asserts the same counters.",
    approvedBy: APPROVED_BY,
  },
  {
    file: 'packages/agent-run/test/subagents/subagent.test.ts',
    blob: '9708d57cf292be890f6165c4f572d5f3e916d428',
    changed: "'tells the child it is a clone — every tool its owner holds…' becomes 'tells the child to carry its slice out end to end', and the two `toMatch(/every tool your owner holds/)` expectations (plain and persona prompts) become `toMatch(/carry out your slice end to end/)`. Every other expectation is unchanged.",
    reason: "Intended prompt rewording (fbaa577bc 'subagent', 2a9de14d9): the sub-agent system prompt no longer claims the child holds every tool its owner holds; it tells the child to carry its slice out end to end. The persona case still asserts the procedure survives (must stand alone).",
    approvedBy: APPROVED_BY,
  },
  {
    file: 'brain-embedded/src/browserEngine.test.ts',
    blob: 'a3f2350acb825a9d3676e05166c71585e7831aba',
    changed: "The model label is 'Gemini Nano (Chrome)' (was 'Gemini Nano'); 'never offers a model that would have to download first' becomes 'reports a not-ready model as a downloadable/downloading row'; the fallback window and resolved model read builtInModelIdentity(). 2026-11-28: the one import line changes from `@builderforce/local-inference` to `@seanhogg/builderforce-local-inference` (the package was renamed for its npm publish); nothing else changes.",
    reason: "PRD 42 A1: the built-in browser model is named per vendor (Gemini Nano (Chrome) / Phi-4-mini (Edge)), and a downloadable or downloading model is reported as a state row instead of null (unavailable is still null). The old assertions describe the superseded behaviour.",
    approvedBy: APPROVED_BY,
  },
  {
    file: 'brain-embedded/src/run/areaR/menu.test.ts',
    blob: '3dd0f07718fbcb060105f838985aabe87f044e9c',
    changed: "'once planning closes…' expects the code-turn menu (edit_file, ask_user and the three router tools) instead of the 64-tool menu minus hand_off; 'a catalog the limit holds whole…' builds a 20+2 tool fixture (was 62+2). Its assertions are unchanged. Re-approved 2026-11-21: R7 'a tool an EARLIER run called pins nothing in the next one' becomes 'stays pinned in the next one' (not.toContain → toContain). Re-approved 2026-11-25: the ranked-catalog case and 'a catalog the limit holds whole shows no router once hand_off closes' take a userTurn ending '— run the full pipeline'; every expectation is unchanged.",
    reason: "Stale premise since cda0c33e9: the turn after planning closes is a CODE turn, capped by roleCap.ts (22 tools, no catalog-order backfill), so a 64-tool menu can no longer appear there. The fixture shrinks so that 'a catalog the limit holds whole is never trimmed' still holds under the code cap. Re-approved 2026-11-21 (operator, agent-execution-efficiency review): a tool the conversation already called stays advertised in the next run (runStore/conversationPins.ts, capped at 8 and by the role cap); the old rule dropped it and a run called a tool missing from its menu. Re-approved 2026-11-25 (operator, via the session; 210986709): runs are routed by default and a question starts in the code stage, whose role cap has no hand_off, so the two plan-stage cases name the person's own full-pipeline override to stay on the plan stage they test.",
    approvedBy: APPROVED_BY,
  },
  {
    file: 'clients/vscode/src/contracts/sourcePackageReach.test.ts',
    blob: '95ae84b334416ccd5574d5a41726719f644d90e3',
    changed: "The scan needle adds `@seanhogg/builderforce-` beside `@builderforce/`; no assertion changes.",
    reason: "The local-inference package was renamed to `@seanhogg/builderforce-local-inference` for its npm publish (2026-11-28); the fixture's import moved with it, so the needle must match both prefixes. Approved by the user 2026-11-29.",
    approvedBy: APPROVED_BY,
  },
  {
    file: 'agent-runtime/src/agents/converged-coding-tools.test.ts',
    blob: '2d9b31c2e2005de3f9b1ede529c87bbfaaa16c60',
    changed: "The 'withholds semantic_search when the desktop probe is absent' case now asserts the local fallback: semantic_search is offered beside repo_map, backed by the local code index.",
    reason: "Intended change (ef6d7b8c8 'MCP'): repo_map and semantic_search are always offered, falling back to the local code index and repo map when Desktop is absent. Approved by the user 2026-11-29.",
    approvedBy: APPROVED_BY,
  },
  {
    file: 'packages/agent-run/test/model/createModelHook.test.ts',
    blob: '33bb2fe7279fc108ead063a5f57023b6ecd038d9',
    changed: 'The FLASH fixture constant becomes "google/gemini-2.5-flash-lite" (was "google/gemini-2.5-flash"); every expectation is unchanged.',
    reason: "The regenerated model-catalog price snapshot (502cc4569) no longer lists google/gemini-2.5-flash, so it is not classified as a flash plan model; the fixture needs a listed one. Approved by the user 2026-12-04.",
    approvedBy: APPROVED_BY,
  },
  {
    file: 'frontend/src/components/creation-canvas/canvasAppSurface.test.tsx',
    blob: '870704e2290034dc936f89572f6c7ad084a39784',
    changed: "In \"the panel's own X closes the surface\", the surface lookup moves from within(dialog).getByTestId('canvas-app-surface') to screen.getByTestId('canvas-app-surface'). Every other assertion is unchanged.",
    reason: "useKeepAliveSlot positions the kept-alive host over the slot (so a live iframe never reloads) instead of reparenting it into the dialog; the surface lookup moves from within(dialog) to screen, and the case still asserts the X closes it.",
    approvedBy: APPROVED_BY,
  },
  {
    file: 'packages/knowledge-graph-view/src/viewSpec/agentWorldGaps.test.tsx',
    blob: 'a5582930caab188b293c71bf2f079144923387e3',
    changed: "In \"hides navigation when only the scene is published\", the zoom rail leaves the must-be-absent list and is asserted present with its Zoom in disabled. The crumbs and elevator stay absent; every other assertion is unchanged.",
    reason: "WP-G (agent-world fidelity inventory §8): the control column renders, disabled, before the stage publishes, so it never vanishes.",
    approvedBy: APPROVED_BY,
  },
];
/**
 * Approvals that matter only while a push's range still spans the change they cover. They carry no `blob`. EMPTY: the PRD 35 ship-gate
 * approvals were removed once the push that shipped them (b62218a90) was green. Add an entry here only for a change inside the push that
 * makes it, and empty the array again when that push is green; an approval that must outlive its push belongs in `APPROVED_PERMANENT`
 * with a `blob`.
 * @type {{ file: string; changed: string; reason: string; approvedBy: string; cases?: number }[]}
 */
/** The parity snapshots whose host call log apply-intended-snapshot-change-ticket-listing.mjs reconciled (see the last block). */
const TICKET_LISTING_RECONCILED = new Set(['ship-gate', 'child-report-ship-gate', 'hand-off-execution']);
export const APPROVED_THIS_PUSH = [
  {
    file: 'frontend/src/components/BuilderWorkspace.modality.test.tsx',
    changed: 'Moves modality coverage to AppWorkspace.modality.test.tsx on the shared workspace center and bottom panel.',
    reason: 'The old Studio workspace and its header are retired by P5.',
    approvedBy: APPROVED_BY,
  },
  {
    file: 'clients/vscode/webview/src/visualization/visualizationViewState.test.ts',
    cases: 23,
    changed: "Retires the removed three-way switch reducer. worldChangeFocus.test.ts covers read-only, pinned, review and live-write focus.",
    reason: "P5 explicitly deletes the old view switch.",
    approvedBy: APPROVED_BY,
  },
  {
    file: 'clients/vscode/src/panels/projectWebviewPanel.test.ts',
    cases: 1,
    changed: "Retired with the two standalone panels. The shared panel suite covers project scope, initialization and navigation.",
    reason: "The shared workspace owns the authentication frame and routes.",
    approvedBy: APPROVED_BY,
  },
  {
    file: 'brain-embedded/src/useChatTurns.test.tsx',
    blob: 'e40717c208d93d48b989179b3cfcde4d2d2b8a30',
    changed: 'Stop retains queued words on screen, including when the editor routes a typed Stop. The falling edge must send none of the paused turns.',
    reason: 'User-approved 2026-12-14. The requested Stop behavior preserves the person’s queued words until they choose what to do with them.',
    approvedBy: 'repository owner',
  },
  { file: 'api/src/application/workspace/manifestSource.factory.test.ts', changed: 'Check the manifest factory at its moved scheduled run consumer.', reason: 'The container adapter now delegates request construction to scheduledRunBody.', approvedBy: APPROVED_BY },
  { file: 'frontend/src/lib/workforce/tabWorkforces.test.ts', changed: 'Add the signed-in browser transport case.', reason: 'A durable browser tab must be able to send checkpoint and inbox requests.', approvedBy: APPROVED_BY },
  { file: 'api/session-container/workforceRun.test.mjs', changed: 'Assert that the cloud launcher receives its authorised project id.', reason: 'Runs must hand off within the same platform project.', approvedBy: APPROVED_BY },
  { file: 'clients/vscode/src/composerCommands/launcherAgents/platformFetch.test.ts', changed: 'Exercise scoped checkpoint and inbox calls in the extension host.', reason: 'The signed-in relay must refuse requests outside the launch project.', approvedBy: APPROVED_BY },
  { file: 'packages/agent-workforce/src/platformWorkforceState.test.ts', changed: 'Exercise GET separately from PUT and assert recipient-scoped receipts.', reason: 'Distinct subscribers must each consume and checkpoint the same message.', approvedBy: APPROVED_BY },
  { file: 'packages/agent-workforce/src/crossHostWorkforce.test.ts', changed: 'Use a typed relay fixture and expect the recipient-scoped checkpoint receipt.', reason: 'A restart must recognise delivery to the specific agent.', approvedBy: APPROVED_BY },
  { file: 'api/src/infrastructure/repositories/WorkforceCrossHostRepository.pglite.test.ts', changed: 'Use the Node URL type and assert that inactive cursors retain unread rows.', reason: 'Retention must respect the minimum cursor regardless of age.', approvedBy: APPROVED_BY },
  { file: 'frontend/src/components/creation-canvas/room-stations/AgentWorkforceSection.test.tsx', cases: 7, changed: 'The station event, launch and grant cases moved to WorldAgents.test.tsx. Shared World activity tests exercise agent approval isolation and settlement.', reason: 'The station opens the shared World controls for its agent.', approvedBy: APPROVED_BY },
  {
    file: 'packages/agent-tools/src/worktree-path.test.ts',
    changed: 'Allow 30 seconds per fixture that starts real Git and Bash subprocesses.',
    reason: 'The Windows shell subprocesses exceeded the original timer and one reached 20 seconds under load. The original assertions stay intact.',
    approvedBy: APPROVED_BY,
  },
  {
    file: 'api/src/application/llm/mcp/mcpWireClient.session.test.ts',
    changed: 'Stub the independent DNS lookups in the existing fake MCP transport fixtures.',
    reason: 'Keep the reserved test hostname local and preserve all negotiation, tenant scoping and stale-session replay assertions.',
    approvedBy: APPROVED_BY,
  },
  {
    file: 'api/src/application/memory/memoryEmbeddingBackfill.test.ts',
    changed: 'List the expected fingerprint write keys in alphabetical order.',
    reason: 'The assertion sorts the actual keys. Retain the same exact keys and embedding provenance checks.',
    approvedBy: APPROVED_BY,
  },
  {
    file: 'packages/agent-tools/src/git-status.test.ts',
    changed: 'Allow 15 seconds for the fixture that initializes, clones, commits and pushes to a local bare repository.',
    reason: 'The unchanged assertions span multiple git processes. This case exceeded five seconds on Windows even when isolated.',
    approvedBy: APPROVED_BY,
  },
  {
    file: 'frontend/src/lib/auth/tokenRenewal.test.ts',
    changed: 'Spy on Storage.prototype.setItem for the competing-tab fixture.',
    reason: 'REL-02 keeps the simulated lease race observable under jsdom without changing the production token renewal path.',
    approvedBy: APPROVED_BY,
  },
  {
    file: 'frontend/src/lib/visitorJourney.test.ts',
    changed: 'Prepare the real lazy transport policy before the timeout assertion, with a permitted platform preference and origin.',
    reason: 'REL-02 must exercise the intended failing POST and assert that best-effort telemetry stays quiet.',
    approvedBy: APPROVED_BY,
  },
  {
    file: 'packages/agent-tools/src/knowledge/knowledgeWalk.test.ts',
    changed: 'Expect alphabetical order within each depth of both skip-directory fixtures.',
    reason: 'The same suite specifies alphabetical breadth-first traversal. Keep both skip-directory assertions while correcting the expected order.',
    approvedBy: APPROVED_BY,
  },
  {
    file: 'frontend/src/test/setup.ts',
    changed: 'Prefer jsdom Storage for DOM projects when Node leaves localStorage unavailable.',
    reason: 'REL-02 requires DOM quota fixtures to exercise Storage.prototype while retaining the in-memory fallback for Node-only tests.',
    approvedBy: APPROVED_BY,
  },
  {
    file: 'brain-embedded/src/run/brainSettle.test.ts',
    changed: 'Append coverage for typed blocker projection and failed Brain settlement.',
    reason: 'AE-G005 requires the IDE to retain the structured explanation while settling without successful delivery.',
    approvedBy: APPROVED_BY,
  },
  {
    file: 'packages/agent-run/test/guards/finalTurnKernel.test.ts',
    changed: 'Append coverage for admitting and rejecting a typed blocked finish during the final change turn.',
    reason: 'AE-G005 requires the shared final-turn policy to keep ordinary finish gating while representing an actual blocker.',
    approvedBy: APPROVED_BY,
  },
  {
    file: 'api/src/application/runtime/cloudRunTail.test.ts',
    changed: 'Append a case for persisting a typed blocker as an unsuccessful terminal cloud outcome.',
    reason: 'AE-G005 requires cloud settlement to preserve blocker evidence, release leases, and withhold publishing.',
    approvedBy: APPROVED_BY,
  },
  {
    file: 'frontend/src/lib/AuthContext.journal.test.tsx',
    changed: 'Let lazy imports settle before the logout fixture tears down.',
    reason: 'REL-02 should verify the logout journal callback without ending the test environment during auth startup work.',
    approvedBy: APPROVED_BY,
  },
  {
    file: 'packages/app-detect/src/detectors/wranglerDetector.test.ts',
    changed: 'Add canonical Wrangler table-array, Worker and AI false positive fixtures.',
    reason: 'HOST-G005 needs exact binding shape coverage for valid Wrangler configs while retaining the existing detector tests.',
    approvedBy: APPROVED_BY,
  },
  {
    file: 'frontend/src/components/creation-canvas/CreationCanvas.test.tsx',
    changed: 'Assert the default-off Auto mode, both toggle states and persisted values, and the localized thumbnail alt text.',
    reason: 'REL-02 aligns expectations with the intended Auto-mode default and preserves the thumbnail and 3D-file rendering checks.',
    approvedBy: APPROVED_BY,
  },
  {
    file: 'frontend/src/components/BuilderWorkspace.modality.test.tsx',
    changed: 'Use partial auth and API client mocks, retaining the fake token and endpoint.',
    reason: 'REL-02 preserves modality coverage while making transitive session-cleanup imports available.',
    approvedBy: APPROVED_BY,
  },
  {
    file: 'frontend/src/components/creation-canvas/CanvasKnowledgeSurface.test.tsx',
    changed: 'Select the List push button, check that a review link opens Reviews, and expand Search before pressing Escape. Preserve the source dispose mock.',
    reason: 'REL-02 follows the current shared KnowledgeGraphView camera and review controls while retaining the canvas integration checks.',
    approvedBy: APPROVED_BY,
  },
  {
    file: 'api/src/application/ide/customDomain.test.ts',
    changed: 'Append stale-claim cases for successful and unsuccessful DNS proof.',
    reason: 'HOST-04 requires both verification results to be bound to the current domain claim. Existing fixtures and assertions stay intact.',
    approvedBy: APPROVED_BY,
  },
  {
    file: 'packages/code/src/graph/graph.test.ts',
    changed: 'Append a regression requiring identical serialization across filesystem listing orders.',
    reason: 'MEM-10 requires equivalent repository trees to yield the same graph. Existing assertions stay intact.',
    approvedBy: APPROVED_BY,
  },
  {
    file: 'frontend/src/test/compareVendorFacts.test.ts',
    changed: 'Add release-guard fixtures for valid, missing, malformed, expired and duplicate vendor-fact records.',
    reason: 'COM-10 needs positive and negative CLI coverage without changing the live localization catalogs.',
    approvedBy: APPROVED_BY,
  },
  ...[
    ['frontend/src/components/governance/GateReasonList.test.tsx', 'Assert the localized reason with its scan detail.'],
    ['frontend/src/components/desktop/DesktopDownload.test.tsx', 'Assert the canonical namespaced Linux installer label.'],
    ['frontend/src/components/replay/prescriptions/prescriptionCatalog.test.ts', 'Scan the salesRules source after moving the three rules, and retain all rule IDs.'],
    ['frontend/src/hooks/useInstantPreview.lease.test.ts', 'Supply previewOriginTemplate on the runtime mock so lease tests exercise the current WebContainer interface.'],
    ['frontend/src/lib/guestResearchActions.test.ts', 'Assert that the research action declares mutates:false.'],
    ['frontend/src/lib/productHosts.test.ts', 'Inspect the full multiline TOML route array.'],
    ['frontend/src/lib/specVerdictKeys.test.ts', 'Find localization keys in the new namespaces and finite marketSize template branches.'],
    ['frontend/src/components/tools/CodeAuditVisualizer.test.tsx', 'Close the graph review panel using its supported Escape key.'],
    ['frontend/src/test/reactHooksRatchet.test.ts', 'Import the ratchet using a cross-platform path.'],
  ].map(([file, changed]) => ({
    file,
    changed,
    reason: 'REL-02 reconciles the test harness with the supported contract while retaining coverage of the intended behavior.',
    approvedBy: APPROVED_BY,
  })),
  {
    file: 'qa-e2e/tests/studio-offline-acceptance.spec.ts',
    changed: 'Add the legacy board, guest sign-in, offline media and REST reopen scenarios. Reuse the existing signed-in precondition for the six cases that require an authenticated browser state.',
    reason: 'The new scenarios exercise distinct offline and sync behavior. Consolidation retains the same precondition and assertions for each original case.',
    approvedBy: APPROVED_BY,
  },
  {
    file: 'packages/app-detect/src/detectors/remainingDetectors.test.ts',
    changed: 'Add direct registry detector fixtures, including negative cases, for detectors whose behavior previously lacked focused coverage.',
    reason: 'WC-03 requires direct detector coverage. This adds a test file and keeps existing assertions intact.',
    approvedBy: APPROVED_BY,
  },
  {
    file: 'frontend/src/lib/runTarget/browserRunTarget.test.ts',
    changed: 'Append canonical manifest, invalid capability, legacy fallback, ingress mapping, and early manifest-decline coverage.',
    reason: 'Exercise WC-02, WC-03 and WC-05 through the browser runtime start boundary without changing existing assertions.',
    approvedBy: APPROVED_BY,
  },
  {
    file: 'packages/run-guards/src/noProgressChanges.test.ts',
    changed: 'Append a case for repeated successful ticket writes during a change request.',
    reason: 'AE-G004 requires the shared guard to detect a stalled code change even when ticket writes succeed.',
    approvedBy: APPROVED_BY,
  },
  {
    file: 'clients/vscode/src/run/runRecovery.test.ts',
    changed: 'Append a collision case through rail ingestion and host journal recovery.',
    reason: 'AE-G006 requires a server execution and a local host journal with coincident identifiers to stay independently addressable.',
    approvedBy: APPROVED_BY,
  },
  {
    file: 'packages/local-first/src/ingestServerRecords.test.ts',
    changed: 'Append a case for reusing an existing server observation when the remote key changes.',
    reason: 'AE-G006 must preserve remote row identity on upgrades and repeated ingestion.',
    approvedBy: APPROVED_BY,
  },
  {
    file: 'packages/agent-run/test/tools/roleCap.vsix.test.ts',
    changed: "The PROMPT_NAMED fixture list names `builtin_docs_search` in place of `builtin_knowledge_search`; every assertion is unchanged.",
    reason: "Intended rename: the platform docs search tool is advertised as `builtin_docs_search` (resolves to docs.search); the old `builtin_knowledge_search` name still reaches it through the shared alias tier (api/src/application/llm/builtinMcpService.ts, asserted in builtinMcpService.test.ts). The fixture must name the tool the prompt now names.",
    approvedBy: APPROVED_BY,
  },
  ...[
    'brain-embedded/src/handOffExecution.e2e.test.ts',
    'brain-embedded/src/run/turnRecordParity.test.ts',
    'brain-embedded/src/runStore/forcedBriefTail.test.ts',
    'brain-embedded/src/run/parity/scenarios/review.ts',
    'brain-embedded/src/run/parity/scenarios/tools.ts',
    'brain-embedded/src/run/parity/scenarios/turn.ts',
  ].map((file) => ({
    file,
    changed: "A read-only change run's forced hand-off/change turn is expected at 2 x READ_ONLY_STREAK_TURNS (12, the read-only streak's escalation, loop.progress_forced) instead of PLAN_TURN_BUDGET (20, loop.hand_off_due); scenario loopShows name loop.progress_forced; the routing line credits the progress guard.",
    reason: "Operator decision 2026-11-18: the read-only streak (c606ed6ad; made the spec by handOffForcedClash.e2e in 8a1b89420) wins over the 20-turn analysis budget, and the per-turn read ledger rides every tool turn. The 28 affected parity snapshots were regenerated through the authorized REGENERATE.md path the same day.",
    approvedBy: APPROVED_BY,
  })),
  {
    file: 'brain-embedded/src/brainRunStore.test.ts',
    changed: "One expectation: the hand-off test's `builtin_chats_link_ticket` call count is 0 (was 2). And in 'hands overlapping tasks to the coder in order instead of fanning them out' the scripted planner calls `hand_off` on turns 1 AND 2 (was turn 1 only) and the result is read from the LAST tool message (was the first); its three assertions are unchanged.",
    reason: "Intended change (chat-link-on-create): a created work item is linked to its chat BY the create call — the run stamps its server chat onto the create, the server links it — so no separate link call follows a create. The stamped chat is asserted in runStore/createChatStamp.test.ts. Intended change (run #70776, 19c8131bd): the first overlapping hand_off is sent back once naming the clash so the planner can narrow its paths; handed off again unchanged, it runs inline in plan order exactly as the test asserts. The send-back is asserted in handOffClash.e2e.test.ts.",
    approvedBy: APPROVED_BY,
  },
  {
    file: 'brain-embedded/src/ticketToolVocabulary.test.ts',
    changed: "The 'reads an account id from a number or its decimal text, and nothing else' case (serverTicketId) and its import are removed.",
    reason: 'serverTicketId absorbed by parseSyncId/entityIdsOf — platform.md typed entity ids §5; the parse is covered by entityId.test.ts',
    approvedBy: APPROVED_BY,
    cases: 1,
  },
  {
    file: 'brain-embedded/src/run/parity/snapshots.ts',
    changed: "writingSnapshots() is true only when PARITY_SNAPSHOT=write AND an authorized REGENERATE.md (date + 'authorized') sits beside the snapshots (was the env var alone); a gated writeSnapshot() is added.",
    reason: "Intended change (cb7d0f2be, PRD 45 deterministic run gates): regeneration became a deliberate operator action. The edited line TIGHTENS the gate (env var alone no longer arms it), so 'refuses to write a snapshot' in snapshot.test.ts still holds in CI, where no REGENERATE.md exists (none is checked in).",
    approvedBy: APPROVED_BY,
  },
  ...['ship-gate', 'child-report-ship-gate', 'handed-off-commands'].map((id) => ({
    file: `brain-embedded/src/run/parity/snapshots/${id}.json`,
    changed: "the ship directive's step 2 now names the run's reviewer (INDEPENDENT REVIEW when a reviewer is bound, else SELF-REVIEW saying none is set up)",
    reason: "AE-G047, user decision 2026-12-02: the person's independent-review setting decides the reviewer; the prose must match it. Regenerated through the authorized REGENERATE.md path.",
    approvedBy: APPROVED_BY,
  })),
  ...['chat-mode-tools', 'stop-during-fold'].map((id) => ({
    file: `brain-embedded/src/run/parity/snapshots/${id}.json`,
    changed: "Additive only, plus JSON key order: the 'Batch independent reads/searches into ONE turn' operating-contract bullet, a between-turns / context-fold activity status, and the run-outcome row in agentOnly.recorded (was empty).",
    reason: "Intended change (cb7d0f2be, PRD 45 deterministic run gates): the operator regenerated every parity record behind the REGENERATE.md gate. These two hold no work-linking step, so the chat-link reconciliation below never touched them and they carry only the PRD 45 regeneration.",
    approvedBy: APPROVED_BY,
  })),
  {
    file: 'packages/agent-loop/src/chatTicketHealth.test.ts',
    changed: "(0b42a0c29) Three rollupChatTicketHealth toEqual expectations gain openTickets/completedTickets (3 done + 1 cancelled -> 0/3; all-cancelled -> 0/0; in_progress + canceled -> 1/0). (chat #276) effectiveTicketProgress/closedLaneProgress lose their third (unsupportedDelivery) and fourth (whenClosed) arguments: the 'complete'/'passthrough' mode cases are folded into one closed-lane case; an open lane at raw 100 ('in_review', 100) now expects CLAIMED_COMPLETE_PROGRESS_CAP (was 100); a closed lane carrying a stale 75 ('done', 75) now expects 100 (was 75 under passthrough). Rollup fixtures pass the producer's output instead of the deleted flag. Regression cases added for chat #276. (per-kind follow-up) The 'closedLaneProgress (any tier) floors a closed lane and never caps an open one' case becomes 'each kind closes on its own vocabulary' (roadmap 'shipped' 100, spec 'complete' 100, task 'done' at 75 -> 100, spec 'in_progress' 40 stays 40) — closedLaneProgress is deleted; its import is removed. effectiveTicketProgress's `kind` became a required parameter, so every two-argument call gains an explicit 'task' (no expected value changed).",
    reason: "Intended change (0b42a0c29): ChatTicketHealth gained two ticket counts, original pct/done/total kept. Intended change (chat #276, 2026-11-19): 'exact 100 is the only completion signal and only a CLOSED lane emits it' — an in_progress epic whose filed children were all done read 100% on the chat ring while the PRD was still open. A closed lane reads 100 on every surface (server = rail). unsupportedDelivery was fully subsumed by the open-lane cap and deleted; an independent Opus review confirmed the subsumption.",
    approvedBy: APPROVED_BY,
  },
  {
    file: 'api/src/application/brain/ceremonyTicketHealth.test.ts',
    changed: "The unsupported-delivery cases (execution/file-change fixtures for the deleted epicsWithUnsupportedDelivery query) become lane-based cases; 'does not cap a pre-close claim when the live run left no file rows' now expects the claimed-complete cap (was 100); 'stays at 0/5 … parent is done' now expects 100 (closed lane); the docs-only-epic (#6550) and 'coder run changed a non-doc file' cases are dropped — they only exercised the deleted query and are covered by the closed-lane / open-lane cases. Leaf and closed-epic regression cases added. (per-kind follow-up) 'reaches 100% exactly when every story is estimated' (an ACTIVE poker session, 4/4) now expects CLAIMED_COMPLETE_PROGRESS_CAP, with a new case for the same session `completed` reading 100; in the batching case poker:p2 (active, 4/4) expects the cap (was 100).",
    reason: "Intended change (chat #276, 2026-11-19): same rule as chatTicketHealth.test.ts; 'done' now means the lane is closed (completed_at alone no longer counts), so an epic's done/total agrees with its children's chips. Per-kind follow-up (same day): every chat-linked kind closes only on its own status words (TICKET_CLOSED_STATES); an active poker session with every story estimated is not closed, so it reads the claimed-complete rung, not 100.",
    approvedBy: APPROVED_BY,
  },
  {
    file: 'brain-embedded/src/runStore/startRun.lateBackstop.test.ts',
    changed: "The codeRun fixture passes `tools` (builtin_chats_list_tickets) to startRun alongside runTool; every expectation is unchanged.",
    reason: "Intended change (chat #276, 2026-11-19): the ticket backstops read the chat's tickets only where the host's catalog carries the listing tool; the Stop-during-settle case depends on that listing call being made, so the fixture host must declare the tool.",
    approvedBy: APPROVED_BY,
  },
  {
    file: 'api/src/application/task/taskProgressBreakdown.test.ts',
    changed: "'can report delivered merged code as complete before the lane catches up' now expects CLAIMED_COMPLETE_PROGRESS_CAP (was 100). One regression case added (open epic whose subtasks are all closed).",
    reason: "Intended change (chat #276, 2026-11-19): the agent's own task tools (builtinMcpService loadTaskProgress / single-task read) must not report 100 for an open lane while the chat chip reads 75 — the model read 'complete' from its own tool. Every return of buildTaskProgressBreakdown now goes through effectiveTicketProgress.",
    approvedBy: APPROVED_BY,
  },
  // The parity snapshots reconciled with the same intended change by
  // brain-embedded/scripts/apply-intended-snapshot-change-chat-link.mjs (its header names the three edits). In this range they ALSO
  // carry cb7d0f2be's operator regeneration to PRD 45 behaviour (see the chat-mode-tools / stop-during-fold entries above).
  // The SAME 72 records also carry 47642b1d5's epic-parent directive bullet, inserted by
  // brain-embedded/scripts/apply-intended-snapshot-change-epic-parent.mjs — one block covers both, since the last entry per file wins.
  // Three of them (TICKET_LISTING_RECONCILED) also carry the host-call reconciliation of
  // brain-embedded/scripts/apply-intended-snapshot-change-ticket-listing.mjs.
  ...[
    'ask-user-malformed', 'ask-user-terminal', 'big-read-paged', 'budget-warn-stop', 'child-own-transcript', 'child-report-exhausted-stall',
    'child-report-ship-gate', 'child-report-turn-end', 'confirm-approved', 'confirm-declined', 'effort-balanced-thinking', 'effort-quick',
    'effort-thorough-thinking', 'flash-pinned', 'focus-files-once', 'fold-in-tool-loop', 'fold-summary-fails', 'hand-off-execution',
    'handed-off-commands', 'image-attachment', 'image-with-context', 'ledger-in-tail', 'long-chat-folds', 'malformed-call-args', 'mcp-tool',
    'memory-savings', 'model-breaks-mid-answer', 'pinned-model-breaks', 'plain-chat', 'planner-ignores-forced-turn', 'preflight-once',
    'quick-on-flash', 'quick-route', 'read-dedupe', 'reask-discarded', 'reask-fails', 'reask-transport-failure', 'reasoning-next-action',
    'reasoning-replay', 'refusal-401', 'refusal-402-plan', 'refusal-402', 'refusal-429', 'reload-after-fold', 'restated-reply',
    'retry-forced-turn', 'routed-tool-pin', 'ship-gate', 'six-failures-one-turn', 'small-window-tools', 'stall-exhaustion', 'stall-failover',
    'steer-a-child', 'steer-before-command', 'steer-during-tool', 'steer-final-answer', 'steer-stop-word', 'step-numbering', 'stop-before-text',
    'stop-during-hand-off', 'stop-during-stream', 'stop-hook', 'sub-agent-spawn', 'thorough-route', 'tool-failure-breaker',
    'tools-without-runner', 'two-runs-one-fold', 'two-steers-turn-end', 'undelegated-request', 'unknown-tool', 'wait-interrupted', 'work-mode-tools',
  ].map((id) => ({
    file: `brain-embedded/src/run/parity/snapshots/${id}.json`,
    changed: 'The work-linking prompt bullet (and the fold token arithmetic it moves by 8), the removed auto `builtin_chats_link_ticket` step/call, and the run chat stamped on `builtin_tasks_create`. Plus (47642b1d5) the linked-chat EPIC-PARENT directive bullet ("When an open EPIC is linked to this chat… builtin_tickets_from_delta passing parentTaskId… file a child task with builtin_tasks_create (parentTaskId=…)") inserted after the STATUS bullet, and the fold token arithmetic it moves by 95 (estimatedTokens +95, non-zero trimmedTokens −95, the still-over-window notice +95).' +
      (TICKET_LISTING_RECONCILED.has(id)
        ? ' Plus host.toolCalls only: ' + (id === 'hand-off-execution'
          ? 'the trailing builtin_chats_list_tickets is dropped (this host advertises no listing tool).'
          : 'one builtin_chats_list_tickets before the first-edit from_delta (parent-epic lookup), and one before the settle from_delta (the open-work hold; the settle\'s parent-epic lookup reuses it); the trailing listing (the in_progress advance, read fresh) is unchanged.')
        : ''),
    reason: 'Intended change (chat-link-on-create): a created item links its chat in the create call, so the prompt no longer asks for a link step and the run fires none. Applied by brain-embedded/scripts/apply-intended-snapshot-change-chat-link.mjs, not regenerated from the agent. Intended change (47642b1d5, "fix(agent-run): hold a run\'s end while its linked tickets are open…"): chatWorkLinkingDirective gained the epic-parent bullet for a linked chat, so an open epic\'s remaining work is filed under it. Applied by brain-embedded/scripts/apply-intended-snapshot-change-epic-parent.mjs, not regenerated from the agent.' +
      (TICKET_LISTING_RECONCILED.has(id)
        ? ' Intended change (47642b1d5 + the per-run listing memo in runStore/chatTickets.ts): the ticket-list backstops are gated on the listing tool and act only on run-owned tickets, the parent-epic lookup lists once before a mint, and the read-only questions of one settle reuse one listing until an attempted ticket write or a model turn, while every ticket move reads the listing fresh. Applied by brain-embedded/scripts/apply-intended-snapshot-change-ticket-listing.mjs, not regenerated from the agent.'
        : ''),
    approvedBy: APPROVED_BY,
  })),
  // Spawn calls name their `role` (fc939c496, chat #273): a role-less spawn_agent / spawn_agents is refused with a corrective error.
  ...[
    'agent-runtime/src/run/onPremAdapter.test.ts',
    'brain-embedded/src/referenceScenario.test.ts',
    'brain-embedded/src/runStore/earlyDelegation.test.ts',
    'brain-embedded/src/runStore/progressGuard.test.ts',
    'packages/agent-run/test/conformance/referenceScenario.test.ts',
  ].map((file) => ({
    file,
    changed: "The scripted spawn_agent / spawn_agents call's args gain a `role` (explore / review); every expectation is unchanged.",
    reason: 'Intended change (fc939c496, chat #273): spawn_agent / spawn_agents require `role` (audit/compare/align = review, locate/bulk-read = explore, decide = plan) and a missing role is answered with a corrective error instead of a role-less child, so a fixture that delegates must name one to keep exercising the delegation it tests.',
    approvedBy: APPROVED_BY,
  })),
  {
    file: 'packages/agent-run/test/subagents/child.test.ts',
    changed: "The delegating script's spawn_agent args gain `role: \"explore\"`; one case is added (a role-less spawn is refused with MISSING_ROLE_ERROR and nothing is spawned), with its MISSING_ROLE_ERROR import. Every existing expectation is unchanged.",
    reason: 'Intended change (fc939c496, chat #273): spawn_agent / spawn_agents require `role`; a missing role is answered with a corrective error instead of a role-less child. The added case pins the refusal.',
    approvedBy: APPROVED_BY,
  },
  // PRD 48 ship policy (296818c0b, chat #157440): the progress guard ladder is steer -> escalate -> finish and never asks a person.
  {
    file: 'brain-embedded/src/run/parity/scenarios/ends.ts',
    changed: "The ship-gate scenario's h.start gains `...SHIPS_TO_MAIN` (shipPolicy commit_push from project_settings), with its import; every expectation is unchanged.",
    reason: 'Intended change (PRD 48 ship policy): a run pushes to the base branch only when its ship policy says so, so the ship-gate scenario must declare the commit_push policy to keep exercising the push it records.',
    approvedBy: APPROVED_BY,
  },
  {
    file: 'packages/agent-run/test/guards/guardsHook.test.ts',
    changed: "'A3: a parked run skips the next call with an ask_human control, once' becomes 'regression: chat #157440 — A3 never parks a run; an old saved pendingPause is ignored on resume': the hook has no beforeDispatch, and a saved pendingPause key is dropped by the next observe. The header comment says so.",
    reason: 'Intended change (PRD 48 ship policy, chat #157440): the progress guard never asks a human whether to continue — its third trip finishes the run on a no-tools report — so the pause rung, its ask_human control and beforeDispatch are deleted. The old case pinned the superseded behaviour; the new one pins that state saved before the change is harmless.',
    approvedBy: APPROVED_BY,
  },
  {
    file: 'packages/agent-run/test/guards/progressFinish.test.ts',
    changed: "The chat #146477 case drops its two pause expectations (pendingPause undefined, beforeDispatch undefined) and ', never a pause' from its title, since the pause field and beforeDispatch no longer exist. A chat #157440 regression case is added (no stronger model: second trip is a second steer, third trip finishes on a no-tools report, no ask_human).",
    reason: 'Intended change (PRD 48 ship policy, chat #157440): the guard ladder is steer -> escalate -> finish and never pauses for a person, so there is no pause to assert absent; the finish expectations of the original case are unchanged.',
    approvedBy: APPROVED_BY,
  },
  {
    file: 'api/src/application/runtime/cloudAdapter.conformance.test.ts',
    blob: '536a43bb37358e5bc23dde3bd4b8ef84bcc17b95',
    changed: "The `../llm/vendors/registry` vi.mock factory spreads the real module (importOriginal) and overrides only `catalogEntry: () => null` (was a factory exporting catalogEntry alone); the original mock repair preserved its expectations. The conformance comparison now checks measured spans separately from deterministic semantic events.",
    reason: "Mock repair, no behaviour change: modules on the cloud adapter's import path now read the registry at load (llm/vendors/modelTwins.ts calls getCatalog, llm/modelPoolComposition.ts calls autoRoutableModelsByTier), so the catalogEntry-only factory failed the suite before any case ran ('No \"getCatalog\" export is defined on the mock'). The fake the cases depend on (no catalog entry for the fake model) is kept. User-approved 2026-12-14: cloud timing spans have per-execution IDs and resumed ticks measure additional setup. Both runs must write completed timing spans and have identical ordered semantic events and model requests.",
    approvedBy: APPROVED_BY,
  },
  ...[
    'brain-embedded/src/run/brainFold.deadline.test.ts',
    'brain-embedded/src/run/foldParity.test.ts',
    'brain-embedded/src/runStore/continueChat.test.ts',
    'brain-embedded/src/runStore/continueClaim.test.ts',
    'brain-embedded/src/runStore/continueStop.test.ts',
    'brain-embedded/src/runStore/serverChat.test.ts',
    'brain-embedded/src/runStore/startRun.settle.test.ts',
    'brain-embedded/src/test/engineKit.ts',
    'brain-embedded/src/useBrainConversation.test.tsx',
    'brain-embedded/src/useChatTurns.draftStop.test.tsx',
  ].map((file) => ({
    file,
    changed: "Every `startRun(...)` / `useBrainConversation(...)` call (and the engineKit scenario type) gains `entryPoint: 'vscode'`; no expectation changes.",
    reason: "Intended change (a0c2321c6): `entryPoint` is now a required field of BrainRunRequest and of useBrainConversation's options, so each fixture names the door it runs through. A fixture field, no weakened assertion.",
    approvedBy: APPROVED_BY,
  })),
  ...[
    'packages/agent-run/test/channels/killedCommand.test.ts',
    'packages/agent-run/test/cloud/cloudPolicy.test.ts',
    'packages/agent-run/test/cloud/modelHandoff.test.ts',
    'packages/agent-run/test/compaction/applyCompaction.test.ts',
    'packages/agent-run/test/steering/notStartedRegistry.test.ts',
    'packages/agent-run/test/support/policyContext.ts',
    'packages/agent-run/test/telemetry/costTally.test.ts',
    'packages/agent-run/test/telemetry/outcomeRow.test.ts',
  ].map((file) => ({
    file,
    changed: "`freshState(policy, task)` becomes `freshState(policy)` at the fixture's call sites; no expectation changes.",
    reason: "Intended change (2a9de14d9): freshState no longer takes the task (runState.ts), so the fixtures drop the argument. A signature follow-through, no weakened assertion.",
    approvedBy: APPROVED_BY,
  })),
  ...[
    'agent-runtime/src/conformance/crossAdapter.test.ts',
    'brain-embedded/src/crossAdapterConformance.test.ts',
    'brain-embedded/src/test/brainRunHarness.ts',
  ].map((file) => ({
    file,
    changed: "The one entry call is `openRun` (was `runAgent`) and the expected trace is CONFORMANCE_ENTRY_TRACE (was CONFORMANCE_TRACE); the harness builds the model hook via createModelHook/recordedPreflight and passes `surface: { preflight }`. The expected trace is asserted exactly as before.",
    reason: "Intended change (24d65d520, 5eb3411d6): the run entry point is openRun and its conformance trace is renamed for the entry-point door; the same adapters are compared against the same single trace.",
    approvedBy: APPROVED_BY,
  })),
  ...[
    'brain-embedded/src/run/conformance.test.ts',
  ].map((file) => ({
    file,
    changed: "ENTRY_POINTS is `ALL_ENTRY_POINTS` from @builderforce/learned-routing (was the literal ['vscode', 'web', 'rovr']).",
    reason: "Intended change (f2947bc38): the entry-point list has one owner so a new door is covered automatically; it covers at least the three doors it listed.",
    approvedBy: APPROVED_BY,
  })),
  {
    file: 'agent-runtime/src/run/channelOutcome.test.ts',
    changed: "The scripted tool is `exec` running `npm test` (was `echo`) and the outcome row additionally expects `verify: \"passed\"`; every earlier field is asserted as before.",
    reason: "Intended change (5eb3411d6): the channel outcome row now records a verify result derived from a completed test command, so the fixture's tool must be a command. An assertion is added, none loosened.",
    approvedBy: APPROVED_BY,
  },
  {
    file: 'agent-runtime/src/run/channelRebuild.test.ts',
    changed: "The three Agents are built with `tools: [read]` (a stub `read` tool); no expectation changes.",
    reason: "Mock repair (5eb3411d6): the rebuilt channel agent now requires a tool catalog, so the fixture supplies one.",
    approvedBy: APPROVED_BY,
  },
  {
    file: 'brain-embedded/src/run/parity/gates.test.ts',
    changed: "The expected wire text is `builtin_reviews_record refused: no independently approved review exists for the current diff.` (was `no reviewGate-approved independent review exists for the current diff`).",
    reason: "Intended change (2a9de14d9, shipGates.ts): the refusal names the tool and says 'independently approved'; the test still asserts the same refusal reaches the wire.",
    approvedBy: APPROVED_BY,
  },
  {
    file: 'brain-embedded/src/run/parity/oracle.files.txt',
    changed: "`clients/vscode/src/nativeBrainRun.setup.test.ts` is replaced by `oneRunDoor.test.ts` and `participantRun.test.ts`.",
    reason: "Intended change (5eb3411d6): nativeBrainRun was split and its setup tests moved into those two files, which are now in the oracle list.",
    approvedBy: APPROVED_BY,
  },
  {
    file: 'brain-embedded/src/run/parity/runOracle.mjs',
    changed: "The vitest invocation adds `--reporter=default --reporter=hanging-process` before the oracle files (and the line is re-quoted with single quotes); cwd, stdio, shell and the exit status are unchanged.",
    reason: "Runner-only change: the hanging-process reporter names the handle that keeps a parity run from exiting, so an oracle hang in CI is diagnosable. It runs the same oracle files through the same package config; no test file, case or assertion changes.",
    approvedBy: APPROVED_BY,
  },
  {
    file: 'api/src/application/runtime/cloudRunTail.test.ts',
    changed: "The settle-result `toEqual` now also expects a `blocker` field (AE-08 typed blocker), alongside the fields it already asserted.",
    reason: "Intended change (AE-08): the cloud settle result now carries the typed, redacted run blocker, and this test pins the exact result shape. No case is removed and no existing expectation is loosened.",
    approvedBy: APPROVED_BY,
  },
  {
    file: 'clients/vscode/src/nativeBrainRun.setup.test.ts',
    changed: "Deleted; its cases live in `oneRunDoor.test.ts` and `participantRun.test.ts` (both in the oracle list).",
    reason: "Intended change (5eb3411d6): nativeBrainRun was split; the successor suites are larger (92 + 503 lines vs 169).",
    approvedBy: APPROVED_BY,
    cases: 5,
  },
  ...[
    'clients/vscode/src/brainRunHost.entryPoint.test.ts',
    'clients/vscode/src/brainRunHost.identityTimeout.test.ts',
  ].map((file) => ({
    file,
    changed: "`transientRunPersistence` is imported from `./nativeRunStream` (was `./nativeBrainRun`) via a dynamic import.",
    reason: "Import move (a0c2321c6) that the guard cannot normalise because it is a dynamic `await import`; no assertion changes.",
    approvedBy: APPROVED_BY,
  })),
  {
    file: 'clients/vscode/src/brain/brainRunHost.identityTimeout.test.ts',
    changed: "The dynamic `await import('@seanhogg/builderforce-brain-embedded')` destructure was merged into one line (691e42d7b) and split back into two (`resetBrainRunStore` alone, then the persistence/identity/snapshot helpers; 9d39bbd80). Same bindings from the same module.",
    reason: "Import-only change the guard cannot normalise because it is a dynamic `await import`; no case, assertion or fixture changes (planning model, 2026-11-29, red-main fix).",
    approvedBy: APPROVED_BY,
  },
  {
    file: 'packages/tool-output-policy/src/index.test.ts',
    changed: "The case \"regression: the policy constant IS memory's CHARS_PER_TOKEN (one owner, no second 4)\" and its `@seanhogg/builderforce-memory/tokens` import are deleted; the caps import is renamed to `CHARS_PER_TOKEN`. Every other case is unchanged.",
    reason: "User decision 2026-11-29 (\"remove the CHARS_PER_TOKEN, its stupid and should be a constant\"): tool-output-policy owns a plain `CHARS_PER_TOKEN = 4` and no longer imports memory (the import broke the MCP/kernel installs, the agent-runtime CLI bundle and the dependency-free container module). The dropped case pinned the superseded memory ownership; charsPerToken.regression.test.ts pins the new one.",
    approvedBy: APPROVED_BY,
    cases: 1,
  },
  {
    file: 'packages/agent-loop/src/subagent.test.ts',
    changed: "The sub-agent prompt expectation is /carry out your slice end to end/ (was /every tool your owner holds/) in two places; unverified-claim cases are added.",
    reason: "Intended change (fbaa577bc, subagent.ts): the child prompt wording changed to 'Use the tools available in this run to carry out your slice end to end'; the test still pins that the prompt tells the child to do its slice.",
    approvedBy: APPROVED_BY,
  },
  // Operator-approved parity re-record, 2026-11-25 (REGENERATE.md placed, snapshots written with PARITY_SNAPSHOT=write, marker deleted).
  ...["ask-user-malformed","ask-user-terminal","big-read-paged","budget-warn-stop","chat-mode-tools","child-own-transcript","child-report-exhausted-stall","child-report-ship-gate","child-report-turn-end","confirm-approved","confirm-declined","effort-balanced-thinking","effort-quick","effort-thorough-thinking","flash-pinned","focus-files-once","fold-in-tool-loop","fold-summary-fails","hand-off-execution","handed-off-commands","image-attachment","image-with-context","ledger-in-tail","long-chat-folds","malformed-call-args","mcp-tool","memory-savings","model-breaks-mid-answer","pinned-model-breaks","plain-chat","planner-ignores-forced-turn","preflight-once","quick-on-flash","quick-route","read-dedupe","reask-discarded","reask-fails","reask-transport-failure","reasoning-next-action","reasoning-replay","refusal-401","refusal-402-plan","refusal-402","refusal-429","reload-after-fold","restated-reply","retry-forced-turn","routed-tool-pin","ship-gate","six-failures-one-turn","small-window-tools","stall-exhaustion","stall-failover","steer-a-child","steer-before-command","steer-during-tool","steer-final-answer","steer-stop-word","step-numbering","stop-before-text","stop-during-fold","stop-during-hand-off","stop-during-stream","stop-hook","sub-agent-spawn","thorough-route","tool-failure-breaker","tools-without-runner","two-runs-one-fold","two-steers-turn-end","undelegated-request","unknown-tool","wait-interrupted","work-mode-tools"].map((id) => ({
    file: `brain-embedded/src/run/parity/snapshots/${id}.json`,
    changed: 'Re-recorded from the agent: runs without req.pipeline are routed (run.pipeline_route trace row, pipelineRoute/routeScore call metadata; a question starts in the code stage, whose role cap drops hand_off and the unmatched spawn_agent from the menu); the persisted run.preflight step; the failure-streak forced-synthesis and "Progress check (first warning)" wording; close-out inside the run (builtin_tickets_from_delta rows precede the final assistant message, bounded by settleMs).',
    reason: 'Operator approval 2026-11-25 ("keep the new behaviour"): intended changes 210986709 (default pipeline routing), a0c2321c6, 6c48fd797, c56ce694e, 24d65d520, 2a9de14d9 and the run.preflight step. Real regressions were fixed in 329b38376 and are not re-recorded. Regenerated behind the gated REGENERATE.md protocol (snapshots.ts), not hand-edited.',
    approvedBy: APPROVED_BY,
  })),
  {
    file: 'brain-embedded/src/run/areaR/steer.test.ts',
    changed: '"both tickets are filed and traced before the run settles": the request carries a userTurn ending "— run the full pipeline". The expectation is unchanged.',
    reason: 'Operator approval 2026-11-25 (210986709): hand_off is a plan-stage tool and the default routing starts a question in the code stage; the override keeps the case on the plan stage whose hand-off it tests.',
    approvedBy: APPROVED_BY,
  },
  {
    file: 'brain-embedded/src/runStore/startRun.lateBackstop.test.ts',
    changed: '"no second run starts until the unwinding run releases" becomes "...the closing-out run releases": it waits 60 ms instead of for !isRunning, asserts isRunning stays true while close-out hangs (and after the second request joins), and asserts the joined words were applied to the transcript of the run (steer.applied) instead of left in the inbox. (Also the earlier codeRun fixture change: it passes tools with builtin_chats_list_tickets.)',
    reason: 'Operator approval 2026-11-25: close-out now runs inside the run, so isRunning stays true until the close-out settles (bounded by settleMs) and the joined request is applied by that run on release. The invariant (no second run starts; the words are not dropped) is unchanged. Earlier: intended change (chat #276, 2026-11-19), the ticket backstops read the tickets of the chat only where the catalog carries the listing tool.',
    approvedBy: APPROVED_BY,
  },
  {
    file: 'brain-embedded/src/runStore/progressGuard.advisory.test.ts',
    changed: 'Deleted with the module it tested (progressGuard.ts, progressBudget.ts, cacheServedStreak.ts).',
    reason: 'Operator approval 2026-12-01 (standing approval): the Brain progress guard had no live caller after the ship-policy ladder moved into packages/agent-run (loopGuards); dead code is deleted with its tests, and the live ladder stays covered by packages/agent-run/test/guards/loopGuards.test.ts.',
    approvedBy: APPROVED_BY,
  },
  {
    file: 'packages/agent-run/test/budget/sharedLedgerAbort.test.ts',
    blob: 'c00353cc09e963892041effd9c0e6f59660a231c',
    changed: "'the declared reply cap is sent' is replaced: the reply reserve no longer equals reserveTokens and a declared reply size is never sent as max_tokens; the hold's output side follows replyTokensFor (decision.maxTokens, then the transport's maxOutput, then the declared size). The rest of the file only gains cases (holds after compaction and context pack, waiting for room, one model decision per turn); SYNTHESIS_MAX_TOKENS is imported from runSynthesis.js.",
    reason: 'Workforce budget overrun fix (2026-12-09, Opus-reviewed rounds 5-8): max_tokens is sent only when the model policy names one, and the per-turn hold is sized by the one reply-size rule shared with workforce admission, so the old assertions pinned the superseded behaviour.',
    approvedBy: APPROVED_BY,
  },
  {
    file: 'packages/design-system/src/react/Icon.test.tsx',
    changed: "'passes svg props through' passes `style={{ flexShrink: 0 }}` and asserts `svg.style.flexShrink` is '0' instead of `flex: 'none'` / `svg.style.flex` 'none'.",
    reason: "The shorthand `flex: none` is serialised as `0 0 auto` by the frontend's jsdom (CSS-equivalent); a longhand keeps the same pass-through intent without depending on the DOM implementation's serialisation.",
    approvedBy: APPROVED_BY,
  },
];
export const APPROVED = [...APPROVED_PERMANENT, ...APPROVED_THIS_PUSH];
