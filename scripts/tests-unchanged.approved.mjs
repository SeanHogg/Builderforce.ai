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
/** The owner delegated the review; the reviewer was not the planning model. */
const REVIEWED_FOR_OWNER = 'Claude, for the owner';
/**
 * Approvals that OUTLIVE the ship gate: each is bound to `blob`, the git blob hash of the file's content as it was approved. The guard
 * fails when the file's current blob differs, so the next editor must re-approve (a new blob, a new reason) instead of riding an old
 * exemption. Compute it with `git hash-object <file>`.
 * @type {{ file: string; blob: string; changed: string; reason: string; approvedBy: string; cases?: number }[]}
 */
export const APPROVED_PERMANENT = [
  {
    file: 'clients/vscode/src/composerCommands/dispatch.test.ts',
    blob: '95066bc36af84ee9ead3f1b2eb9e0453432e4d93',
    changed: 'Extend the complete help listing and cover scoped, escaped and bare /improve.',
    reason: 'The requested shared agent action adds a command to the VSIX registry. Preserve all existing assertions.',
    approvedBy: APPROVED_BY,
  },
  {
    file: 'packages/agent-tools/src/run-delta/rules/scalingWork.test.ts',
    blob: '4a5125f9ad39595cd20b7c72ec2a0dca1538f829',
    changed: 'Count unclosed fetch, select, SQL tail and nested rejection-handler scans at the existing sizes and limit.',
    reason: 'Measure the approved pipeline change without relaxing any existing threshold.',
    approvedBy: APPROVED_BY,
  },
  {
    file: 'api/src/application/runtime/cloudAgent/routing.creditPolicy.test.ts',
    blob: 'a26a28769bfbdbaf0752db7981f13841bec965ca',
    changed: 'Use the held submitter and exercise an exemption failure and an already classified ticket.',
    reason: 'Measure the approved pipeline change without relaxing any existing threshold.',
    approvedBy: APPROVED_BY,
  },
  {
    file: 'api/src/application/runtime/costLoop/costLoopSession.test.ts',
    blob: '1d51eefb98acc22ff29894372e313d15be81e2ab',
    changed: 'Supply the required payload in the session fixture.',
    reason: 'Measure the approved pipeline change without relaxing any existing threshold.',
    approvedBy: APPROVED_BY,
  },
  {
    file: 'api/src/application/runtime/costLoop/runBudget.tiered.test.ts',
    blob: 'cb93824a40cc6ed27ba987d269596db3c4dab355',
    changed: 'Exercise reporting with malformed payload text after removing the redundant database read.',
    reason: 'Measure the approved pipeline change without relaxing any existing threshold.',
    approvedBy: APPROVED_BY,
  },
  {
    file: 'api/src/application/runtime/cloudRunAdmission.test.ts',
    blob: '4a1eea61960c5010ace8e82b03dd6386491df0aa',
    changed: 'Use held inputs and count ticket and execution reads during policy and identity checks.',
    reason: 'Measure the approved pipeline change without relaxing any existing threshold.',
    approvedBy: APPROVED_BY,
  },
  {
    file: 'api/src/application/repos/resolveDefaultRepo.test.ts',
    blob: '508c3c564fe675715078b3c00ba3ec17f06da924',
    changed: 'Check the pinned repository and refusal of mismatched task and tenant IDs.',
    reason: 'Measure the approved pipeline change without relaxing any existing threshold.',
    approvedBy: APPROVED_BY,
  },
  // Own Model spans name a model only to the workspace that owns it, coordinator-approved 2026-12-25.
  {
    file: 'agent-runtime/src/run/onPremLocalFirst.test.ts',
    blob: '31a7a201abb7a93aa065143c466516083c66e135',
    changed: 'The four cases that expect an own_model.serve span now name the workspace the host is linked to and give the tenant model a row that workspace owns. The row with no trace is an owned row without one, where it was no row at all. No assertion changed and no case removed.',
    reason: 'An injected span poster that named no workspace used to get every span. It is now held to the ownership rule like the host\'s own poster, so a case that expects a span must show whose the model is.',
    approvedBy: APPROVED_BY,
  },
  // Type-only, 2026-12-25: agent-run's tests now compile, so CI typechecks them (release.yml verify-kernel).
  ...[
    ['packages/agent-run/test/kernelSelection.memo.test.ts', 'acb4fc5da983b539d036d516c61063e83feb998c', 'The `names` helper accepts the `void` a tools hook may answer (an empty list, as before).'],
    ['packages/agent-run/test/tools/selectionInputs.test.ts', 'e3bbd72ccb9da646297cc5376969a29a2daf394a', 'The transcript rows of the outcome are read as RunMessage[].'],
  ].map(([file, blob, changed]) => ({ file, blob, changed: `${changed} No assertion or input changed.`, reason: 'The six type errors came with the file (922ea1d8f); vitest does not typecheck, so nothing reported them.', approvedBy: APPROVED_BY })),
  // One kernel loop per run on a store that keeps nothing (openRun.ts), 2026-12-25.
  {
    file: 'packages/agent-run/test/entry/checkpointNonDurableStore.regression.test.ts',
    blob: '4dfb92fb75821acf2a4457919c6b338213fa501f',
    changed: 'On a NON-durable store the run now settles once (was once per step) and its trace holds one kernel tick (was 20): the settle counts expected are 1, and the delivered-trace comparison leaves out only the invocation count and the top-level kernel spans, whose exact counts are asserted per store kind instead. The durable store stays pinned at one settle, snapshot and save per step, now by exact number in every case (5 of 5, 20 of 20). Requests, outcome, kept rows and every other span and count are still compared whole. No case removed.',
    reason: 'openRun crosses the steps of a non-durable run inside one kernel loop, since its per-step settle saved nothing. The old counts pinned that settle. Planning-model decision under the user\'s standing approval for the protected-test consequences of an approved change.',
    approvedBy: APPROVED_BY,
  },
  // The live Canvas browser tests follow the deployed app; each edit reviewed against its product commit, 2026-12-25.
  ...[
  ].map(([file, blob, changed]) => ({
    file, blob, changed, approvedBy: APPROVED_BY,
    reason: 'Deliberate product changes moved what these tests drive: board sync (057a1dd8e), the model choice before the first send, the team brief before the grants (0fddc220c), the World without a separate fallback page (c54669dca0), and new boards without sample cards. No scenario is dropped.',
  })),
  {
    file: 'packages/agent-run/test/telemetry/kernelOperationSpans.regression.test.ts',
    blob: 'a9edb3eef0c8f3bad12c9e79a304c095eb1d29f3',
    changed: 'The containment case expects one top-level kernel span per tick (the trace\'s invocations, 2 here) instead of one per run, and holds each new span to its own step\'s kernel span; it now also asserts the spans exist at steps 0 and 1. The orchestration-total assertion is unchanged.',
    reason: 'The case never passed: openRun ticks once per turn, and the registry declares the kernel stage per invocation (workflowRegistry.ts).',
    approvedBy: APPROVED_BY,
  },
  // Agent World drawer slide, coordinator-approved 2026-12-24.
  // Agent World badge bands, coordinator-approved 2026-12-24 (review findings brief): decided by camera distance, not px per unit.
  {
    file: 'packages/knowledge-graph-view/src/stage/interaction/placeHover.regression.test.tsx',
    blob: '33caa63c018ad1e166748d668562f7354f36a171',
    changed: 'The badge zoom bands case asserts the modes at camera distances 52, 57.9, 58.1, 40.1 and 39.9 on 600px and 900px stages instead of the FAR_PX / NEAR_PX values (19 and 28 px per metre). The pinned-badge case takes its lift from plateClearance() instead of PLATE_CLEAR_PX (the same 30px) and its view from viewAt(39). Every other case is unchanged.',
    reason: 'The px-per-unit bands depended on the stage height, so the opening view showed bare dots on a stage under about 720px. The mockup reads the camera distance alone (rig.r, M:3020-3021).',
    approvedBy: APPROVED_BY,
  },
  // Agent World fidelity, coordinator-approved 2026-12-24: the standup preset is now the Agent World design's furnished room.
  {
    file: 'frontend/src/lib/canvas/roomDesign.test.ts',
    blob: 'ae2fdc8f8ad98253c24234bfa57589afe7b03d6b',
    changed: 'The standup seat count goes from 0 to 8 (six chairs round the table, two on the sofa).',
    reason: 'standup preset now the mockup\'s furnished room (M:1465-1474)',
    approvedBy: APPROVED_BY,
  },
  {
    file: 'api/src/application/marketplace/stageChecks.space.test.ts',
    blob: '71a65ca6130ac8a645aad593251ed1f1d6399dc4',
    changed: 'The standup room now passes space.seats (it seats eight); the stand-in-a-ring warn case keeps its assertion on a custom room holding only a round table.',
    reason: 'standup preset now the mockup\'s furnished room (M:1465-1474)',
    approvedBy: APPROVED_BY,
  },
  // pipeline-bench, user-approved 2026-12-24: the per-span DB writers (cloud timelineSink.workflow, on-prem persistSpan) are deleted, since
  // every host delivers its span trace once in the run's final outcome. The tests that asserted a row per span now assert none, and the
  // helpers left with only test callers (workflowAuditRow, readAuditRows, workflowMetricsOfAuditRows) are retired with their cases.
  {
    file: 'agent-runtime/src/run/relayRunSinks.test.ts',
    blob: 'c241cbc1d6a8f74685d7229c699503c924a7562e',
    changed: 'The two cases asserting a closed span persists one `workflow` audit row (owner, and a sub-agent row tagged with its label) become regression cases asserting no span row is written and that neither the sinks nor forChild expose onWorkflow; a third asserts the event port still carries a workflow hook, so spans are still collected for the outcome trace.',
    reason: 'User-approved 2026-12-24: the on-prem relay no longer writes a row per span (efficiency.sink-write-amplification fired in every on-prem bench cell). The trace rides the outcome row.',
    approvedBy: APPROVED_BY,
  },
  {
    file: 'packages/agent-run/test/telemetry/workflowReader.test.ts',
    blob: '84a7a1e6130db64415a6d65af52d6ea728204a62',
    cases: 2,
    changed: 'Removed the readAuditRows cases (cloud detail / on-prem args audit rows; a span seen live and read back from its store kept once). The late-opening-copy regression case is kept minus its readAuditRows line.',
    reason: 'User-approved 2026-12-24: readAuditRows / workflowMetricsOfAuditRows are deleted, since no host persists span rows. Start ordering stays covered by the two-runs case.',
    approvedBy: APPROVED_BY,
  },
  {
    file: 'packages/agent-run/test/telemetry/workflowMetrics.test.ts',
    blob: '5ccf72c81bc402399b3dddf343a94667c26959a9',
    changed: 'The span-label case drops its two workflowAuditRow assertions (renamed "labels a span for every reader"); the label assertion is unchanged.',
    reason: 'User-approved 2026-12-24: workflowAuditRow is deleted, since no host writes a row per span.',
    approvedBy: APPROVED_BY,
  },
  // token-memo review, user-approved 2026-12-25: run-policy's toolSchemaTokens is retired (zero production callers left).
  {
    file: 'packages/run-policy/src/handoffBudget.test.ts',
    blob: 'cf7993bd2c2bb8ae820ffb21f09eeb0ad69331a7',
    cases: 1,
    changed: 'Removed the "prices the advertised schemas with the caller estimator, and nothing for none" case and toolSchemaTokens from the import line; every other case is unchanged.',
    reason: 'User-approved 2026-12-25 (16-step reduction): helper retired, its only callers moved to toolsTokensOf',
    approvedBy: APPROVED_BY,
  },
  {
    file: 'packages/agent-run/test/cloud/modelRetryContext.test.ts',
    blob: '9f1afacdda5c88bd244045a8f1d9d4c77dcdbbc6',
    changed: 'The render spy watches renderTurnTail instead of withVolatileTail; it still expects exactly one render for the turn and its retry, and every request assertion is unchanged.',
    reason: 'User-approved 2026-12-25 (16-step reduction): the kernel renders the volatile tail once in prepareTurn (renderTurnTail) and the hold, the request and the hand-off figure reuse it, so withVolatileTail is no longer called on a prepared turn. The one-render-per-turn intent is what the case still pins.',
    approvedBy: APPROVED_BY,
  },
  {
    file: 'clients/vscode/src/runDelta/analyzers/duplicates.perfBudget.test.ts', blob: '49f322aa86cb9cfcdd60fd85bb2355180f6a81ca', approvedBy: 'planning model',
    changed: 'The grammarWasmBytes helper sums the grammar files installedTreeSitterFiles locates (was one tree-sitter-wasms out/ directory); the budget assertions are unchanged.',
    reason: 'Grammars now come from two places (@repomix/tree-sitter-wasms and the vendored Rust/Swift wasms); the one source map locates every file the bundle copies.',
  },
  {
    file: 'agent-runtime/src/agents/on-prem-semantic.test.ts', blob: 'af23bf0cd8e5ce817027d785fad2a66911e75192', approvedBy: 'planning model',
    changed: 'The fixture\'s runtime wasm file is named through TREE_SITTER_RUNTIME_WASM (was the literal tree-sitter.wasm); its assertions are unchanged.',
    reason: 'web-tree-sitter ≥0.25 renamed its runtime wasm; naming it through the one constant keeps the fixture in step with the shipped directory.',
  },
  {
    file: 'packages/code/src/parse/node/grammars.test.ts', blob: '956e155436ef17ef20c435002b8f918146f8b56a', approvedBy: 'planning model',
    changed: 'The runtime wasm the manifest names is web-tree-sitter.wasm (was tree-sitter.wasm); the assertion is otherwise unchanged.',
    reason: 'web-tree-sitter ≥0.25 renamed its runtime wasm; the test pins the manifest to the installed file name.',
  },
  {
    file: 'packages/code/src/parse/grammars.test.ts', blob: '629fcc4ef745941efe1efd1332ba4ceabdf9b59a', approvedBy: 'planning model',
    changed: 'The version case reads the installed versions through installedPackageVersion and expects the tag @repomix/tree-sitter-wasms@…+tree-sitter-rust@0.24.2+tree-sitter-swift@0.7.3+web-tree-sitter@…; a source-map case is new.',
    reason: 'web-tree-sitter ≥0.25 does not export its package.json, the grammar package is now @repomix/tree-sitter-wasms, and the vendored grammars join the cache tag.',
  },
  {
    file: 'packages/agent-tools/src/node-file-facts.test.ts', blob: 'bb50b531dc6eb9e95ccb348480c429d34ec394f5', approvedBy: 'planning model',
    changed: 'The grammar-version case reads both installed versions through installedPackageVersion (@builderforce/code/parse/node) and names @repomix/tree-sitter-wasms; its assertions are unchanged.',
    reason: 'web-tree-sitter ≥0.25 does not export its package.json and the grammar package is now @repomix/tree-sitter-wasms; one helper reads both, shared with parse/grammars.test.ts.',
  },
  {
    file: 'packages/agent-tools/src/run-delta/analysis/duplicatesAnalyzerReview.test.ts', blob: '0db36a5ee4de29cb386c0cf2b60a723afeda4696', approvedBy: 'planning model',
    changed: 'The PARTIAL_RUST fixture is a stray `@@@ ;` token run before the clean functions (was the repack.rs multi-line `#![cfg_attr]`); every assertion is unchanged.',
    reason: 'The upgraded Rust grammar (web-tree-sitter 0.27.3 with @repomix/tree-sitter-wasms 0.1.19 and the vendored Rust 0.24.2 / Swift 0.7.3 grammars) parses the repack.rs multi-line `#![cfg_attr]` cleanly, so a partly measured fixture needs a real ERROR outside every unit.',
  },
  {
    file: 'packages/code/src/duplicates/platformSegmentScan.test.ts', blob: '92aecb951fb248136782b4ba2e9844aeae2820e7', approvedBy: 'planning model',
    changed: 'The linear-time case uses a 4000-part segment under a 1000 ms bound (was 120 parts under 20 ms, which could flake on a loaded CI and might pass on the cubic scan), and two structural cases are added: MAX_COMPOUND_PARTS is 2 for the current data, and x86_x86_x86_64 rejoins its final x86_64. Cases 4 -> 6, none dropped.',
    reason: 'Review of e9a4b60e5 (LOW): the regression must fail on the old cubic scan and never flake on wall-clock noise; the look-ahead bound and a deep longest-match rejoin are pinned structurally.',
  },
  {
    file: 'packages/code/src/duplicates/languages.test.ts', blob: 'bff96681a3465d505d628afcb566d4761410ab22', approvedBy: 'planning model',
    changed: 'The pinned DETECTOR_VERSION moves 12 → 19; the JS/TS digest assertion it guards is unchanged. Then: The pin moves on to 20, then 21 (12 → 21 in all); the JS/TS digest assertion it guards is unchanged.',
    reason: 'The multi-language review fixes bump the detector (v13 … v18, then v19: declared compound platform words and target-triple qualifiers, the source-set arch gated by isPlatformBound) so every cached grouping is invalidated; the line pins the cache version only. Then: v20 is the tree-sitter grammar upgrade (web-tree-sitter 0.27.3 with @repomix/tree-sitter-wasms 0.1.19 and the vendored Rust 0.24.2 / Swift 0.7.3 grammars): every cached fingerprint is invalidated; the line pins the cache version only. Then: v21 (2026-12-25) stops measuring wasm-bindgen snippets, so a grouping cached under the old rule is not compared with a new one; under the user\'s standing approval for the protected-test consequences of an approved change.',
  },
  {
    file: 'packages/code/src/duplicates/sourceSets.test.ts', blob: 'b7221a4b6bf0c07466f0f45b36ff8399d82ac97b', approvedBy: 'planning model',
    changed: 'Review 6: androidUnitTest → androidUnitTests in the non-match list; the iosArm64Main + linuxX64Main pair resolves on arch; cases 11 → 13. Review 7: the deleted sourceSetMatcher export is replaced by sourceSetReader in the one data-driven case (import line and three expectations read the reader result .os); cases 13.',
    reason: 'Duplicate reviews 6-7: KMP Native / UnitTest / InstrumentedTest, the source-set arch word, and one source-set reader with no dead matcher export.',
  },
  {
    file: 'packages/code/src/duplicates/platformBound.test.ts', blob: '7230b3ff63e19643184052805cd69b2d5026bb10', approvedBy: 'planning model',
    changed: 'One case title: a source-set segment counts as a directory segment only (it now also counts on the arch axis); its assertions are unchanged. Earlier (review 5, L-c): bare android / ios Java and AndroidMain are not OS-bound; the Java android + windows pair is near; nested pairs fold. Cases 15.',
    reason: 'Duplicate reviews 4-6: when unsure, a duplicate fails; only a KMP source-set segment or an all-platform-word segment names a platform.',
  },
  {
    file: 'packages/agent-tools/src/run-delta/analysis/duplicatesJsClaim.test.ts', blob: 'fea44d763462d6e6a27c09a9b8218ca3b4ba0d17', approvedBy: 'planning model',
    changed: 'The unbound-host case claims [] on a tree with no JS file (was its [js] floor) and a new case claims [js] with a JS file; lineOf builds rows with the engine writer runOf (carries the languagesClaim marker). Cases 8 → 10, none dropped.',
    reason: 'Duplicate reviews 4 (L6) and 5 (L-c, L-d): a result names js only when a JS/TS file was measured on every host, and rows carry the claim marker so a legacy unbound floor is never proof.',
  },
  {
    file: 'packages/agent-tools/src/run-delta/analysis/duplicatesAnalyzerSyntax.test.ts', blob: '2d6f288ff0363532afcce479b4532f42a2515d1f', approvedBy: 'planning model',
    changed: 'Three `languages` assertions: a Rust-only tree with the port bound claims [rust]; a grammar that never loads on a Rust-only tree claims []; a host without the port on a Rust-only tree claims [] (was its [js] floor). Every other assertion is unchanged.',
    reason: '`languages` means a measured file. Duplicate reviews 3 (MED 1) and 4 (L6): a result names `js` only when a JS/TS file was measured, port bound or not (no floor); the old expectations pinned the false claim on trees with no JS file.',
  },
  {
    file: 'packages/agent-tools/src/run-delta/analysis/duplicatesMeasuredLanguages.test.ts', blob: '3611e1d1921e92696151a5e5f81cb7f22470e842', approvedBy: 'planning model',
    changed: 'Exactly: the first case title says "names rust alone"; two expectations drop `js` ([rust], [rust, python]); the unbound case is retitled and expects [] (was [js]). The PARTIAL_RUST fixture and errorLine are unchanged. Then: The PARTIAL_RUST fixture is a stray `@@@ ;` token run before a clean function (was the repack.rs multi-line `#![cfg_attr]`), so the partial file\'s errorLine is 1 (was 2).',
    reason: 'Duplicate reviews 3 (MED 1) and 4 (L6): a result names `js` only when a JS/TS file was measured, port bound or not (no floor); the old expectations pinned the false claim on trees with no JS file. Then: The upgraded Rust grammar (web-tree-sitter 0.27.3 with @repomix/tree-sitter-wasms 0.1.19 and the vendored Rust 0.24.2 / Swift 0.7.3 grammars) parses the repack.rs multi-line `#![cfg_attr]` cleanly, so a partly measured fixture needs a real ERROR outside every unit; the error is now on the first line.',
  },
  {
    file: 'packages/agent-tools/src/knowledge/timeBudgetedYield.runtime.test.ts', blob: '49d7604aa2be123ed63f8e072c5c786edadb687f', approvedBy: 'planning model',
    changed: 'The source-text case (retitled "re-exports the ONE lap from @builderforce/code/schedule") asserts only that the file re-exports @builderforce/code/schedule; the bare-setImmediate scan is removed. Cases 5 → 5.',
    reason: 'The lap moved to @builderforce/code/schedule, whose own source test (packages/code/src/schedule/timeBudgetedYield.source.test.ts) holds the no-bare-setImmediate check; scanning a one-line re-export for it proved nothing.',
  },
  {
    file: 'packages/knowledge-graph-view/src/delta/history/duplicationText.test.ts', blob: 'f344d0b444b9b57bea446795a5089d94d0a9efbb', approvedBy: 'planning model',
    changed: 'The labels literal gains `duplicationPartlyMeasured` (one line); every assertion is unchanged.',
    reason: 'Duplicate review 4 (L4): `duplicationPartlyMeasured` is a required history label (catalog in en/de/es/fr/zh), with no English fallback in code.',
  },
  {
    file: 'clients/vscode/src/runDelta/analyzers/duplicatesTierLanguages.test.ts', blob: '0846e26b97b270c73d8166b834df99032863590b', approvedBy: 'planning model',
    changed: 'The after-side `languages` expectation is exactly [rust] (was arrayContaining [js, rust]) on a Rust-only tree.',
    reason: 'Review MED 1 (third duplicate review): with the tree-sitter port bound, a result names `js` only when a JS/TS file was measured; the old expectation pinned the false claim on a tree with no JS file.',
  },
  {
    file: 'packages/code/src/duplicates/platforms.test.ts', blob: '8a2623a696df8928aee30a73545bda4fb732568d', approvedBy: 'planning model',
    changed: 'The ios/ + android/ JS helper pair is a near duplicate (was a platform-alternative on the os axis); its title says so. The by-name half is unchanged.',
    reason: 'Review MED 4: the os axis applies only to OS-bound languages (C, C++, Rust, Go, Swift, C#; Java/Kotlin in an Android source set); a JS copy per OS directory runs on one interpreter and is a real duplicate.',
  },
  {
    file: 'packages/code/src/duplicates/syntax/syntaxPartial.test.ts', blob: '36d3cbe6414b1529874b9ed96ea793adddd59ad3', approvedBy: 'planning model',
    changed: 'The partial-parse expectations carry `errorRegions` (1 for the mangled Rust attribute, 0 for the Swift case) and the error text names the error regions. Then: The repack.rs multi-line `#![cfg_attr]` and Swift `#expect` regressions are renamed and inverted to fully measured (no partial, no error); new partial-parse cases (a broken function skipped; an ERROR region outside any unit) carry the `errorRegions` and error-text expectations.',
    reason: 'Review (second duplicate review): an ERROR node outside every unit is lost code `skippedUnits` never counted, so a partly measured file reports it; the old expectations pinned the undercount. Then: The grammar upgrade (web-tree-sitter 0.27.3 with @repomix/tree-sitter-wasms 0.1.19 and the vendored Rust 0.24.2 / Swift 0.7.3 grammars) parses both former failures cleanly, so the old expectations pinned the old grammars\' errors; partial measurement keeps its coverage through fixtures that are real syntax errors.',
  },
  {
    file: 'packages/agent-run/test/entry/openRun.test.ts',
    blob: '7805184e773346b632cd263e7253e7a7df84461a',
    approvedBy: 'user',
    changed: 'Require one start and compose pair per invocation. Compare every other event in order and retain save, route and grade assertions.',
    reason: 'The user approved the scoped parity assertion. Only a new invocation restoring JSON repeats setup after the first settle.',
  },
  ...[
    ['api/src/application/marketing/growthOps.test.ts', '9812427d1ae9bbe71fda3e5a12cdac239de281bb', 'brandKits'],
    ['api/src/application/sales/revenueIntel.test.ts', 'fb6498a3acb941f65559fd4280bac935aeb3215c', 'riIcps'],
  ].map(([file, blob, table]) => ({
    file, blob, approvedBy: 'user',
    changed: `Verify the ${table} writer delegates to the shared tenant default transaction.`,
    reason: 'The shared writer owns both updates. Check the transaction, clear, selection and tenant filters there.',
  })),
  // User-approved locator and navigation corrections. Keep all existing acceptance scenarios.
  ...[
  ].map(([file, blob, changed]) => ({
    file, blob, changed, approvedBy: 'user',
    reason: 'The deployed UI moved editing to the rail and consolidated the room in the World. Use the current accessible controls and routes.',
  })),
  {
    file: 'qa-e2e/tests/accessibility-wcag22.spec.ts', blob: '544cf90fa42d61952f8608f758e11470bbe57028', approvedBy: 'user (2026-12-31)',
    // Run the accessibility audit for both themes and assert the active theme before measuring contrast.
    changed: 'The named complementary region and the necessary-only action by keyboard (approved by the user). 2026-12-31: the page audits run with reduced motion, as a guest, and check that the page they audit is the one they opened.',
    reason: 'The audit could measure contrast during a 0.35 s entry fade, and signed in its result for `/` changed between tries. The audited pages, rules and assertion are the same.',
  },
  // Studio consolidates into the canvas (pipeline-bench WP-E, 2026-12-15, Opus-reviewed): /studio is a permanent redirect to the canvas
  // route, the studio origin and namespace are gone, and these tests follow the route, origin, label or surface name they assert.
  ...[
    ['api/src/application/shared/trustedReturnUrl.test.ts', 'ee35f5f7a53953a9b8cdf47967f222f9b48f6b89', 'Return-URL cases that used the studio origin/path use the canvas route; the trust decision asserted is unchanged.'],
    ['api/src/domain/marketing/GuestPrompt.test.ts', '44dbdf32483c57564a43e965a6c5f1b32343cbc5', 'A studio guest prompt now resolves to the canvas surface; one regression case pins the legacy studio value mapping to canvas.'],
    ['api/src/presentation/middleware/cors.test.ts', 'c3dd0316729917846ffeb946be37599964082531', 'The removed studio origin is expected to be refused instead of allowed; the other origins are unchanged.'],
    ['clients/vscode/src/projects/projectTypeActions.test.ts', 'cc03151bdec3b4d395f644b9a1a78925b5fe701d', 'The project-type action opens the canvas route instead of /studio. Re-bound 2026-12-24 (Model Studio in the editor, 784072a71): one added regression case pins that a command action passes its args (builderforce.openModelStudio { tab }); no existing assertion changed.'],
    ['frontend/src/components/creation-canvas/canvasAppSurface.test.tsx', '0f4a1a6b2e56acc418fab9401f0609b1757edf86', "Re-bound 2026-12-29 (product rename): product names only, the model starter is matched by its new label, BuilderForce model; no case or matcher changes. The app link expected is the canvas app path instead of the studio one. Earlier approval kept: in \"the panel's own X closes the surface\" the surface lookup is screen.getByTestId (useKeepAliveSlot positions the kept-alive host over the slot instead of reparenting it into the dialog). Re-approved for AE-G105 (2026-12-16): the panel cases render through the shared ObjectPanel (InPanel harness) and close via its X (AGENT_WORLD_COPY_EN.close); see the APPROVED_THIS_PUSH entry. Re-bound 2026-12-16 (Agent World review): import-only, ObjectPanel now comes from the package's /testing entry (it is a host-test export, not part of the public index). Re-bound 2026-12-16 (World App picker): the session() fixture also carries startingNew: false and startNewApp, which the session app shape now requires; no assertion changes. Re-bound 2026-12-24 (Model Studio starters, 784072a71): next/navigation's useRouter is mocked and one added regression case pins that the AI project types are Model Studio starters that navigate client-side and never drop a card; no existing assertion changed."],
    ['frontend/src/components/creation-canvas/testing/canvasContextReads.test.tsx', '4a58e656e3a822b60e3ff7e43247b8c92d806040', 'Surface names and paths read studio -> canvas.'],
    // The World link keeps the /create address, current-page state and leave-board guard.
    ['frontend/src/components/navigation/useNewCanvas.test.tsx', '36f0dd81b5e7f29158474c1f296ecaa12edfe18f', 'The new-canvas destination is the canvas path builder. 2026-12-30: cases are added for a board write still open, an unmounted menu and a second press; the mock gains the exports they need. No assertion changes. Re-bound 2027-01-02 by the planning model: one case is added (a project the host selected ties the board before the list is read) and the mock type gains hostProject.'],
    ['frontend/src/lib/canvas/startCreationSession.test.ts', 'c382d6502a2f560c475492566dec47092502eda1', "surface: 'studio' becomes surface: 'canvas'; the expected outcomes are unchanged."],
    ['frontend/src/lib/canvasLens.test.ts', '526cf4068d60a7388cfda1b554d49149c7a0d0cb', 'Re-bound 2026-12-31 (the World is the only workspace): The Media lens\'s initial view is `room` instead of the deleted `board`; every other field is still asserted. Before: Studio-path lens cases are removed (the studio lens is gone); canvas lens cases now come from the one board-path builder.'],
    ['frontend/src/lib/openedBoardHref.test.ts', 'd18c617f3687adc1d905198b69f905994d3372e3', 'Opened-board hrefs read /create instead of /studio.'],
    ['frontend/src/lib/productHosts.test.ts', 'dd7bc9218dd21c76f7e95c403e5c31d411bd4e62', 'The studio product host is removed; its cases now expect the canvas host, except the auth callback, which the retired host still serves (round-1 redirect expectation removed; regression case added).'],
    ['frontend/src/lib/serviceWorkerOffline.test.ts', '67f9fa7606121c5c197eb799c8c112c282260861', 'Studio shell cases become canvas device-shell cases, plus regressions that an offline legacy /studio bookmark opens the canvas shell and an online one reaches the server redirect. Re-bound 2026-12-26 (Canvas review): the worker is given a console, since its install catch now reports; the fake network answers the shell chunk as a script, since only a usable script is kept; one regression case added for that report.'],
    ['frontend/src/lib/shellRouting.test.ts', '7a9d0ad7aa5d5e8bdcddc688a8ea0f3ceea3eddd', 'Studio shell-routing cases are removed or retargeted to the canvas route.'],
    ['frontend/src/middleware.test.ts', '4adb3e6bae669d2f6dd33f4c65296a019409d519', 'One expected redirect target changes; regressions added for the /studio permanent redirects (query order, malformed escapes, same-origin, matcher) and /ide decoding.'],
    ['packages/ide-templates/src/projectTypes.test.ts', '42d1fe01935f51d3074dede77cdc32e9c6b731f7', 'The project-type launch path expected is the canvas route; a regression case pins that no type opens /studio. Re-bound 2026-12-24 (Model Studio in the editor, 784072a71): ai-existing now opens the Model Studio by command, so its first run is [pickModel, command]; the /create/build regression case is replaced by stronger ones (every AI type opens the Model Studio on its tab, none uses openWeb or the Evermind sidebar, each registers a modelStudio canvas starter, the movie stays the one card starter). Re-bound 2026-12-27 with planning model approval. Add ai-optimization to the exact roster and to the editor and web tab checks, keeping every existing case.'],
    ['api/src/application/creation/boardSnapshotWriter.test.ts', '42fd8d48c6b7f13e59fe7dd434622a02484cdef4', 'One assertion reads the written preview through writtenPreview() (rendered SQL) instead of objectContaining on the payload, plus that import line; the preview now keeps the row frontier atomically in SQL. Re-bound 2027-01-02 by the planning model: one regression case is added for what stood on the board before and after; no existing assertion changed. Re-bound 2027-01-02 by the planning model: the fake update answers the row it wrote, because the preview is stored only for the revision that was read; one regression case is added; no assertion changed.'],
    ['api/src/application/creation/creationGraphWriter.perEdit.test.ts', 'bbd4f9196e96cd274561ea0a7cfcca38eadf3274', 'Line 78 splits: canvasRevision/viewport stay asserted on the payload, objectCount is asserted on writtenPreview() of the rendered preview SQL; plus that import line.'],
  ].map(([file, blob, changed, reviewer]) => ({
    file,
    blob,
    changed,
    reason: 'Studio consolidates into the canvas (pipeline-bench WP-E, 2026-12-15): the test follows the route/origin/surface it asserts.',
    approvedBy: reviewer ?? APPROVED_BY,
  })),
  {
    file: 'api/src/application/guest/guestToolTokens.test.ts',
    blob: 'c00ff6133713723a9cdf8bce1dc6e0711a8299cb',
    changed: 'Line 17: the guest tool-turn output ceiling is expected to be 8_192 instead of 3_200. The chat ceiling (700), the turn caps and every other assertion are unchanged.',
    reason: 'Intended change (2026-12-23, $0-until-necessary): a guest is served by the free pool only (guestProxy closes every paid overflow through the guest credit policy), so a larger tool-turn ceiling costs nothing, while a truncated artifact write wastes a whole retry.',
    approvedBy: APPROVED_BY,
  },
  {
    file: 'api/src/application/eval/agentBenchmarkSweep.batch.test.ts',
    blob: '28b5122c9711b5b34ed6795368fa143f91dd27d0',
    changed: "Setup only: one vi.mock line stubs '../credits/tenantCreditPolicy' (tenantCreditRouting resolves the open paid route) so the sweep's new credit-policy read does not touch a real wallet. Every case and assertion is unchanged.",
    reason: 'Intended change (2026-12-23, $0-until-necessary): runTenantBenchmark now routes answerCase through the tenant credit policy (a Free or zero-credit tenant never reaches paid overflow); without the stub the wallet read fails in the test and adds a reported error the isolation assertion counts.',
    approvedBy: APPROVED_BY,
  },
  {
    file: 'frontend/src/lib/cspUnsafeEval.test.ts',
    blob: '26095d880b7a17ee4de119130b97df76276a3b69',
    changed: "Keep the securityHeaders.cjs loader and all notebook and page checks. Require exactly two worker CSP entries and test the training worker URL, near misses and production policy.",
    reason: "The precompiled WebContainer program gets its own exact worker policy that denies all network and dynamic compilation. The notebook and page policies remain unchanged.",
    approvedBy: APPROVED_BY,
  },
  {
    file: 'api/src/application/memory/recallEval/recallEval.test.ts',
    blob: '0f9c398603604ab0ea0aff92601fc91b978c6635',
    changed: "The header comment names the relevance floor and RANKER becomes 'rankMemoryArms+bm25+floor@v2'. The BASELINE_PATH .href fix stays; no assertion changes.",
    reason: "MEM-G001: the ranker revision is part of the baseline identity, so a new ranker must carry a new name for the committed baseline to stay attributable",
    approvedBy: APPROVED_BY,
  },
  {
    file: 'packages/brain-embedded/src/run/parity/oracle.test.ts',
    blob: '8c607e3ef233318dc2fcd1e06f5149be9e9abf43',
    changed: "Two path lines only: the repo root climbs one more level (`'../../../../..'`), and the scanned source directory is `packages/brain-embedded/src`. Every case and assertion is unchanged.",
    reason: 'UP-G016 (2026-12-15) moved brain-embedded from the repo root into packages/, so the test finds the same files from one level deeper.',
    approvedBy: APPROVED_BY,
  },
  {
    file: 'packages/brain-embedded/src/run/parity/oracle.test.ts',
    blob: '8c607e3ef233318dc2fcd1e06f5149be9e9abf43',
    changed: "Two path lines only: the repo root climbs one more level (`'../../../../..'`), and the scanned source directory is `packages/brain-embedded/src`. Every case and assertion is unchanged.",
    reason: 'UP-G016 (2026-12-15) moved brain-embedded from the repo root into packages/, so the test finds the same files from one level deeper.',
    approvedBy: APPROVED_BY,
  },
  {
    file: 'frontend/src/components/runDelta/ProjectRunDeltas.test.tsx',
    blob: 'dfd4fc8d27aff02f97df30b316731b75580c0b2a',
    changed: 'Exercises navigation from the stored before.baseCommit to the same project World timeline.',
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
    blob: '13cbf450230538b33c95d3318dcfe2a3b94fadbd',
    changed: "Checks live mutation counts and focus through the new drawer predicate while retaining replay filtering. AE-G103 (1c18f0769) then added one scopedActivity import and one new regression case (a chat-scoped panel keeps only its own paused spans); no existing assertion changed.",
    reason: "Changes now opens in the World drawer; Pause / Resume adds a paused span to the timeline lane.",
    approvedBy: APPROVED_BY,
  },
  {
    file: 'clients/vscode/src/panels/visualizationPanel.test.ts',
    blob: '5889c5170342e720e126d548f3a7040eb1df999e',
    // Exercise World places without a selected project, message routing, visibility and disposal.
    // Re-bound 2026-12-31: appends two regression cases, an object opening on its own canvas and Insights without a project.
    changed: "Adds regressions for project labels and deep links, board authorization and historical audit source revisions; adds a regression that a failed gitContext import on Open on GitHub is surfaced (mocks gain workspace and surfaceError). Re-bound 2027-01-01: removes the case that closing the panel saves the office edit still settling, with the host function it called. Re-bound 2027-01-02 by the planning model: three regression cases are added, with the mocks they need; no existing assertion changed.",
    reason: "The shared panel owns these actions for all entry points. The editor no longer keeps an office of its own (one World in every product): it is the session's room object, and the session's board saves its last edit when it closes (useBoardAutosave.regression.test.tsx).",
    approvedBy: 'user (2026-12-31); the 2027-01-01 re-binding by the planning model',
  },
  {
    file: 'clients/vscode/src/contracts/authPanelSync.test.ts',
    blob: 'f787b48ab6f7dc717b1f13ccd6520fc20e1cce46',
    // Retire two listener and initialization tests for the removed Evermind view. Assert the shared workspace authentication frame and single launcher.
    // Re-bound 2026-12-31: the token hand-over moved from useBoardAuth to the one useTokenBridge; the token gate and self-mint assertions are unchanged.
    // Re-bound 2027-01-01: the token is workspace-aware (a token for another workspace is not handed over and does not open the board); the five source-text assertions follow the source and none is looser.
    changed: "Checks the one remaining embedded canvas authentication gate and removes assertions that read deleted panel files. The sign-in fixture now ends at signOut after removal of automatic project selection. All sign-in assertions remain unchanged.",
    reason: "Every World place receives the workspace authentication frame.",
    approvedBy: 'user (2026-12-31)',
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
    file: 'clients/vscode/src/composerCommands/launcherAgents/pluginManifestBudget.test.ts',
    blob: '4e6b43b37a5d411751591121e630d1c619573b25',
    changed: 'The launch harness spies on the workforce controls mount under its new name.',
    reason: 'The DOM office has been removed. The budget and cleanup assertions stay intact.',
    approvedBy: APPROVED_BY,
  },
  {
    file: 'clients/vscode/src/composerCommands/launcherAgents/plugin.test.ts',
    blob: 'dafa0cbabac8cde93232974caa7f8874e91e3b19',
    changed: "Re-bound 2026-12-31 (Agent World systems): the launcher's growth brief form is removed because an agent's duty is now saved on its session in the World, so its case became 'regression: a whole growth team is reviewed and started like any other…': no form, the sentence naming where duties are set, and the grant review still gates the start. Earlier: Checks the launcher open button and fixed host event, and scopes the original no-model text assertion to its notice.",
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
    blob: '76d83ec88a859f1a487488a6bc6e78436f97a87e',
    changed: "Replaces desk geometry checks with roster coverage and a no-second-scene assertion. Message delivery is verified in the feed.",
    reason: "Re-approved 2026-12-31: action buttons are icons, so the no-second-scene check ignores a button's own icon and still refuses any other svg or canvas; icon cases and a touch-label case are added. World geometry and communication now belong to the common stage. The workforce panel retains controls, events and governance.",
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
    blob: 'da5481444c7a7d1f07ed0e40a1d4a4af80935add',
    changed: 'The hidden file anchor is checked against the shared building-door clearance. Re-approved after WP-D (831732568): a selected floor now has exactly one wireframe box per floor (was: more wireframes than floors) and at least one dimmed box.',
    reason: 'P4 grounds avatars at the building entrance. The invisible overview slot now carries that entrance directly. WP-D (agent-world fidelity inventory §4 Interior) dims the other floors to .12 like the mockup instead of wireframing them; the new expectation is an exact count plus a new dim assertion, so no assertion is weakened.',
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
    blob: 'd839859a91e64189c2a9c6bcb313b74a3a3f130f',
    changed: 'The exact camera-name matrix covers canonical cameras. World alias equality has a worker regression. Re-bound 2027-01-02 by the planning model: cases are only added.',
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
    file: 'packages/brain-embedded/src/run/parity/recorder.ts',
    blob: '57032731635024d84c226ee7a79d26a2333afd4c',
    changed: 'The recording persistence fake takes `chatId: RunKey`: the persisted row records `savedChatOf(chatId)` (a string key records chat 0) and getMessages compares the stored RunKey. Every recorded field and expectation is unchanged for numeric chats. Re-approved 2026-12-16 (a1d94c521): `copyWire` is deleted here; its body moved verbatim to `@builderforce/pipeline-bench/wire-mask` (`copyWire<T>`), which harness.ts now imports.',
    reason: 'Intended change (6c00eec96, 2026-12-08): BrainRunPersistence.sendMessages/getMessages widen chatId to RunKey so canvas session runs type-check; the fake must implement the widened port or the brain-embedded dts build (and VSIX packaging) fails. 2026-12-16: the bench stores masked request hashes in its cassettes, so the wire copy moved to one shared home (extract, not duplicate); the same signal/transport-stripping deep copy runs for every recorded call.',
    approvedBy: APPROVED_BY,
  },
  {
    file: 'packages/brain-embedded/src/run/parity/harness.ts',
    blob: 'b9f0ddbd7d2fd54e23618aacd1531fbed2970624',
    changed: 'Imports `copyWire` and `normalise` from `@builderforce/pipeline-bench/wire-mask` instead of `./recorder` / `./normalise`, and the one wire-push line calls `copyWire<WireCall>(...)` (the shared function is generic). The recorded wire entry and the summary flag are unchanged.',
    reason: 'Intended change (a1d94c521, 2026-12-16): copyWire and the volatile-field masker (normalise.ts rules 1-5) moved verbatim to pipeline-bench/wire-mask so the bench can hash requests with the same masking; the parity harness imports the single copy.',
    approvedBy: APPROVED_BY,
  },
  {
    file: 'packages/brain-embedded/src/run/parity/normalise.ts',
    blob: 'fb2860685e07adde54d79458bb6356a46ec10d04',
    changed: 'Rules 1-5 (UUID / fallback-id numbering, instant keys, duration keys, ISO instants in text, epoch run clocks) and `normaliser`/`normalise` are removed here; the header points at `@builderforce/pipeline-bench/wire-mask`, which holds the same regexes, key sets and walk byte-for-byte (covered by wireMask.test.ts). Rule 6 (`wireEquivalent`) and `withoutUniformTelemetry` stay unchanged. Re-bound 2026-12-18 (pipeline-bench D4): rule 10 is added to `wireEquivalent` — a `temperature` equal to the ONE role table\'s value for the request\'s role (`samplingFor`), with no `topP`, is dropped as the body its absence builds; any other temperature is still a difference (normalise.sampling.test.ts). Re-bound 2026-12-24: rule 7 also drops \'trace\' and \'efficiency\' (the run\'s own span trace and its efficiency report, migrations 1427 / 0041), 17 → 19 fields.',
    reason: 'Intended change (a1d94c521, 2026-12-16): extract, not duplicate. The bench needs the identical masking outside tests to hash cassette requests; the parity harness imports normalise from the shared module, so every snapshot is masked exactly as before. D4 (2026-12-18): the agent now sends the sampling its model policy decided, and the stream sends the same table value when given none, so the two bodies are equivalent by construction. 2026-12-24: the two new fields are the agent\'s own telemetry, the same category rule 7 already drops; every field the stored row also carries is still compared.',
    approvedBy: APPROVED_BY,
  },
  // pipeline-bench D4 (2026-12-18): every surface names the ONE code-change tool set, so an unpinned on-prem run in `plan` re-asks its
  // first edit of the coding model (as the Brain already did). The scripts gain the coder's answer; no assertion changes.
  {
    file: 'agent-runtime/src/run/onPremRunRecord.test.ts',
    blob: 'b6991d2065108859e7e25f804561f0bc63962cc9',
    changed: 'One scripted turn is added after the planner\'s edit_file: the coding model\'s answer to the D4 re-ask (`toolUse("3c", "edit_file", …)`, the same call). Every assertion is unchanged and the run stays unpinned.',
    reason: 'Intended change (pipeline-bench D4): the planner\'s first code change is re-asked of the coder on every surface, so the scripted transport needs the coder\'s turn; without it the re-ask consumed the next entry and the edit never ran.',
    approvedBy: APPROVED_BY,
  },
  ...[
    ['packages/brain-embedded/src/run/parity/snapshots/six-failures-one-turn.json', 'd1e892e70baf541d618e75e1f6e9231aeb4e009e', 'The closing step retains its approved plan role. On 2026-12-27 the operator approved only the exact system prompt replacement from 5d14bd12ca. No counts or traces changed.'],
    ['packages/brain-embedded/src/run/parity/snapshots/tool-failure-breaker.json', '21b101aa292722db1116bd00b5931d8088a84c0c', 'The closing step retains its approved plan role. On 2026-12-27 the operator approved only the exact system prompt replacement from 5d14bd12ca. No counts or traces changed.'],
    ['packages/brain-embedded/src/run/parity/snapshots.ts', '1862492be6558523a1297be7682039cc4ab06d25', 'Header comment only: records the D4 hand-update of the two snapshots above.'],
  ].map(([file, blob, changed]) => ({
    file,
    blob,
    changed,
    reason: 'Intended change (pipeline-bench D4, 2026-12-18): the closing synthesis of a tool run keeps the run\'s role (agent-run closingModelContext) instead of asking for `chat`, so the role table samples it as the run\'s work; bound to the blob so a later edit needs its own approval.',
    approvedBy: APPROVED_BY,
  })),
  {
    file: 'api/src/application/runtime/transportProxy.droppedFields.test.ts',
    blob: 'c3645622380a4bfc28074c94a2b3dd915d5eaa08',
    changed: 'One expected value gains `sampling: { temperature: 0.2 }` (the body\'s temperature, carried as ModelRequest.sampling). The title and every other assertion are unchanged.',
    reason: 'Intended change (pipeline-bench D4): the cloud proxy seam carries a body\'s temperature to the transport as the turn\'s sampling (samplingOfOpenAiFields) instead of dropping it, so the operator\'s or role\'s sampling reaches the model.',
    approvedBy: APPROVED_BY,
  },
  {
    file: 'packages/brain-embedded/src/streamChatCompletion.test.ts',
    blob: '726dce37cee42e884b1c6976080573e88607935d',
    changed: 'Line 221: the expected temperature of a `role: \'code\'` call is 0.2 instead of 0.3. Re-approved 2026-12-22: line 213, the Kimi Code (`k3`) transport on the `openai` wire, gains `acceptsPromptCacheKey: true`. The title and every other assertion are unchanged.',
    reason: 'Intended changes: (pipeline-bench D4) the Brain stream samples from the ONE role table (code = 0.2) instead of a hard-coded 0.3 for every turn; (2026-12-22, googleai 400 "Unknown name prompt_cache_key") a direct runtime wire sends prompt_cache_key only when the local runtime registry opts it in (only Kimi Code does), so the test that models Kimi Code declares the opt-in it now needs.',
    approvedBy: APPROVED_BY,
  },
  {
    file: 'agent-runtime/src/run/onPremAdapter.test.ts',
    blob: '3db6332405d2c8c2d979b5a3d6a4ccbf2ed73053',
    changed: 'Re-bound 2026-12-18 (D8 §2.2): the import line also takes renderStandardsSection and STANDARDS_SECTION_HEADING. The conformance case asserts each on-prem system row holds the standards heading once, then compares the requests with that exact block (renderStandardsSection()) removed from the system row (an emptied system row dropped) against the unchanged direct runAgent requests. The persona case asserts messages[0] is a system row that starts with "You are Ada." and holds the heading once instead of equalling "You are Ada."; the messages[1] user assertion and every other case are unchanged. Earlier approval kept: the path-scoped block gate case scripts WRITE_SECRET twice: the planner\'s write and the coder\'s answer to the D4 re-ask. Every assertion is unchanged.',
    reason: 'D8 §2.2: an on-prem owner that can change code carries the engineering-standards block; parity compared without it. Earlier: Intended change (pipeline-bench D4): without the coder\'s turn the re-ask consumed `{ content: "blocked" }` and the gate was never exercised; with it the coder repeats the write and the gate refuses it, so the case tests what it names again.',
    approvedBy: APPROVED_BY,
  },
  {
    file: 'packages/brain-embedded/src/test/continueHarness.ts',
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
    blob: '783b293130d521fbdaf94401b20635721b1a4b42',
    changed: "The host fixture's `verifyPin: undefined` becomes `reviewPin: undefined`; every expectation is unchanged. Re-approved 2026-11-25 for an append-only case (2a9de14d9): 'attributes the child to its owner even when the durable cursor describes the child itself'; every existing line unchanged. Re-approved 2026-12-03: the cloudLoopControl mock follows the source rename applyPendingSteering → drainSteers; no assertion changed. Re-approved 2026-12-17 (db38edb8b): the dispatch-attribution expectation is strengthened to also pin `depth: 1` and `owner: 'Reviewer'`; nothing is weakened.",
    reason: "Intended change (6e6911185, BYO role routing, chat #153027): code review is its own `review` role, so the cloud host's review pin is named for it. A rename only. The appended case pins sub-agent dispatch attribution (parentRunId is the owner's run, not the child's).",
    approvedBy: APPROVED_BY,
  },
  {
    file: 'packages/brain-embedded/src/hostModelStream.test.ts',
    blob: 'e25f5b9acd50c38792dae92805e5fcc3d2763b43',
    // Cover ordered gateway and Kimi account attempts, including stopping after the host answers.
    changed: "Ten account mocks change from `async () => [kimi]` to `async () => ({ accounts: [kimi] })`; the import gains `ByoOrderQuery`; cases are added for lead/trail placement, free-first and the Hybrid Auto account-first order. Every original routing outcome is asserted as before. 2026-11-27: the local-engine fixtures' runtime id and model refs change from `synapse` / `local/synapse/…` to `bfi-serve` / `local/bfi-serve/…`; no assertion changes. 2026-11-28: the one import line changes from `@builderforce/local-inference` to `@seanhogg/builderforce-local-inference` (the package was renamed for its npm publish); nothing else changes.",
    reason: "Intended change (6e6911185, BYO role routing, chat #153027): the accounts port now returns the server-ordered `{ accounts, freeFirst }` so a host-called account takes its place in the tenant's order instead of always leading. Re-approved 2026-11-27 for INF-G012 push 1: the `bfi serve` runtime id was renamed from `synapse` to `bfi-serve` (the typed registry no longer lists `synapse`; legacy refs are covered by alias tests in local-inference).",
    approvedBy: 'user (2026-12-31)',
  },
  {
    file: 'packages/brain-embedded/src/localFirstTransport.test.ts',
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
    file: 'packages/brain-embedded/src/run/brainCloseOut.test.ts',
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
    file: 'packages/brain-embedded/src/browserEngine.test.ts',
    blob: 'a3f2350acb825a9d3676e05166c71585e7831aba',
    changed: "The model label is 'Gemini Nano (Chrome)' (was 'Gemini Nano'); 'never offers a model that would have to download first' becomes 'reports a not-ready model as a downloadable/downloading row'; the fallback window and resolved model read builtInModelIdentity(). 2026-11-28: the one import line changes from `@builderforce/local-inference` to `@seanhogg/builderforce-local-inference` (the package was renamed for its npm publish); nothing else changes.",
    reason: "PRD 42 A1: the built-in browser model is named per vendor (Gemini Nano (Chrome) / Phi-4-mini (Edge)), and a downloadable or downloading model is reported as a state row instead of null (unavailable is still null). The old assertions describe the superseded behaviour.",
    approvedBy: APPROVED_BY,
  },
  {
    file: 'packages/brain-embedded/src/run/areaR/menu.test.ts',
    blob: '3dd0f07718fbcb060105f838985aabe87f044e9c',
    changed: "'once planning closes…' expects the code-turn menu (edit_file, ask_user and the three router tools) instead of the 64-tool menu minus hand_off; 'a catalog the limit holds whole…' builds a 20+2 tool fixture (was 62+2). Its assertions are unchanged. Re-approved 2026-11-21: R7 'a tool an EARLIER run called pins nothing in the next one' becomes 'stays pinned in the next one' (not.toContain → toContain). Re-approved 2026-11-25: the ranked-catalog case and 'a catalog the limit holds whole shows no router once hand_off closes' take a userTurn ending '— run the full pipeline'; every expectation is unchanged.",
    reason: "Stale premise since cda0c33e9: the turn after planning closes is a CODE turn, capped by roleCap.ts (22 tools, no catalog-order backfill), so a 64-tool menu can no longer appear there. The fixture shrinks so that 'a catalog the limit holds whole is never trimmed' still holds under the code cap. Re-approved 2026-11-21 (operator, agent-execution-efficiency review): a tool the conversation already called stays advertised in the next run (runStore/conversationPins.ts, capped at 8 and by the role cap); the old rule dropped it and a run called a tool missing from its menu. Re-approved 2026-11-25 (operator, via the session; 210986709): runs are routed by default and a question starts in the code stage, whose role cap has no hand_off, so the two plan-stage cases name the person's own full-pipeline override to stay on the plan stage they test.",
    approvedBy: APPROVED_BY,
  },
  {
    file: 'clients/vscode/src/contracts/sourcePackageReach.test.ts',
    blob: '532c9253b4a0c3aba8f50873dae273fcb20ec7fd',
    changed: "The scan needle adds `@seanhogg/builderforce-` beside `@builderforce/`; no assertion changes. Re-approved 2026-12-17: 'the webview project' case gets the same two families (reachOutside and scan take ['@builderforce/', '@seanhogg/builderforce-'] instead of '@builderforce/' alone), and its canary requires the @seanhogg/builderforce-local-inference site to be in pageEngineBridgeProtocol.ts itself (site.file === protocol). The 'reachOutside' fixture case is unchanged.",
    reason: "The local-inference package was renamed to `@seanhogg/builderforce-local-inference` for its npm publish (2026-11-28); the fixture's import moved with it, so the needle must match both prefixes. Approved by the user 2026-11-29. Re-approved 2026-12-17 (planning model, DEFER-G032): the rename left the webview case's needle at '@builderforce/', so scan's text pre-filter skipped pageEngineBridgeProtocol.ts (its only governed import is local-inference) and the canary passed only through hostLog's lazy import of diagnostics/errorReporter (-> bfApi/index -> bfApi/session -> gateway/gateway.ts, which holds both prefixes). G032 removed that edge, correctly. The case now reads the bridge protocol's own import with check-source-package-graph's GOVERNED families, guarding the gap it was written for (strengthened, not weakened).",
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
  // Knowledge-file worker jobs (2026-12-18): the WAL checkpoint shares the vacuum worker, so the message names its job.
  {
    file: 'clients/vscode/src/knowledge/vacuumWorker.test.ts',
    blob: '0785c4d7e0063c59cc075e5c7cecfeb935246e19',
    changed: "The local `fakeWorker` helper moves unchanged into `vacuumWorker.test-util.ts` (shared with `vacuumWorker.checkpoint.test.ts`) and is imported; the posted-message expectation gains `job: \"vacuum\"`. No other assertion changed.",
    reason: "The knowledge-file worker now runs two jobs (VACUUM and the off-thread WAL checkpoint that keeps the 264 ms auto-checkpoint out of the host's COMMIT), so every message names its job and an unknown job never runs VACUUM.",
    approvedBy: APPROVED_BY,
  },
  // Sub-agent dispatch lineage carries the owner (db38edb8b, 2026-12-17): oracle expectations strengthened, none weakened.
  {
    file: 'agent-runtime/src/run/onPremSubagents.openRun.test.ts',
    blob: '6f5a4a9c146f11cb35e32a6fdaa0ed739a90e6ec',
    changed: "The on-prem openRun dispatch expectation also pins `depth: 1` and `owner: \"the main agent\"`; `source` and `parentRunId` are unchanged.",
    reason: "A child's dispatch lineage now carries its depth and owner (`dispatchLineageOf`), so attribution survives on every host. The assertion is strictly stronger.",
    approvedBy: APPROVED_BY,
  },
  {
    file: 'packages/agent-run/test/subagents/spawnChild.test.ts',
    blob: 'dd29c996c3ba0001ba42994eae18e76a0ff96f9f',
    changed: "The openRun lineage expectation gains `owner: \"Ada\"`; the import adds `dispatchLineageOf`; one case is appended pinning that the dispatch lineage is exactly parentRunId, depth and owner.",
    reason: "A child's dispatch lineage now carries its owner (`dispatchLineageOf`). The changed assertion is strictly stronger and the appended case pins the new contract.",
    approvedBy: APPROVED_BY,
  },
  // Pipeline bench Phase 0 (f2b56c727, 2026-12-16): dead code deleted with the consolidation; the tests follow what remains.
  {
    file: 'agent-runtime/src/run/benchDriver.test.ts',
    blob: 'eebba790e12f33c53add4bc5e7ca70fa709975cb',
    changed: "Two call lines read `onPremBench.start(...)` instead of `onPremBenchDriver().start(...)`, with the import line; one case is appended to verifyOnlyShell (a refused command answers with the kit's ONE refusal, benchRefusal / isBlockedResult, at authorize and at run), with its import. Every existing assertion is unchanged.",
    reason: "The `onPremBenchDriver(options)` factory is deleted: its one option (`capabilities`) had no caller, and `onPremBench` was always `onPremBenchDriver()` with no options, so the same driver runs the same cases. The added case pins the kit's shared blocked rule (one refusal text on every surface).",
    approvedBy: APPROVED_BY,
  },
  {
    file: 'packages/agent-run/test/subagents/childModels.test.ts',
    blob: '164bd08b42775f4687bd650a35a3ca61ddbbc9aa',
    changed: "The `childModels()` cases are removed ('a seam gets each spawn's own index, in spawn order' and 'counts per owner'), with its import; the production-default case keeps its intent, asserted on `sameChildModel` for spawn indexes 0, 1 and 4 instead of through three `childModels()` calls.",
    reason: "`childModels` (an owner-side spawn counter) is deleted as dead code: no caller remained once each surface's OWNER keeps the one spawn counter and passes the index to the `ChildModelSeam` (on-prem `childRunner`, the VSIX host's `runSpawnIndexes`). The spawn-order numbering is pinned where it now lives (onPremSubagents.childTransport.test.ts, brainRunHost.spawnIndex.test.ts, hostEventSeam.test.ts).",
    approvedBy: APPROVED_BY,
    cases: 2,
  },
  // DEFER-G024 (2026-12-16): the yield is time-budgeted, so a 0 ms interval timer is not a reliable witness on a loaded runner.
  {
    file: 'packages/agent-tools/src/knowledge/index/seedCode.yield.test.ts',
    blob: '5619f56de1aa467cffb1ab6ef3b64e4fad9cc229',
    changed: "In 'equals the synchronous extract and yields between slices', the `setInterval` tick counter (`expect(ticks).toBeGreaterThan(0)`) becomes a counter on an injected pause passed as the new 5th argument of `extractFromSymbolsYielding` (`expect(pauses).toBeGreaterThan(0)`); the `toEqual(extractFromSymbols(...))` and `length 6000` assertions and the abort case are unchanged.",
    reason: "The test failed on CI (Release run 49778194913, `expected 0 to be greater than 0`) and passed on rerun: the shared yield is time-budgeted (40 ms), so 6,000 files extracted inside one budget never yield and the timer gets no turn. Counting the injected pause proves the yield is offered between slices without depending on runner speed; production still passes no pause and keeps the time-budgeted yield.",
    approvedBy: APPROVED_BY,
  },
  {
    file: 'packages/pipeline-bench/src/realModel.test.ts',
    blob: '9d1e5a027669b3ab927394fa170e8a01645356ae',
    changed: "The default-base case expects `baseUrl: `${EDITOR_GATEWAY_BASE}/llm`` instead of `EDITOR_GATEWAY_BASE`, and the BF_BASE_URL case expects 'http://localhost:8787/gateway/llm' instead of 'http://localhost:8787/gateway'; one regression case is appended (the default and a trailing-slash override 'https://api.example.test/' both resolve to their root's /llm). Every other case and assertion is unchanged.",
    reason: "baseUrl expectation encoded the 404 bug: the transport base is <gateway>/llm",
    approvedBy: APPROVED_BY,
  },
  // DEFER-G023 (2026-12-16): tests written for the stall fixes were pushed unrun (d5713795); Release run 49809390031 failed them on
  // test-side mistakes. The planning model approved fixing the TEST where the code is right.
  {
    file: 'packages/agent-tools/src/knowledge/index/cooperativeUpsert.test.ts',
    blob: '2a2e0b156fee82793950c3122c6a76314527fcf5',
    changed: "After the injected upsert failure, size() is expected to be 0 (the previous revision) instead of UPSERT_SLICE; the comment says why. 2026-12-31: one regression case added (commits share one time slice); nothing else changed.",
    reason: "MEM-09 acceptance: a failed incremental refresh leaves the last complete revision queryable, so the partial first slice is rolled back rather than left visible",
    approvedBy: APPROVED_BY,
  },
  {
    file: 'packages/agent-tools/src/knowledge/index/hostIndex.readGate.test.ts',
    blob: '02471aaaf8410de133ad6a16379caab6a023a82e',
    changed: "In 'a read suspended mid-search when the idle pass compacts ...', `readSettled` is set when the engine's search answers (a spy on the engine prototype's `search`, and `search` added to the local Engine type) instead of in the caller's `.then`; the assertions are unchanged.",
    reason: "The gate holds the compaction until the read's work settles, which it does; the caller's `.then` runs some microtasks after the drain wakes the write, so it was a racy witness (CI saw [false]).",
    approvedBy: APPROVED_BY,
  },
  {
    file: 'packages/agent-tools/src/knowledge/replicatedStore.seedYield.test.ts',
    blob: '781083c0adc9c13897db7bf35b5ab3bf1a6e1006',
    changed: "The `extracted(hash)` fixture gives each hash its own source (`srcRef(ROOT, `${hash}.md`)`) instead of one shared 'a.md'; every case and assertion is unchanged.",
    reason: "Forty bodies of ONE source supersede each other, and memory's store evicts a body that is neither current nor previous for any source, so `getExtracted('h0')` was rightly undefined; the seed's yield behaviour is what the file tests.",
    approvedBy: APPROVED_BY,
  },
  {
    file: 'packages/agent-tools/src/node-knowledge/factRows.statementCache.test.ts',
    blob: '9d3751c18ba3481e2e54daf4d4990484af744c21',
    changed: "In 'the candidate rows compile their put, delete and load once ...', `expect(prepares).toHaveLength(3)` counts only the fact_candidate texts; the no-recompile assertion and the rest are unchanged.",
    reason: "The fourth compile is `writeOwn`'s `format` meta upsert (sqliteRows.ts), the store's own statement, compiled once; the candidate rows have exactly three.",
    approvedBy: APPROVED_BY,
  },
  {
    file: 'packages/agent-tools/src/node-text-search.gitStartGate.test.ts',
    blob: '7c4951e4df98530e852ab37d32e1c0eb9998790e',
    changed: "The gate mock targets the new `./node-git-start-gate.js` module and its factory returns `{ gitStartTurn }` directly instead of spreading the original node-git-history module; every case is unchanged.",
    reason: 'The git start gate moved out of node-git-history into its own module/subpath (node-git-start-gate) so tests that mock node-git-history no longer strip the gate from the modules that start git (outcomeGit.args.test.ts failed on it).',
    approvedBy: APPROVED_BY,
  },
  {
    file: 'packages/pipeline-bench/src/cliGuards.test.ts',
    blob: 'bc11d8b86fb35a2f45aff39b2f3a57c44d87197b',
    changed: "User-approved D2 migration (2026-12-21). Workforce may no longer replace the shared recording. Check refusal, no suite execution and no staging. In 'a selection covering only some surfaces of a vocabulary is refused…', the refusal-line regex expects `read-only (canonical vocabulary): recorded from the reference surface vscode alone; deselect cloud, which replays it` instead of `selected cloud, not vscode, on-prem`; the exit code, nothing-staged and no-suite-run assertions are unchanged.",
    reason: 'Reference-surface recording (pipeline-bench §4): canonical cassettes are recorded from vscode alone, so a canonical selection with other surfaces is refused by design.',
    approvedBy: APPROVED_BY,
  },
  {
    file: 'packages/pipeline-bench/src/cli.test.ts',
    blob: '8f955df395cbc12a0ee208044fa12fa7eca44b93',
    changed: "In 'record mode needs a pinned model and records into a staging root…', the record run selects `--surface vscode` instead of `vscode,cloud,on-prem`; every assertion (one staging root, every suite on it, nothing promoted, discarded) is unchanged. Re-approved 2026-12-17: The --update-baseline case expects `start` -> 16 (was 2) under the stage minimum slack; no other assertion changes. Re-approved 2026-12-17 (median gate): the --update-baseline case expects the stage budget key renamed `p95Ms` -> `p50Ms` (`{ p50Ms: 16 }`, same value); no other change.",
    reason: 'Reference-surface recording (pipeline-bench §4): canonical cassettes are recorded from vscode alone, so a canonical selection with other surfaces is refused by design. Re-approved 2026-12-17: Replay stage times are a few ms, so p95 x 1.25 alone gave 0-5 ms budgets that CI jitter breaches on the push-triggered replay gate; stage budgets now get at least +15 ms (MIN_STAGE_SLACK_MS, 2026-12-17, Phase 0 baseline). Re-approved 2026-12-17 (median gate): Replay ms budgets gate on the stage median: with 5 repeats p95 is the max, so one GC/PGlite spike or a cold first repeat breached by 2-6x (run 50084042037); the budget key is renamed to say what it holds.',
    approvedBy: APPROVED_BY,
  },
  {
    file: 'frontend/src/components/UserDetailDrawer.test.tsx',
    blob: 'f4ff29a377ae6f021c739b1ccccb91aa0f449b12',
    changed: "The `tenants` fixture and the `tenants={tenants}` prop are removed; beforeEach spies `adminApi.userWorkspaces` to resolve one workspace (tenantId 7). 'loads permissions for the first workspace when the tab opens' is retitled 'loads permissions for the user's first workspace when the tab opens'; its `toHaveBeenCalledWith('user-1', 7)` and every other assertion are unchanged.",
    reason: "Admin user drawer reads the user's own workspaces (DEFER-G029): the tenants prop is gone and the first workspace is the user's, not the platform's.",
    approvedBy: APPROVED_BY,
  },
  {
    file: 'packages/pipeline-bench/src/baseline.test.ts',
    blob: 'a41a9e28d7a467b35dec428694d8ca203b3f280a',
    changed: "The p95-plus-headroom case expects the stage minimum slack: route 8 ms -> 23 (was 10), kernel:model_request 40 ms/turn -> 55 (was 50); no other assertion changes. Re-approved 2026-12-17 (median gate): the budget key is renamed `p95Ms` -> `p50Ms` in the fixture (line 11) and the expectations at lines 52-53 and 70-71 (same values); the breach labels expected at line 26 read `route p50 ms` / `kernel:model_request p50 ms/turn` (were p95); the per-turn regression case (lines 35-40) is retitled to the p50, its comment explains it, and it asserts the per-turn median of the runs' own ratios, 10 (the p50(ms)/p50(turns) shortcut would give 100), instead of the p95, 100. Same fixture; no other change.",
    reason: 'Replay stage times are a few ms, so p95 x 1.25 alone gave 0-5 ms budgets that CI jitter breaches on the push-triggered replay gate; stage budgets now get at least +15 ms (MIN_STAGE_SLACK_MS, 2026-12-17, Phase 0 baseline). Re-approved 2026-12-17 (median gate): Replay ms budgets gate on the stage median: with 5 repeats p95 is the max, so one GC/PGlite spike or a cold first repeat breached by 2-6x (run 50084042037); the budget key is renamed to say what it holds.',
    approvedBy: APPROVED_BY,
  },
  {
    file: 'packages/pipeline-bench/src/cassetteStore.test.ts',
    blob: '4f90672564d376342b504715591e51ecb2052511',
    changed: "User-approved D2 migration (2026-12-21). Validate canonical recorded names against the core registry even with zero renames. 'the committed read-only cassette' case asserts the live recording's shape (contiguous turns, one pinned model, final answer, canonical tool names, call ids) instead of equality with the hand-written seed script.",
    reason: 'Phase 0 (2026-12-17) replaced the seed cassette with a live VSIX recording on the pinned model (ddabccbbf); the seed equality no longer holds by design.',
    approvedBy: APPROVED_BY,
  },
  {
    file: 'packages/pipeline-bench/src/driverKit.regressions.test.ts',
    blob: 'ca4a68b968ee2c9dcac62a11f8031028898918fb',
    changed: "In 'prepare is handed the prompt and the fixture copy…', the runBenchDriver call names its prepared type explicitly (`runBenchDriver<string>(…)`; type-only: P otherwise defaulted to undefined and the hook's \"seeded\" return did not typecheck). The hook still returns \"seeded\", which the open callback asserts; no assertion changes.",
    reason: '`tsc --noEmit` in packages/pipeline-bench failed on the hook\'s return type (found 2026-12-17 in the median-gate pass).',
    approvedBy: APPROVED_BY,
  },
  {
    file: 'packages/pipeline-bench/src/analyze.test.ts',
    blob: '42f9773245e6ab4150146ac4eb23b70b0c8c8a37',
    changed: 'Re-approved 2026-12-17 (median gate): fixture budget key renamed p95Ms → p50Ms; no assertion changes',
    reason: 'Replay ms budgets gate on the stage median: with 5 repeats p95 is the max, so one GC/PGlite spike or a cold first repeat breached by 2-6x (run 50084042037); the budget key is renamed to say what it holds.',
    approvedBy: APPROVED_BY,
  },
  {
    file: 'packages/pipeline-bench/src/baseline.slack.test.ts',
    blob: 'e6f3d00cab8d048e4d5980bab9c69d42d0464ea4',
    changed: 'The three rewritten-budget expectations (lines 18, 22, 26) rename the stage budget key `p95Ms` -> `p50Ms`; the values (15, 19, 250) and every other line are unchanged.',
    reason: 'Replay ms budgets gate on the stage median: with 5 repeats p95 is the max, so one GC/PGlite spike or a cold first repeat breached by 2-6x (run 50084042037); the budget key is renamed to say what it holds.',
    approvedBy: APPROVED_BY,
  },
  // THE BOARD OPENS IN THE WORLD'S OBJECT PANEL (user, 2026-12-16/17: the web Canvas is ONLY the World; every object opens in 3D
  // and/or the ONE left slide-out ObjectPanel). `graph` is no longer a flat editor that replaces the World: it reads in the World
  // (canvasWorldReading → room) and the stage's ONE kept-mounted React Flow tree is laid over the panel's page frame
  // (BoardPanelFrame + useFollowSlot). A canvas that lands on the board therefore draws the World with the Board panel open, and
  // the board's Add / Fit ride that panel's bar, drawn once the lazy World loads. Tests that pressed the flat board's toolbar
  // synchronously now find it (findBy*) in that bar, in an async case; tests that asserted the flat row assert the panel instead.
  // RE-BOUND 2026-12-18 (World landing, user: "the Canvas is the World; an object's panel opens only when the person clicks it"):
  // a canvas with no deep link now lands on the World with NO object open (CANVAS_LANDING_SURFACE = 'room'), so the suites below,
  // which exercise the Board, open it the way a person's link does: `initialSurface="graph"` on every CreationCanvas render (the
  // `?surface=graph` deep link). That reproduces exactly the state they were written against; no assertion changes unless noted.
  ...[
    ['frontend/src/lib/canvasWorldReading.test.ts', '5c949a203d1becb4f555013425956b46ef2a168d', "Re-bound 2026-12-31 (the World is the only workspace): The cases naming the deleted `graph` surface use `ideas` as the origin, the loop over every board surface is kept, and the old `graph` id is covered by the sanitize cases in `canvasSurfaces.test.tsx`. Before: The first case no longer skips graph (the Board reads in the World too); 'the flat board is drawn on its own…' becomes 'the Board opens in the World's object panel…': graph → room (null and room origins), site from graph → room; page with no origin stays null."],
    ['frontend/src/components/creation-canvas/stage/CanvasSurfaceStage.worldPanel.test.tsx', '9c1c573170083b6919ceec371bb6c7ca3d35f744', "Re-bound 2026-12-31 (the World is the only workspace): The half about the Board's page frame is removed with the board; an object opened from another surface is still asserted to open in the World's one object panel with a body. Before: 'the flat board, and an object opened from it, are drawn on their own (no World)' becomes 'the Board, and an object opened from it, open in the World's object panel': graph reads in the room with a bodySlot page frame and no body; site opened from graph reads in the room as its panel, titled by the object (cleanup between the two renders). Re-bound 2026-12-18 (CI type-check fix): between the two renders every spy record is cleared with the beforeEach loop instead of a literal `delete probe.seen.world`, which narrowed probe.seen.world to undefined (TS2339 on .reading); the assertions are unchanged."],
  ].map(([file, blob, changed]) => ({
    file,
    blob,
    changed,
    reason: "Board in the World panel (user, 2026-12-16/17): the Board opens in the World's ONE object panel over the still-visible World, its one kept-mounted board laid over the panel's page frame, so tests follow the board's tools into that panel's bar.",
    approvedBy: APPROVED_BY,
  })),
  {
    file: 'api/src/presentation/routes/tenantApiKeyRoutes.test.ts',
    blob: 'fc9e5af00daff37812ec0fef8be46ee58cb1ba3c',
    changed: "'admin: mints a full-tenant key…' expects `adminIssued: true` in the mint call; the service mock also exports ADMIN_ISSUED_KEY_DEFAULT_NAME and TENANT_API_KEY_MINTED_EVENT, and `./adminRouteAudit` is mocked; two cases added: 'regression: only the admin scope records the admin-console origin; an owner-minted key never carries it' and 'regression: an admin-console mint writes a TENANT_API_KEY_MINTED audit row; an owner mint writes none'. Every other assertion is unchanged.",
    reason: 'Security review MED-1 + SEC-G022 (2026-12-18): the platform admin route records issuance origin (`tenant_api_keys.admin_issued`, migration 1415) so the gateway vouches for a non-member creator only on an admin-console key, and every admin-console mint is audited.',
    approvedBy: APPROVED_BY,
  },
  {
    file: 'api/src/infrastructure/auth/keyResolutionCache.bfk.test.ts',
    blob: '7a3633edc2768c30c58af9a2909cc56c8220bee7',
    changed: "The three expected bfk cache keys read `auth:bfk:v4:` instead of `auth:bfk:v3:`; one case added: 'regression: does not serve a v3 bfk entry (the one without adminIssued, migration 1415)'.",
    reason: 'Security review MED-1 (2026-12-18): the bfk payload gained `adminIssued`, so KEY_CACHE_SCHEMA.bfk is bumped to 4 — a v3 entry would read as not admin-issued and kill every working admin-console key for a year.',
    approvedBy: APPROVED_BY,
  },
  {
    file: 'api/src/application/shared/siblingCascade.project.test.ts',
    blob: '5dcccb775017114c4b2578f0fea737a65e577d37',
    changed: 'Both cascadeProjectDelete calls pass the env (`undefined`), the tenant id (`3`) and the hosts read before the delete (`[]`) as the new second, third and fifth arguments; the asserted statements are unchanged.',
    reason: "Security review LOW-3 + SEC-G022 (2026-12-18): the cascade is the one place a deleted project's published verdict and its site's host caches are dropped; that needs the project's tenant, the Worker env passed explicitly, and the hosts read before the core delete (on an unsplit database the FK takes the site rows first).",
    approvedBy: APPROVED_BY,
  },
  {
    file: 'api/src/presentation/routes/previewResourceRoutes.test.ts',
    blob: 'b51aa32f957c51019400518e7bcf308e007ab76b',
    changed: 'The PGlite `users` fixture table gains the `is_suspended boolean` column; every request and assertion is unchanged.',
    reason: 'SEC-G022 (2026-12-18): the live membership read (`resolveTenantMembership`) now selects `users.is_suspended` so a suspended user has no membership; the fixture table must carry the real column the read touches.',
    approvedBy: APPROVED_BY,
  },
  { file: 'api/src/application/backend/serverConversion/classify.test.ts', blob: '0a4c5bcc301583cf7acc473c896150b3c7868c2a', changed: 'Expect classifier 5 on static handlers.', reason: 'HOST-G015 renews approval after route trust rules changed.', approvedBy: APPROVED_BY },
  ...[
    ['api/src/application/ide/siteHosting.liveHost.test.ts', '38cf2d9035384bbe6a435f57c1f494acadc27935', 'Import liveCustomDomain and liveSiteHost from siteAddress. All assertions preserved.'],
    ['frontend/src/lib/embeddedApps.test.ts', 'a3ecbeda3b95ed0942e1ca493884d57d0345d523', "The overview fixture drops `domain: null`. 'issues the four reads concurrently…' becomes 'issues the three reads concurrently…' without the domain read and its `result.domain` assertion; 'shows a custom domain only once it is genuinely reachable' is replaced by 'regression: states the one platform address and no custom-domain address' (appAddresses returns { primary } only). New case: 'regression: no longer reads a custom-domain state…' (siteDomainApi.get is not called, no `domain` on the overview). Every other case is unchanged."],
    ['api/src/application/replay/replaySites.test.ts', '0e49275521afd5b2fca8263b60e4ba53e353ad1a', "The hosted-site fixture gains `customDomainStatus: 'active'` (address builders now honour only an active custom domain via `liveCustomDomain`). New case: 'regression: refuses a custom domain that was claimed but never went active (HOST-G016)'. Every other case and assertion is unchanged."],
    ['api/src/application/ide/siteTicketBridge.test.ts', '9dbb67ad1ab9caa5534d7b869b646af5884012dd', "The custom-domain site fixture gains `customDomainStatus: 'active'` (the bridge now names the host via `liveSiteHost`, which honours only an active custom domain). New case: 'regression: names the platform address, not a custom domain that never went active (HOST-G016)'. Every other case and assertion is unchanged."],
    ['frontend/src/components/apps/ProjectAppPanel.test.tsx', '33646743be3a2e98b8cfe32f27b51d5eabed4a77', "The overview fixture drops `domain: null`. 'shows a custom domain only once it is genuinely reachable' becomes 'regression: states no custom-domain address' (no addressAlsoCustom detail, no custom hostname). Every other case is unchanged."],
  ].map(([file, blob, changed]) => ({ file, blob, changed,
    reason: 'HOST-G016 (user decision 2026-12-18): no Cloudflare for SaaS; platform-hosted custom domains retired',
    approvedBy: APPROVED_BY,
  })),
  { file: 'api/src/application/backend/serverConversion/conversionRunLock.test.ts', blob: '74dcce5536f842a1656f1fa6abf3da4619cd1b05', changed: 'Move live and recent ticket filtering into the query mock and honor LIMIT. Preserve assertions.', reason: 'HOST-G015 checks live executions in one query across the project.', approvedBy: APPROVED_BY },
  {
    file: 'api/src/application/memory/recallArms.test.ts',
    blob: '7d5b3202d85a0831154768a2cb744c6a4c7fead1',
    changed: "The injected-source recall test queries 'text' instead of 'anything' (and expects query 'text'). Every assertion is unchanged.",
    reason: "MEM-G001: recall now drops candidates that share no content term with the query; 'anything' matched none of the fixture rows ('high text', 'low text'), so the test relied on irrelevant rows coming back",
    approvedBy: APPROVED_BY,
  },
  {
    file: 'api/src/application/llm/projectFacts.memory.test.ts',
    blob: '543c4aa94c1a5b1f64eea704804d31c6f91273e9',
    changed: "Two fixture rows gain a word their query asks for: 'about other' -> 'about other loop code', 'keyword hit' -> 'auth keyword hit'. Assertions unchanged.",
    reason: "MEM-G001: project-fact recall applies the relevance floor; the fixtures relied on rows sharing no term with the query being returned",
    approvedBy: APPROVED_BY,
  },
  {
    file: 'api/src/application/eval/semanticEval.test.ts',
    blob: 'fee71c79c995a2b49a613cba0cc593802f4bb092',
    changed: "The imported helper is renamed contentTokens -> contentTermSet (import and one call). Same input, same assertions.",
    reason: "MEM-G001: semanticEval now tokenizes through the memory package's shared contentTokens, so the local set helper was renamed to avoid shadowing it",
    approvedBy: APPROVED_BY,
  },
  {
    file: 'packages/agent-tools/src/knowledge/index/hostIndex.refreshIsolation.test.ts',
    blob: '02ed4a64552f2fcc19bc6d161abcf7f1c4e145aa',
    changed: "Two assertions about the renamed export now check the exact tier: the 'old name is gone' check filters hits to tier 'exact' before expecting none, and the 'new name resolves' check expects the top hit to be the file with tier 'exact'.",
    reason: "MEM-09: the index returns lexical-tier hits for the renamed export's tokens (alpha/fn) from every file in the area; the isolation claim is about exact keys, so the unfiltered empty-result assertion was testing the wrong tier",
    approvedBy: APPROVED_BY,
  },
  {
    file: 'packages/agent-tools/src/knowledge/index/hostIndex.commit.test.ts',
    blob: 'ccfa3db001af9ca6aead8fae4dbad58eed747a87',
    changed: "Use the shared simulated write/restore failure and exercise an edge-only commit through host recall.",
    reason: "Pin recovery and graph edge behavior at the public host boundary.",
    approvedBy: APPROVED_BY,
  },
  {
    file: 'packages/agent-tools/src/knowledge/index/hostIndexCommit.test.ts',
    blob: '1bfafee8288a1c6ed72f29fbae2e343c98a24d75',
    changed: "Type the discard spy to its port, cover an edge-only commit, and preserve empty-batch journal and engine checks. 2026-12-31: one regression case added (signing counts against the slice); nothing else changed.",
    reason: "Check the records update independently of engine writes and retain rollback coverage.",
    approvedBy: APPROVED_BY,
  },
  {
    file: 'packages/agent-tools/src/knowledge/index/hostIndex.test.ts',
    blob: '445078ba0886fdc72a16c6ae2248d0509764c8b7',
    changed: "Replace the invalid session-only ids fallback mock with a required ids() spy and assert retired files are listed and siblings survive. The file-name case passes the embedding revisions that indexFileName now requires; its assertion is unchanged.",
    reason: "The shipped engine requires ids() and the fallback no longer exists. An index file now belongs to the embedding revisions its vectors were made with, so the name cannot be built without them.",
    approvedBy: APPROVED_BY,
  },
  {
    file: 'api/src/application/runtime/cloudSideTree.test.ts',
    blob: 'dc5c2ee470cbbc062b7147dba37e6ddcd6d5e387',
    changed: "Prefixes the companion fixture test with regression:, adds a negative control without the prefix, and warms the WASM parser once in suite setup.",
    reason: "Preserves the duplicate-policy assertion, verifies that missing regression coverage independently triggers a fix, and excludes one-time WASM compilation from per-test timeouts.",
    approvedBy: APPROVED_BY,
  },
  // The chat agent stays in the Canvas World once its run settles (user report 2026-12-23: agents "disappear and reappear").
  ...[
    ['frontend/src/lib/brain/useWorldRun.test.tsx', 'c3274dabb34c858f67b2452820684e77ffbbfe31', 'After the run settles the agent is still listed, idle, instead of the world holding no agents.'],
    ['frontend/src/lib/brain/useWorldRun.children.test.tsx', '696565d089938045e3e574bf64a0f3d535fb97d9', 'After the owner run settles the owner stays and only its children have left, instead of the world holding no agents.'],
  ].map(([file, blob, changed]) => ({
    file, blob, changed, approvedBy: APPROVED_BY,
    reason: 'A settled chat agent leaving the World made its figure vanish at every run end and pop up at its next place; it now stays idle where it last worked.',
  })),
  // Product rename (2026-12-29): the desktop app is BuilderForce Desktop, so the expected copy follows the shipped string.
  {
    file: 'clients/vscode/src/experience/skillRunner.test.ts',
    blob: 'c7217ce33994ab01f825b2637973e87bc7a70fb6',
    changed: "The orphaned-run message fixture and its two finishRun assertions read 'BuilderForce Desktop closed during the run' instead of 'Synapse closed during the run'. No case or matcher changes.",
    reason: 'The product rename changed the shipped message (registerExperience.ts and every l10n bundle); the behaviour asserted is the same.',
    approvedBy: APPROVED_BY,
  },
  // Re-bound 2027-01-01. The owner asked Claude to review each against its approved version and record it; `before` is the earlier approval.
  ...[
    ["api/src/presentation/routes/llmRoutes.test.ts", "b73d2acacfc859f088322634f3a6702663d37d7f", "Cases added only: free escalation never resolves a workspace's own keys, confirms its funding, and rejects conflicting selectors before dispatch.", "'keeps the developer floor when the creator is no longer an active member (no membership row)' becomes 'regression: refuses a key whose creator is no longer an active member ...': it now expects requireTenantAccess to reject (/no longer an active member/) instead of resolving userId null / role developer. One `regression:` case is added (an active creator with an unparseable role runs as viewer). Re-bound 2026-12-18 (security review H1): 'resolves a valid bfk_* key to the tenant + effective plan, as an anonymous developer when it has no creator' becomes 'regression: ... as a read-only viewer when it has no creator': it expects role 'viewer' (was 'developer') and adds `expect(access.isSuperadmin).toBe(false)`. Re-bound 2026-12-25: the 'PUT /provider-keys/<local runtime>' fixture gives its key a creator who is a manager ('user-mgr'), so the three storing cases expect that id as the author (was null); the 'POST /provider-keys/:provider/test' fixture gives its key a creator who is a developer, and its already-connected-runtime case a host registered by a manager, answered through `selectDistinctOn` in mockDb (the host lookup's query now); no assertion changed. Every other case is unchanged."],
    ["frontend/src/components/TopBar.test.tsx", "d71f02c4ecc4ba1662d721ef3730ff827af2d95a", "The bar draws the project and the place instead of the arc, and the brand shows the whole World on every width instead of opening the drawer on a phone. Cases added for the bar beside the World's header, over the whole World and for a guest.", "The expected canvas link is the canvas route constant. Re-bound 2026-12-19 (board header slot): one case added (workspace controls move into the mounted board toolbar slot and come back when it closes); no existing assertion changed."],
    ["frontend/src/components/creation-canvas/CanvasKnowledgeSurface.test.tsx", "90b18aaaa6b5a96a5427528db8aa9c3d4d86cb89", "The World's search is opened from its menu before it is used, and the team roster is mocked empty. No assertion changed.", "Supplies Next.js search parameters from browser history and preserves all existing assertions, including the empty-project action and Escape handling. Re-approved 2026-12-25: the no-project case sets the World's own no-WebGL notice aside and requires the explanation to be announced exactly once."],
    ["frontend/src/components/creation-canvas/CanvasWorldSurface.header.test.tsx", "0763d8203bb51e87fdc96d31153e8b5a05a4915c", "The canvas mock adds an empty team roster, which the header now reads. No assertion or input changed.", "Assert that opening a host object supplies its model without forcing the menu open or setting its width."],
    ["frontend/src/components/creation-canvas/CanvasWorldSurface.test.tsx", "9b5ae6cbec0f84cea8b6e5c1ec177fe0dcb2a49b", "The canvas mock adds an empty team roster, which the header now reads. No assertion or input changed.", "Changes the Knowledge link on the mounted World, checks the updated chat and replay, and verifies that returning to Room restores live mode."],
    ["frontend/src/components/creation-canvas/CreationCanvas.build.test.tsx", "711dbf3ec94805533124f28f37d9e7e359d21d93", "The canvas mock adds an empty team roster, which the header now reads. No assertion or input changed.", "Re-bound 2026-12-31 (the World is the only workspace): The React Flow mock is replaced by the real World surface with its cards drawn beside it (jsdom has no 3D); all four Builder cases keep their assertions, and the connection check is as strict as before. Before: Re-bound 2026-12-18 (World landing): every CreationCanvas render opens the Board with initialSurface=\"graph\". addBuilder is async and finds 'Add to the board' with findByRole; its three callers are async and await it, and the website case finds the button the same way. No assertion changes."],
    ["frontend/src/components/creation-canvas/CreationCanvas.realFlow.test.tsx", "84fa32c6e3c40763aaf2303ddf0917342ecb30df", "The canvas mock adds an empty team roster, which the header now reads. No assertion or input changed.", "Re-bound 2026-12-31 (the World is the only workspace): The DOM-identity check that a card survives a board update now runs on the card open in the World's panel, after another object is added and after an edit to the card itself. Before: 'keeps every card mounted across a board update' renders with initialSurface=\"graph\" (the Board's deep link). The hydration case is unchanged. No assertion changes."],
    ["frontend/src/components/creation-canvas/canvasBarGroup.test.tsx", "f5517c8e86ef6f881f668654b4bde72126049d92", "The command bar belongs to a surface drawn on its own, so those cases mount OwnSurfaceCanvas; over the World they check the one header, its people and the World's Tools.", "Re-bound 2027-01-01 (the canvas is called a session everywhere): only the expected words change from board to session; no case, matcher or assertion is removed. Before: Re-bound 2026-12-31 (the World is the only workspace): The add door is asserted on the bar over the World's ground (`world-object-bar`) instead of the Board panel's bar, and still asserted absent from the command bar. Before: Re-bound 2026-12-18 (World landing): every CreationCanvas render opens the Board with initialSurface=\"graph\". The palette-door case is async and finds canvas-quick-add inside the Board panel's bar (agent-world-object-bar) instead of the stage-toolbar; the not-on-the-command-bar assertion is unchanged."],
    ["frontend/src/components/creation-canvas/canvasChrome.test.tsx", "daa04a9613cbe4030b3801d3a084a130575db1f7", "The command bar belongs to a surface drawn on its own, so those cases mount OwnSurfaceCanvas; over the World they check the one header, its people and the World's Tools.", "Re-bound 2026-12-31 (the World is the only workspace): Only the mounted surface changes: Ideas supplies the open panel whose X is the way back, and the other cases land on the World; every assertion is unchanged. Before: Re-bound 2026-12-18 (World landing): every CreationCanvas render opens the Board with initialSurface=\"graph\". The collapsed-bar case is async and asserts the Board panel's X (agent-world-object-close, found once the World loads) as the way back to the World, expanded and collapsed, instead of the flat board's 'Back to the world' button."],
    ["frontend/src/components/creation-canvas/canvasCommandBar.test.tsx", "de1a4404795079607765da447471d165fe8ba81c", "The command bar belongs to a surface drawn on its own, so those cases mount OwnSurfaceCanvas; over the World they check the one header, its people and the World's Tools. Re-bound 2027-01-02 by the planning model: as in the design mockup the picker opens on Popular, so the case asserts that first and then chooses Everything, whose old assertion stays.", "Re-bound 2026-12-31 (the World is the only workspace): The canvas mounts on the World, and the picker's effect is still counted before and after, now as places the World lists instead of board DOM nodes. Before: Re-bound 2026-12-18 (World landing): a canvas with no deep link lands on the World with no object open (CANVAS_LANDING_SURFACE), so every CreationCanvas render opens the Board with initialSurface=\"graph\" (its ?surface=graph deep link), the state these cases were written against; no assertion changes. Re-bound 2026-12-17 (Board in the World panel): the two quick-add cases are async and find canvas-quick-add with findByTestId (it rides the Board's World object panel bar, drawn once the lazy World loads); no assertion changes. One expected href is the canvas route. Re-bound 2026-12-16 (Only the World): the switcher assertions go with the switcher (no Board tab, no 'Canvas view' group) and 'takes its add-object button away on a surface with no board' is deleted; see the APPROVED_THIS_PUSH entry."],
    ["frontend/src/components/creation-canvas/canvasLanding.regression.test.tsx", "c257e3bc0280e5a4e1a725c4f0745cc1202b1e2e", "The canvas mock adds an empty team roster, which the header now reads. No assertion or input changed. Re-bound 2027-01-02 by the planning model: only one tour stands on the page at a time, so the case first declines the walk round the demo board and then starts the same tour; its assertions are unchanged.", "Re-bound 2026-12-31 (the World is the only workspace): Landing on the World with no panel is asserted for a fresh canvas and for stored `graph` and `ideas`; opening a place keeps the same World mounted, and the tour's palette step is asserted to step out of an open panel to the ground's bar and picker. Before: Expand compact Search before entering the place name. The Board is opened through the World's header search instead of the Places tab list; every assertion is unchanged."],
    ["frontend/src/components/creation-canvas/canvasNodeDelete.test.tsx", "a931ff6ae2a5b7a5ca36e2ac6f37d66d574d206e", "The canvas mock adds an empty team roster, which the header now reads. No assertion or input changed.", "Re-bound 2027-01-01 (the canvas is called a session everywhere): only the expected words change from board to session; no case, matcher or assertion is removed. Before: Re-bound 2026-12-31 (the World is the only workspace): The card's trash is exercised in the World panel and the object is also asserted gone from the World; the lock is seeded because jsdom draws no 3D bar (lock, hide and delete are covered in `useWorldEditing`, `objectBar` and `CanvasOutlineActions` tests), and the toolbar is asserted for several selected objects only, as designed. Before: Re-bound 2026-12-18 (World landing): every CreationCanvas render opens the Board with initialSurface=\"graph\". addObject is async and finds canvas-quick-add with findByTestId; its three cases are async and await it. No assertion changes."],
    ["frontend/src/components/creation-canvas/canvasNodeDensity.test.tsx", "b1ff1485af23f178fdf1bd4ed92954d410f26e4c", "The canvas mock adds an empty team roster, which the header now reads. No assertion or input changed.", "Re-bound 2026-12-31 (the World is the only workspace): The card is added and opened through the World; the density, toggle and label assertions are unchanged. Before: Re-bound 2026-12-18 (World landing): its CreationCanvas render opens the Board with initialSurface=\"graph\". 'draws a card down to an orb and back' is async and finds canvas-quick-add with findByTestId. No assertion changes."],
    ["frontend/src/components/creation-canvas/canvasSessionActions.test.tsx", "80a3f23c343506cb94194d5ec173534b5f7a3159", "The command bar belongs to a surface drawn on its own, so those cases mount OwnSurfaceCanvas; over the World they check the one header, its people and the World's Tools. A case is added for the call on that command bar.", "Re-bound 2027-01-01 (the canvas is called a session everywhere): only the expected words change from board to session; no case, matcher or assertion is removed. Before: Re-bound 2026-12-31 (the World is the only workspace): Actions that need objects follow `worldReading` instead of `showsObjects`; outcomes, run, prove, walkthrough and draw are now required on both World readings because the objects stand there (spec §5), and the `board` need no longer exists in the type. Before: Re-bound 2026-12-22 (one diagnostics, user request): the session bar's separate 'Canvas diagnostics' action was removed because the Brain chat ⋯ menu copies the ONE report on every surface, so the every-surface guard is inverted to assert no surface carries a 'diagnostics' bar action. No case is lost. Earlier re-bind 2026-12-18 (World landing): every CreationCanvas render opens the Board with initialSurface=\"graph\". Two cases are async: the actions-sheet case finds 'Add to the board' with findByRole; the board-rail case finds the ONE add button with findAllByRole and asserts it sits in agent-world-object-bar instead of stage-toolbar. Every other assertion is unchanged."],
    ["frontend/src/components/creation-canvas/canvasSurfaces.test.tsx", "e04de83df7b5452796b341cd90737aae5441f398", "The canvas mock adds an empty team roster, which the header now reads. No assertion or input changed.", "Re-bound 2026-12-31 (the World is the only workspace): The registry is asserted through `worldReading` with `graph` gone, and an old or stored `graph` is asserted to open the World; the calendar's card checks moved to their own case and every surface-opening check is kept. Before: Re-bound 2026-12-18 (World landing): the four CreationCanvas renders open the Board with initialSurface=\"graph\"; useCanvasSurfaceState with no initial surface starts on 'room' (CANVAS_LANDING_SURFACE) instead of 'graph'; 'remembers a surface the visitor chose…' remembers 'knowledge' (a World reading) instead of 'chat' (a panel surface, never restored now) and a stored 'room' reads back as CANVAS_LANDING_SURFACE instead of DEFAULT_CANVAS_SURFACE; a regression case is added (a remembered panel surface, the Board included, lands on the World). The four open-from-details cases are async and find 'Add to the board' with findByRole. No assertion changes (the opened surfaces and 'Back to the board' are the same; they now draw in the World's panel)."],
    ["frontend/src/components/creation-canvas/hooks/useCounterBrainDockSide.test.ts", "356e230edc60809ba87876aca54cc09cac713076", "The default dock is the right edge, so the opposite side is the left; the cases are mirrored.", "A /studio pathname case is dropped: that route no longer renders (it redirects to the canvas, which is still covered)."],
    ["frontend/src/components/creation-canvas/room-stations/agentStation.test.tsx", "4ae01b7c193a297a61d743d4b7fa6f68e2ff40ac", "Types the helper's callback as OpenWorldAgent. No assertion or input changed.", "Adds a regression for the focused HQ agent opening the shared World. Re-bound 2027-01-01: the board fixture states that the session is settled, a field the board now publishes; no assertion changed."],
    ["frontend/src/components/navigation/RailTop.test.tsx", "e429c7af0af1066a7433ae8a82744dff6ee412de", "The World row moved below to its towns, so the cluster is asserted to be New and Search only, and choosing Search still closes the open menu. Re-bound 2027-01-02 by the planning model: one regression case is added for the search of a visitor without a workspace, with the router mock it needs; the last case is renamed to what it checks.", "The rail entry expected is the canvas route."],
    ["frontend/src/components/navigation/useLeaveBoardGuard.test.tsx", "934b5850f67f74d36ddaf5f4a99cb6f0b8fb0be7", "The hook now only asks: navigation belongs to its callers. Asked nothing when nothing stops, the exact words when work stops, and the person's answer are still asserted; four cases became two.", "Board paths read /create instead of /studio."],
    ["packages/knowledge-graph-view/src/stage/world/worldLayers.test.ts", "8eb6f1745f99f1d906fe99e0811b198003fc5573", "The layer order names the new terrain, towns and session-areas layers. Re-bound 2027-01-02 by the planning model: the order also names the new build layer.", "'the HQ, board, kiosks and lots replace the old workspace-site layer…' asserts the four per-place layers (hq-room, board, kiosks, website-lots: each registered once, world-only, its own component, drawn first in that order) and that no 'hq-and-lots' layer remains, instead of the one 'hq-and-lots' entry; 'the workspace landmarks stay world-only…' expects those four ids in place of 'hq-and-lots' at the world level. Re-approved 2026-12-22 (World mockup consolidation): that world-level list also gains the world-only 'blueprint' layer after 'construction' (diagrams drawn as blueprints on a district's ground, mockup M:Diagrams). Every other assertion is unchanged."],
    ["packages/knowledge-graph-view/src/viewSpec/AgentWorldSurface.test.tsx", "13593c156efebde214eaf3fdf16105e4aef00cee", "What needs you stands in the header with its count and label, search is opened from More, and the methodology stages are asserted absent from the header because the menu's towns show them.", "Re-bound 2026-12-31 (the World's controls are drawn by `IconBar`): the stage is read from its button, not the label inside it, and `aria-current` is still asserted to be `step`; Flat / 3D is an action that names the view it goes to, so after the click the same button is asserted to be named 3D, with no Flat button left, in place of `aria-pressed`. Before: World navigation opens this place directly in its object panel. The assertions follow the world search or Design control and the object body."],
    ["packages/knowledge-graph-view/src/viewSpec/agentWorldGaps.test.tsx", "569a37bcbf69f9319ac4e04fac02f5fe234e8b01", "The stage strip is asserted absent and Idea is reached from What's where; search is opened from More.", "Re-bound 2026-12-31 (the World is the only workspace): The stage strip and zoom rail are drawn by `IconBar`, so the title is read from the enclosing button and the disabled state from `aria-disabled`; `IconBar` does not call `onPick` for a disabled item, so the control is still inert. Before: World navigation opens this place directly in its object panel. The assertions follow the world search or Design control and the object body."],
    ["packages/knowledge-graph-view/src/viewSpec/drawerOverlay.regression.test.tsx", "f7bc06345967a84026f8e4b50d1a7a4b157c9816", "The session's tools stand over the stage, not in it, so their own rule for an open panel is exempt; every other selector is still checked.", "The slide case expects a transform animation (aw-drawer-in, .22s, from the collapsed strip, no fill mode) under prefers-reduced-motion: no-preference in place of transition:width, and asserts that no drawer rule in any shell stylesheet transitions anything and that nothing outside that block animates the drawer. The shadow assertion and every other case are unchanged. Re-approved 2026-12-25 for an append-only case: the first-run card (.aw-coach) is layered one above the drawer."],
    ["packages/knowledge-graph-view/src/viewSpec/worldGraph.test.tsx", "9b097c3c34756c7eb9cb144eba5e431175691064", "Search is opened from More before the question bar is read. No assertion changed.", "World navigation opens this place directly in its object panel. The assertions follow the world search or Design control and the object body."],
    ["qa-e2e/tests/canvas-offline-acceptance.spec.ts", "e2fa4d74dcf753e3a6b60ea18b02bdb286f51f44", "The open session and its title are checked through expectOpenSession, which asserts the same title in the menu's list of sessions.", "Re-bound 2026-12-31 (the World is the only workspace): The offline `surface=graph` link is asserted to open the World with the same board title instead of the deleted board frame; the URL, reload and reconnect checks are unchanged. Before: Use the library card instead of Recents and open Board for document and figure checks before and after reload. 2026-12-30: boards are opened by title and checked against the board ids the server lists. The outage case expects the alert of the project route. The seeding case counts real workspace boards. The dropped-media case moved, with every check, to canvas-offline-media.spec.ts. 2026-12-31: the sign-in case starts its board in Hybrid, because Local only turns sync off by design."],
    ["qa-e2e/tests/creation-canvas-release.spec.ts", "cd6276186e07565a6f84a00206ad1f0a600cb4dc", "Title checks go through expectOpenSession and expectSessionNamed; the keyboard case walks from the project menu to the session's own row and back. Re-bound 2027-01-02 by the planning model: the redirect to the last board has 30 seconds, and the Dashboard is found as a region of the World panel instead of a dialog; the list of the server is still asserted.", "Re-bound 2027-01-01: Flat / 3D is one action named after the view it goes to (2dc4a20c0), so the case asserts the name that is offered and that the other is gone, in place of a pressed state. Before: Re-bound 2026-12-31 (the World is the only workspace): Settings open from the Outline's object actions and Voice is added through the World's picker instead of on the Board; the dropped 'Top requested features' card check is still made in the Outline a few lines later. Before: The delivery case serves its board through the sync pull and answers the sync push itself. The outline cases expect the cards their template places, by exact name, and the workflow case places the Campaign studio template first, because a new board holds only Brain. Earlier corrections (Board and World navigation, More menu, Marketplace pack, tutorial, sync status) are kept. 2026-12-30: the delivery case opens each card from the outline and stops any request that names its invented board. The Brain review case scripts a removal, the only change that still waits for review, and checks the card before and after. A guest Voice shows the save notice; dictation moved to a new workspace case. The Dashboard and Brainstorm cases check the list the server holds. One new case expects a reply from a real model."],
    ["qa-e2e/tests/creation-canvas.spec.ts", "35380b2ad2d0b363f900aaa17792e5a217e43d7a", "Title checks go through expectOpenSession. The phone and desktop cases assert the parts of the one header, and the phone's bar, its order, its towns and Account. Re-bound 2027-01-02 by the planning model: three cases that start the World several times under software rendering have 120 seconds; no assertion changed.", "Re-bound 2027-01-01: the workforce kit case no longer fills in a team brief, because 2dc4a20c0 removed it; it opens an agent, asserts that no work can be assigned before the permission review is accepted, accepts, and asserts that it then can. Before: Re-bound 2026-12-31 (the World is the only workspace): The QA object is added on the World's ground and opened in its object panel, and an old `?surface=graph` link is asserted to open the same session in the World with no panel, because the flat board is deleted (spec §5). Before: Guest cases open a context without the signed-in storage state. The first send picks Local only through one helper. The narrow World case asserts the World and its own no-WebGL notice in place of the deleted fallback heading. The workforce kit case fills in the brief, asserts that nothing is reviewed before it, then opens the permission review and sees Accept and activate. Earlier corrections (active headers, visible workforce names, return from Code to Preview) are kept. 2026-12-30: shared picker and rename helpers. The private-board case first proves the server holds the title, then checks the whole guest page and every response for it, not only the title field."],
  ].map(([file, blob, changed, before]) => ({ file, blob, changed: `${changed} Before: ${before}`, reason: 'The World is the only workspace, with one header (2027-01-01); each test follows where a control now stands.', approvedBy: REVIEWED_FOR_OWNER })),
  {
    file: "frontend/src/components/creation-canvas/CreationCanvas.test.tsx",
    blob: '3160f1499c67f7c1685a4f1c13ef0776b27097f1',
    changed: "The composer stays in Brain even with a saved float preference. Closing the dock hides it, reopening restores the draft, and full chat still has its own input. No cases removed. Before: Brain docks right and starts shut, and the header's Brain button replaces the launcher. Undo, Run, Draw, outcome metrics and the session menu are reached from the World's bar and its Tools, asserted once each. The composer's + holds no copy of them. Cases added for the command bar of a surface drawn on its own. Before: Re-bound 2027-01-01 (the canvas is called a session everywhere): only the expected words change from board to session; no case, matcher or assertion is removed. Before: Re-bound 2026-12-31 (Details and Activity are tabs in the shared icon bar, so Activity is pressed as a tab; the World is the only workspace): Cases run on the World through its real add and search doors; only the board's mini map and the inline Brain cases are dropped, both removed on purpose (the World's Map and navigation rail; the Brain is always docked, `brainAlwaysDocked.regression`), and Arrange, single-object Duplicate and the Outline are still asserted. Before: Re-bound 2026-12-29 (product rename): the model fixture and expected copy carry the new names (BuilderForce model, and Untitled model as the default name); no case or matcher changes. Reviewed 2026-12-26 (outline focus). The original settings and close assertions run on a hosted flat board where the outline remains beside settings. A new World case checks that focusing the card closes the outline and returns to the board without settings. All cases and assertions retained. Re-bound 2026-12-24 (chat history region): one regression case added, the starting points of an empty chat render inside the one Brain chat history region; no existing assertion changes. Reviewed 2026-12-24 against CanvasComposer and usePromptResize. The initial two rows use 55px. The same pointer and keyboard deltas now produce 125px and 109px. All resize assertions and cases remain. Re-bound 2026-12-22 (one diagnostics, user request): the toolbar Canvas diagnostics popover and the Conversation panel's copy button were removed; 'exposes one-paste Canvas and Session chat diagnostics' became the regression that exactly one Copy diagnostics exists (the Brain chat ⋯ menu) and neither old control renders; 'copies the diagnostics report and opens the panel' became the regression that the menu item copies the ONE report with its chat, triage and Canvas sections and shows the success toast; the build-failure toast case goes through the menu. No case is lost. Earlier: Expand compact Search before entering the place name. World navigation opens this place directly in its object panel. The assertions follow the world search or Design control and the object body. Re-bound 2026-12-18 (CI fix after World landing): the compact-composer case uploads through the composer's OWN file input (the one beside its Add button) instead of the document's first file input, because the World drawn behind the Board panel carries its own Pinpoint file input earlier in the document; it still asserts concept.png is shown. Earlier re-bind 2026-12-18 (World landing): every CreationCanvas render but one opens the Board with initialSurface=\"graph\"; the designer-rail case renders with no deep link and no longer closes a Board panel first (the canvas lands on the World with no object open), so its first step is the World's Places tab, as it was before the Board moved into the panel. Every 'Add to the board' press finds the button with findByRole and its 18 cases are async; openPlace drops its surface-tools-world step (no flat row; an open panel, the Board's included, is closed first, as before); the designer-rail case closes the Board panel (agent-world-object-close) instead of pressing surface-tools-world; the view-controls case is async and asserts Fit in agent-world-object-bar instead of stage-toolbar. No case is lost.",
    reason: 'The owner retired bottom docking and approved the revised assertions for the side panel and full chat.',
    approvedBy: 'Repository owner, 2027-01-02',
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
    file: 'packages/agent-tools/src/run-delta/analysis/duplicatesLanguagesWithFiles.test.ts', approvedBy: 'planning model', cases: 3,
    changed: 'Deleted (98af1184b) with `languagesWithFiles`, the helper it tested.',
    reason: 'The analyzer now claims the languages of measured files directly (duplicatesMeasuredLanguages.test.ts, duplicatesJsClaim.test.ts cover that claim); the helper had no other caller.',
  },
  // Transport fixtures in a5dbc7215. The original assertions and case counts are unchanged.
  ...[
    ['clients/vscode/src/brain/brainRunHost.codeHealth.test.ts', 'b94227a9e54cb1392db685c8cec41b301799d860', 'Use a model request to exercise the workspace stop hook.'],
    ['clients/vscode/src/run/oneRunDoor.test.ts', '857e67c749867372aec29d264c29ffce3df13e64', 'Reach the participant transport through the gated host entry.'],
    ['packages/brain-embedded/src/run/turnParity.test.ts', 'e5730323d80793873085a6e2f8f04d9fa1a6bd7a', 'Exercise the token ceiling on the model request.'],
    ['packages/brain-embedded/src/runOutcomeCost.test.ts', 'dc0976310f24b0a177c1e1a8b2fd7ee3c11da09c', 'Exercise the served model cost marker.'],
    ['packages/brain-embedded/src/useBrainConversation.runKey.test.tsx', '80c84b53e902484af85089ca4a64ffbd4f4f5a68', 'Exercise string run keys on a model request and retain the real catalog helpers in the transport mock.'],
  ].map(([file, blob, changed]) => ({
    file, blob, changed, approvedBy: 'user',
    reason: 'Standalone greetings settle locally. These transport tests need a request that reaches the model.',
  })),
  // Studio consolidates into the canvas (pipeline-bench WP-E, 2026-12-15): the studio modules are deleted and each test moved
  // with its subject to the canvas library/host module named here.
  ...[
    ['frontend/src/app/studio/[sessionId]/page.test.ts', 'the route is a middleware 308 now: frontend/src/middleware.test.ts and frontend/src/lib/canvas/legacyStudioRoutes.test.ts'],
    ['frontend/src/components/studio/StudioAppCard.test.tsx', 'frontend/src/components/creation-canvas/library/CanvasAppCard.test.tsx'],
    ['frontend/src/components/studio/StudioApps.test.tsx', 'frontend/src/components/creation-canvas/library/CanvasDeviceBoards.test.tsx (the device list, which now lists every held board, not only apps)'],
    ['frontend/src/components/studio/StudioCardList.test.tsx', 'frontend/src/components/creation-canvas/library/CanvasCardList.test.tsx'],
    ['frontend/src/components/studio/StudioSyncStatus.test.tsx', 'frontend/src/components/creation-canvas/chrome/CanvasSyncStatus.test.tsx'],
    ['frontend/src/components/studio/studioAppFilter.test.ts', 'frontend/src/components/creation-canvas/library/canvasAppFilter.test.ts'],
    ['frontend/src/components/studio/useStudioApps.test.ts', 'frontend/src/components/creation-canvas/library/useDeviceBoardCards.test.ts'],
    ['frontend/src/lib/studio/studioDeepLink.test.ts', 'frontend/src/lib/canvas/canvasDeepLink.test.ts'],
    ['frontend/src/lib/studio/studioHost.test.ts', 'frontend/src/lib/canvas/canvasHost.test.ts and frontend/src/lib/canvas/legacyStudioRoutes.test.ts'],
  ].map(([file, movedTo]) => ({
    file,
    changed: `Deleted with its studio module; its cases moved to ${movedTo}.`,
    reason: 'Studio consolidates into the canvas (pipeline-bench WP-E, 2026-12-15, Opus-reviewed): /studio only redirects, so its modules and their tests live under the canvas.',
    approvedBy: APPROVED_BY,
  })),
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
    file: 'packages/brain-embedded/src/useChatTurns.test.tsx',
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
    file: 'packages/brain-embedded/src/run/brainSettle.test.ts',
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
  { file: 'api/src/application/backend/serverConversion/detect.round7.test.ts', blob: 'ff181437ac6b71c725f93c99c7ef532919e430dc', changed: 'Use a package guard in the Hono fixture. Add unresolved root and UTF-8 guard dependency cases.', reason: 'HOST-G015 isolates guard matching from missing local imports.', approvedBy: APPROVED_BY },
  { file: 'api/src/application/backend/serverConversion/publishSync.test.ts', blob: '3bd37f96cfb1dbb65d9d8972d2c00d96ac84df4a', changed: 'Follow the renamed removal operation. Use the same reason for the unchanged-route case.', reason: 'HOST-G015 publishes only safe handlers and retires changed reasons even for identical bodies.', approvedBy: APPROVED_BY },
  { file: 'api/src/application/ide/customDomain.test.ts',
    changed: 'Deleted together with application/ide/customDomain.ts: the claim / TXT verify / Cloudflare for SaaS certificate / release lifecycle and its sweep it tested no longer exist. Replacement coverage: customDomainRetired.regression.test.ts (no CF4SaaS code), featureInterest.test.ts and siteManageRoutes.customDomain.test.ts (coming soon + counted interest).',
    reason: 'HOST-G016 (user decision 2026-12-18): no Cloudflare for SaaS; platform-hosted custom domains retired',
    approvedBy: APPROVED_BY },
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
    changed: 'Deleted: every case moved to qa-e2e/tests/canvas-offline-acceptance.spec.ts, which runs the same legacy board, guest sign-in, offline media and REST reopen scenarios against /create (earlier approval: those scenarios were added with the shared signed-in precondition).',
    reason: 'Studio consolidates into the canvas (pipeline-bench WP-E, 2026-12-15): /studio is now only a permanent redirect, so its offline acceptance suite runs on the canvas route it redirects to.',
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
    blob: '2c52086eb8c4f1891654a2d01f89cb88841c9db3',
    changed: "The PROMPT_NAMED fixture list names `builtin_docs_search` in place of `builtin_knowledge_search`; every assertion is unchanged. Pipeline-bench D2 (2026-12-18): `capRequired: true` is removed from the `selection` literal, because the option was deleted (holding required tools to the limit is the one rule on every surface).",
    reason: "Intended rename: the platform docs search tool is advertised as `builtin_docs_search` (resolves to docs.search); the old `builtin_knowledge_search` name still reaches it through the shared alias tier (api/src/application/llm/builtinMcpService.ts, asserted in builtinMcpService.test.ts). The fixture must name the tool the prompt now names.",
    approvedBy: APPROVED_BY,
  },
  ...[
    'packages/brain-embedded/src/handOffExecution.e2e.test.ts',
    'packages/brain-embedded/src/run/turnRecordParity.test.ts',
    'packages/brain-embedded/src/runStore/forcedBriefTail.test.ts',
    'packages/brain-embedded/src/run/parity/scenarios/review.ts',
    'packages/brain-embedded/src/run/parity/scenarios/tools.ts',
    'packages/brain-embedded/src/run/parity/scenarios/turn.ts',
  ].map((file) => ({
    file,
    changed: "A read-only change run's forced hand-off/change turn is expected at 2 x READ_ONLY_STREAK_TURNS (12, the read-only streak's escalation, loop.progress_forced) instead of PLAN_TURN_BUDGET (20, loop.hand_off_due); scenario loopShows name loop.progress_forced; the routing line credits the progress guard.",
    reason: "Operator decision 2026-11-18: the read-only streak (c606ed6ad; made the spec by handOffForcedClash.e2e in 8a1b89420) wins over the 20-turn analysis budget, and the per-turn read ledger rides every tool turn. The 28 affected parity snapshots were regenerated through the authorized REGENERATE.md path the same day.",
    approvedBy: APPROVED_BY,
  })),
  {
    file: 'packages/brain-embedded/src/brainRunStore.test.ts',
    changed: "One expectation: the hand-off test's `builtin_chats_link_ticket` call count is 0 (was 2). And in 'hands overlapping tasks to the coder in order instead of fanning them out' the scripted planner calls `hand_off` on turns 1 AND 2 (was turn 1 only) and the result is read from the LAST tool message (was the first); its three assertions are unchanged.",
    reason: "Intended change (chat-link-on-create): a created work item is linked to its chat BY the create call — the run stamps its server chat onto the create, the server links it — so no separate link call follows a create. The stamped chat is asserted in runStore/createChatStamp.test.ts. Intended change (run #70776, 19c8131bd): the first overlapping hand_off is sent back once naming the clash so the planner can narrow its paths; handed off again unchanged, it runs inline in plan order exactly as the test asserts. The send-back is asserted in handOffClash.e2e.test.ts.",
    approvedBy: APPROVED_BY,
  },
  {
    file: 'packages/brain-embedded/src/ticketToolVocabulary.test.ts',
    changed: "The 'reads an account id from a number or its decimal text, and nothing else' case (serverTicketId) and its import are removed.",
    reason: 'serverTicketId absorbed by parseSyncId/entityIdsOf — platform.md typed entity ids §5; the parse is covered by entityId.test.ts',
    approvedBy: APPROVED_BY,
    cases: 1,
  },
  {
    file: 'packages/brain-embedded/src/run/parity/snapshots.ts',
    changed: "writingSnapshots() is true only when PARITY_SNAPSHOT=write AND an authorized REGENERATE.md (date + 'authorized') sits beside the snapshots (was the env var alone); a gated writeSnapshot() is added.",
    reason: "Intended change (cb7d0f2be, PRD 45 deterministic run gates): regeneration became a deliberate operator action. The edited line TIGHTENS the gate (env var alone no longer arms it), so 'refuses to write a snapshot' in snapshot.test.ts still holds in CI, where no REGENERATE.md exists (none is checked in).",
    approvedBy: APPROVED_BY,
  },
  ...['ship-gate', 'child-report-ship-gate', 'handed-off-commands'].map((id) => ({
    file: `packages/brain-embedded/src/run/parity/snapshots/${id}.json`,
    changed: "the ship directive's step 2 now names the run's reviewer (INDEPENDENT REVIEW when a reviewer is bound, else SELF-REVIEW saying none is set up)",
    reason: "AE-G047, user decision 2026-12-02: the person's independent-review setting decides the reviewer; the prose must match it. Regenerated through the authorized REGENERATE.md path.",
    approvedBy: APPROVED_BY,
  })),
  ...['chat-mode-tools', 'stop-during-fold'].map((id) => ({
    file: `packages/brain-embedded/src/run/parity/snapshots/${id}.json`,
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
    file: 'packages/brain-embedded/src/runStore/startRun.lateBackstop.test.ts',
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
  // packages/brain-embedded/scripts/apply-intended-snapshot-change-chat-link.mjs (its header names the three edits). In this range they ALSO
  // carry cb7d0f2be's operator regeneration to PRD 45 behaviour (see the chat-mode-tools / stop-during-fold entries above).
  // The SAME 72 records also carry 47642b1d5's epic-parent directive bullet, inserted by
  // packages/brain-embedded/scripts/apply-intended-snapshot-change-epic-parent.mjs — one block covers both, since the last entry per file wins.
  // Three of them (TICKET_LISTING_RECONCILED) also carry the host-call reconciliation of
  // packages/brain-embedded/scripts/apply-intended-snapshot-change-ticket-listing.mjs.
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
    file: `packages/brain-embedded/src/run/parity/snapshots/${id}.json`,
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
    'packages/brain-embedded/src/referenceScenario.test.ts',
    'packages/brain-embedded/src/runStore/earlyDelegation.test.ts',
    'packages/brain-embedded/src/runStore/progressGuard.test.ts',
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
    file: 'packages/brain-embedded/src/run/parity/scenarios/ends.ts',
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
    blob: 'db01515e8f2a3d083a1180259a22c32eead1ed9f',
    changed: "The `../llm/vendors/registry` vi.mock factory spreads the real module (importOriginal) and overrides only `catalogEntry: () => null` (was a factory exporting catalogEntry alone); the original mock repair preserved its expectations. The conformance comparison now checks measured spans separately from deterministic semantic events.",
    reason: "Mock repair, no behaviour change: modules on the cloud adapter's import path now read the registry at load (llm/vendors/modelTwins.ts calls getCatalog, llm/modelPoolComposition.ts calls autoRoutableModelsByTier), so the catalogEntry-only factory failed the suite before any case ran ('No \"getCatalog\" export is defined on the mock'). The fake the cases depend on (no catalog entry for the fake model) is kept. User-approved 2026-12-14: cloud timing spans have per-execution IDs and resumed ticks measure additional setup. Both runs must write completed timing spans and have identical ordered semantic events and model requests. Re-bound 2026-12-24 (user-approved: delete the per-span DB writers): line 137 now asserts NO `workflow.stage.*` timeline row is written for either run (`timed` is empty); the spans ride the run\'s outcome trace (migrations 1427 / 0041). Every other assertion is unchanged.",
    approvedBy: APPROVED_BY,
  },
  ...[
    'packages/brain-embedded/src/run/brainFold.deadline.test.ts',
    'packages/brain-embedded/src/run/foldParity.test.ts',
    'packages/brain-embedded/src/runStore/continueChat.test.ts',
    'packages/brain-embedded/src/runStore/continueClaim.test.ts',
    'packages/brain-embedded/src/runStore/continueStop.test.ts',
    'packages/brain-embedded/src/runStore/serverChat.test.ts',
    'packages/brain-embedded/src/runStore/startRun.settle.test.ts',
    'packages/brain-embedded/src/test/engineKit.ts',
    'packages/brain-embedded/src/useBrainConversation.test.tsx',
    'packages/brain-embedded/src/useChatTurns.draftStop.test.tsx',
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
    'packages/brain-embedded/src/crossAdapterConformance.test.ts',
    'packages/brain-embedded/src/test/brainRunHarness.ts',
  ].map((file) => ({
    file,
    changed: "The one entry call is `openRun` (was `runAgent`) and the expected trace is CONFORMANCE_ENTRY_TRACE (was CONFORMANCE_TRACE); the harness builds the model hook via createModelHook/recordedPreflight and passes `surface: { preflight }`. The expected trace is asserted exactly as before.",
    reason: "Intended change (24d65d520, 5eb3411d6): the run entry point is openRun and its conformance trace is renamed for the entry-point door; the same adapters are compared against the same single trace.",
    approvedBy: APPROVED_BY,
  })),
  ...[
    'packages/brain-embedded/src/run/conformance.test.ts',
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
    file: 'packages/brain-embedded/src/run/parity/gates.test.ts',
    changed: "The expected wire text is `builtin_reviews_record refused: no independently approved review exists for the current diff.` (was `no reviewGate-approved independent review exists for the current diff`).",
    reason: "Intended change (2a9de14d9, shipGates.ts): the refusal names the tool and says 'independently approved'; the test still asserts the same refusal reaches the wire.",
    approvedBy: APPROVED_BY,
  },
  {
    file: 'packages/brain-embedded/src/run/parity/oracle.files.txt',
    changed: "`clients/vscode/src/nativeBrainRun.setup.test.ts` is replaced by `oneRunDoor.test.ts` and `participantRun.test.ts`.",
    reason: "Intended change (5eb3411d6): nativeBrainRun was split and its setup tests moved into those two files, which are now in the oracle list.",
    approvedBy: APPROVED_BY,
  },
  {
    file: 'packages/brain-embedded/src/run/parity/runOracle.mjs',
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
    file: `packages/brain-embedded/src/run/parity/snapshots/${id}.json`,
    changed: 'Re-recorded from the agent: runs without req.pipeline are routed (run.pipeline_route trace row, pipelineRoute/routeScore call metadata; a question starts in the code stage, whose role cap drops hand_off and the unmatched spawn_agent from the menu); the persisted run.preflight step; the failure-streak forced-synthesis and "Progress check (first warning)" wording; close-out inside the run (builtin_tickets_from_delta rows precede the final assistant message, bounded by settleMs).',
    reason: 'Operator approval 2026-11-25 ("keep the new behaviour"): intended changes 210986709 (default pipeline routing), a0c2321c6, 6c48fd797, c56ce694e, 24d65d520, 2a9de14d9 and the run.preflight step. Real regressions were fixed in 329b38376 and are not re-recorded. Regenerated behind the gated REGENERATE.md protocol (snapshots.ts), not hand-edited.',
    approvedBy: APPROVED_BY,
  })),
  {
    file: 'packages/brain-embedded/src/run/areaR/steer.test.ts',
    changed: '"both tickets are filed and traced before the run settles": the request carries a userTurn ending "— run the full pipeline". The expectation is unchanged.',
    reason: 'Operator approval 2026-11-25 (210986709): hand_off is a plan-stage tool and the default routing starts a question in the code stage; the override keeps the case on the plan stage whose hand-off it tests.',
    approvedBy: APPROVED_BY,
  },
  {
    file: 'packages/brain-embedded/src/runStore/startRun.lateBackstop.test.ts',
    changed: '"no second run starts until the unwinding run releases" becomes "...the closing-out run releases": it waits 60 ms instead of for !isRunning, asserts isRunning stays true while close-out hangs (and after the second request joins), and asserts the joined words were applied to the transcript of the run (steer.applied) instead of left in the inbox. (Also the earlier codeRun fixture change: it passes tools with builtin_chats_list_tickets.)',
    reason: 'Operator approval 2026-11-25: close-out now runs inside the run, so isRunning stays true until the close-out settles (bounded by settleMs) and the joined request is applied by that run on release. The invariant (no second run starts; the words are not dropped) is unchanged. Earlier: intended change (chat #276, 2026-11-19), the ticket backstops read the tickets of the chat only where the catalog carries the listing tool.',
    approvedBy: APPROVED_BY,
  },
  {
    file: 'packages/brain-embedded/src/runStore/progressGuard.advisory.test.ts',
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
  {
    file: 'packages/agent-world/src/worldPlacement/worldPlacement.test.ts',
    changed: "'places skyscraper storeys, caps, doors and room marks at the mockup coordinates' expects the orders storey-1 body centre at y 2.19 instead of 2.15; size, tone, seam, cap and room assertions are unchanged.",
    reason: 'WP-D (agent-world fidelity inventory §3): the mockup centres each storey body in its 1.3 storey (M:3582), so the seams above and below meet it; the old centre left a 0.04 slit under every seam. Approved by the planning model in the WP-D brief.',
    approvedBy: APPROVED_BY,
  },
  {
    file: 'packages/knowledge-graph-view/src/compute/tasks/placement/world.test.ts',
    changed: "A selected floor's placement now has exactly one wireframe box per floor (the glass) and dimmed boxes, instead of more wireframes than floors.",
    reason: 'WP-D (agent-world fidelity inventory §4 Interior): floors other than the selected one dim to .12 like the mockup (M:3600-3609) instead of dropping to wireframe. Approved by the planning model in the WP-D brief.',
    approvedBy: APPROVED_BY,
  },
  {
    file: 'packages/knowledge-graph-view/src/stage/world/worldLayers.test.ts',
    changed: "'the workspace landmarks stay world-only and the crowd keeps its anchors in every view' expects the world level's ordered layer ids to include 'landmarks' after 'workspace-site'; the stage-wide list and every other assertion are unchanged.",
    reason: 'WP-C1 (agent-world fidelity inventory §3): the place landmarks are a new world-scope layer registered with one entry in WORLD_LAYERS, so the exact registry order the regression pins gains it. Approved by the planning model in the WP-C1 brief.',
    approvedBy: APPROVED_BY,
  },
  {
    file: 'packages/knowledge-graph-view/src/stage/world/worldLayers.test.ts',
    changed: "'the workspace landmarks stay world-only and the crowd keeps its anchors in every view' drops 'agent-crowd' from both ordered id lists and adds 'signs' last at the world level; every other assertion is unchanged.",
    reason: 'WP-F (agent-world fidelity inventory §5): the old merged crowd (AgentMeshes) is retired now that WP-E\'s agent-figures layer draws the agents, and the in-world signs are a new world-scope layer. Approved by the planning model (coordinator) in the WP-F brief and its follow-up.',
    approvedBy: APPROVED_BY,
  },
  {
    file: 'packages/knowledge-graph-view/src/viewSpec/worldActivity.test.tsx',
    changed: "'file paths and graph refs stand at the active building or room door and tether to it' loses its last three lines (the agentGeometry vertex count) and the agentGeometry import; the tether, matrix and yaw assertions are unchanged.",
    reason: 'WP-F: agentGeometry (stage3d avatarBody.ts) was the retired crowd mesh\'s body and is deleted with it; the jointed figures compose AVATAR_BODY parts instead (covered by avatarBody.test.ts). Approved by the planning model (coordinator) in the WP-F follow-up.',
    approvedBy: APPROVED_BY,
  },
  {
    file: 'packages/knowledge-graph-view/src/stage/world/worldLayers.test.ts',
    changed: "'the workspace landmarks stay world-only and the crowd keeps its anchors in every view' expects both ordered layer-id lists (world level and stage-wide) to end with 'interaction'; every other assertion is unchanged.",
    reason: 'WP-H (agent-world fidelity inventory §6): the interaction grammar is a new stage-scope layer registered with one entry at the end of WORLD_LAYERS (drawn on top), so the exact registry order the regression pins gains it. Approved by the planning model in the WP-H brief.',
    approvedBy: APPROVED_BY,
  },
  {
    file: 'packages/knowledge-graph-view/src/stage/world/worldLayers.test.ts',
    changed: "'the workspace landmarks stay world-only and the crowd keeps its anchors in every view' expects the world level's ordered layer ids to include 'construction' after 'landmarks'; the stage-wide list and every other assertion are unchanged.",
    reason: 'WP-J (agent-world fidelity inventory §14): the construction scenery is a new world-scope layer registered with one entry in WORLD_LAYERS, so the exact registry order the regression pins gains it. Approved by the planning model in the WP-J brief ("existing assertions stay unchanged, or get an approval entry").',
    approvedBy: APPROVED_BY,
  },
  {
    file: "packages/knowledge-graph-view/src/stage/interaction/affordances.test.ts",
    changed: "'an agent's Follow toggles through the nav…' expects toggle('a1') instead of toggle('a1', 4), and an agent with no stage slot to keep its Follow chip (['chat', 'follow'] instead of ['chat']); every other assertion is unchanged.",
    reason: "Agent World integration item 2: Follow no longer reveals the agent's stop slot through the nav; it hands the stage rig (WP-I rig.follow) the figure's walker position (figureMotion), so it needs no slot and works for an agent standing in the crowd. Approved by the planning model in the integration brief (existing assertions unchanged, or an approval entry).",
    approvedBy: APPROVED_BY,
  },
  {
    file: "packages/knowledge-graph-view/src/stage/world/construction/constructionPlan.test.ts",
    changed: "Drops the case 'reads the published site status, ignoring an unknown one' (siteStatusOf) and its import; every other case and assertion is unchanged.",
    reason: "Agent World integration (coordinator follow-up): the construction layer now reads the shell's effectiveSite through ConstructionSiteContext, which AgentWorldSurface provides round the stage, so the MutationObserver / data-site-status fallback and its parser siteStatusOf are deleted (it could never carry filesDone / filesTotal). The new regression in viewSpec/worldSiteWiring.test.tsx covers the provided state. Approved by the coordinator's instruction to delete the fallback.",
    approvedBy: APPROVED_BY,
    cases: 1,
  },
  {
    file: "frontend/src/components/creation-canvas/stage/canvasObjectPanel.test.tsx",
    changed: "Every case is kept and now renders the web host (ObjectKeepAlive) under the shared ObjectPanel drawn from useObjectView, instead of the deleted CanvasObjectPanel. Test ids move to the shared panel's (canvas-object-panel/dialog -> agent-world-object, object-panel-fullscreen(-layer) -> agent-world-object-fullscreen/-full, object-panel-open-tab -> agent-world-object-newtab, object-panel-publish -> agent-world-object-publish, object-panel-readings -> agent-world-object-readings, object-panel-foot/-note -> agent-world-object-foot/-note); the X and Exit full screen are found by the shared copy (Close, Leave full screen); Open in new tab is called with the normalised URL and 'noopener,noreferrer'. The run control is the contributed run state ({ phase, active, toggle }) instead of a contributed button node, and the header case checks the address's Live state instead of a contributed status chip. The dialog's inline left/width style assertion is dropped (the World drawer sizes the shared panel), and the 'mounts in the World drawer' case no longer portals into a target element (the World renders the panel itself). Park, keep-alive, no-RAF, 360px and closed-panel assertions are unchanged.",
    reason: "AE-G105 (2026-12-16): the web's own object panel (CanvasObjectPanel, ObjectPanelActions, SiteRunControl) was consolidated into the World's ONE shared ObjectPanel by extract + port + delete; the web keeps only its kept-alive host (ObjectKeepAlive) laid over the shared panel's page frame. Approved by the planning model in the AE-G105 brief (move web panel tests onto the shared component; an approval entry where an assertion must change).",
    approvedBy: APPROVED_BY,
  },
  {
    file: "frontend/src/components/creation-canvas/regions/canvasRegions.test.tsx",
    changed: "The object panel region case now checks what the region still owns: the app kept alive in the park and laid (position fixed) over the page frame it is given, surviving Esc. The panel's own dialog, open-in-new-tab and full-screen assertions moved to stage/canvasObjectPanel.test.tsx, where the shared panel draws them. The 'stays closed on every other surface' case is unchanged.",
    reason: "AE-G105 (2026-12-16): the web's own object panel (CanvasObjectPanel, ObjectPanelActions, SiteRunControl) was consolidated into the World's ONE shared ObjectPanel by extract + port + delete; the web keeps only its kept-alive host (ObjectKeepAlive) laid over the shared panel's page frame. Approved by the planning model in the AE-G105 brief (move web panel tests onto the shared component; an approval entry where an assertion must change).",
    approvedBy: APPROVED_BY,
  },
  {
    file: "frontend/src/components/creation-canvas/canvasAppSurface.test.tsx",
    changed: "The inPanel harness renders the shared ObjectPanel (from useObjectView) over ObjectKeepAlive instead of the deleted CanvasObjectPanel; the panel is found by its test id and its X by the shared copy (Close). The Escape and X assertions are unchanged.",
    reason: "AE-G105 (2026-12-16): the web's own object panel (CanvasObjectPanel, ObjectPanelActions, SiteRunControl) was consolidated into the World's ONE shared ObjectPanel by extract + port + delete; the web keeps only its kept-alive host (ObjectKeepAlive) laid over the shared panel's page frame. Approved by the planning model in the AE-G105 brief (move web panel tests onto the shared component; an approval entry where an assertion must change).",
    approvedBy: APPROVED_BY,
  },
  {
    file: "frontend/src/components/creation-canvas/siteRunUi.test.tsx",
    changed: "The three SiteRunControl cases now press the shared panel's run button, drawn by objectViewOf from the same { phase, active, toggle } run state; the labels come from the shared copy (Play, Stop, Starting…). The SiteRunBadge cases are unchanged.",
    reason: "AE-G105 (2026-12-16): the web's own object panel (CanvasObjectPanel, ObjectPanelActions, SiteRunControl) was consolidated into the World's ONE shared ObjectPanel by extract + port + delete; the web keeps only its kept-alive host (ObjectKeepAlive) laid over the shared panel's page frame. Approved by the planning model in the AE-G105 brief (move web panel tests onto the shared component; an approval entry where an assertion must change).",
    approvedBy: APPROVED_BY,
  },
  {
    file: "frontend/src/components/creation-canvas/CanvasWorldSurface.header.test.tsx",
    changed: "The opened-app case passes an objectView (the World draws the shared ObjectPanel) instead of an objectSlot ref, and asserts objectView is handed through with no objectPanel; a case is added for an object-scoped runtime still being the aw-object-slot content. The header and nothing-opened cases are unchanged.",
    reason: "AE-G105 (2026-12-16): the web's own object panel (CanvasObjectPanel, ObjectPanelActions, SiteRunControl) was consolidated into the World's ONE shared ObjectPanel by extract + port + delete; the web keeps only its kept-alive host (ObjectKeepAlive) laid over the shared panel's page frame. Approved by the planning model in the AE-G105 brief (move web panel tests onto the shared component; an approval entry where an assertion must change).",
    approvedBy: APPROVED_BY,
  },
  {
    file: "frontend/src/components/creation-canvas/stage/CanvasSurfaceStage.test.tsx",
    changed: "The World-stage case asserts the App surface hands the World an objectView whose page frame is the stage's slot (objectView.bodySlot) instead of the raw objectSlot prop; the reading, roomDesigner and stage assertions are unchanged. The harness runtime also carries sessionApp ({ apps: [], selectApp, startNewApp }), which the World's BoardAgentWorld now reads; no assertion changes for it.",
    reason: "AE-G105 (2026-12-16): the web's own object panel (CanvasObjectPanel, ObjectPanelActions, SiteRunControl) was consolidated into the World's ONE shared ObjectPanel by extract + port + delete; the web keeps only its kept-alive host (ObjectKeepAlive) laid over the shared panel's page frame. Approved by the planning model in the AE-G105 brief (move web panel tests onto the shared component; an approval entry where an assertion must change).",
    approvedBy: APPROVED_BY,
  },
  {
    file: "qa-e2e/tests/creation-canvas-release.spec.ts",
    changed: "The opened App is found by the shared panel's test id (agent-world-object) instead of canvas-object-panel.",
    reason: "AE-G105 (2026-12-16): the web's own object panel (CanvasObjectPanel, ObjectPanelActions, SiteRunControl) was consolidated into the World's ONE shared ObjectPanel by extract + port + delete; the web keeps only its kept-alive host (ObjectKeepAlive) laid over the shared panel's page frame. Approved by the planning model in the AE-G105 brief (move web panel tests onto the shared component; an approval entry where an assertion must change).",
    approvedBy: APPROVED_BY,
  },
  {
    file: "qa-e2e/tests/creation-canvas.spec.ts",
    changed: "The panel is the shared agent-world-object; its Code reading is a pressed button in agent-world-object-readings (aria-pressed) and its X is agent-world-object-close, instead of a canvas-object-panel dialog with a Code tab and a 'Close panel' button.",
    reason: "AE-G105 (2026-12-16): the web's own object panel (CanvasObjectPanel, ObjectPanelActions, SiteRunControl) was consolidated into the World's ONE shared ObjectPanel by extract + port + delete; the web keeps only its kept-alive host (ObjectKeepAlive) laid over the shared panel's page frame. Approved by the planning model in the AE-G105 brief (move web panel tests onto the shared component; an approval entry where an assertion must change).",
    approvedBy: APPROVED_BY,
  },
  {
    file: "frontend/src/components/creation-canvas/CanvasRoomSurface.modes.test.tsx",
    changed: "The stand-in for @builderforce/stage3d also hands through the real useRoomDragPreview hook (plain React, no renderer); every assertion is unchanged.",
    reason: "AE-G104 (2026-12-16): the Room designer's furniture drag preview was extracted into ONE shared hook (useRoomDragPreview in @builderforce/stage3d) that the Agent World's HQ room uses too, so the module mock must carry the new export the designer now imports.",
    approvedBy: APPROVED_BY,
  },
  {
    file: "packages/brain-embedded/src/launchConversationRun.test.ts",
    changed: "The three spies the vi.mock factories hand out (startRun, stopBeforeStart, continueOnSettle) are created in vi.hoisted instead of top-level consts; their implementations, the mocks and every case and assertion are unchanged.",
    reason: "CI fix (2026-12-16): vi.mock factories are hoisted above the consts they closed over, so the file failed to load ('Cannot access before initialization') and ran 0 tests in the brain-embedded oracle job; hoisting the spies with the factories is the vitest-documented form and restores the unchanged cases.",
    approvedBy: APPROVED_BY,
  },
  {
    file: "packages/knowledge-graph-view/src/stage/world/landmarks/placeBuilders.test.ts",
    changed: "'outlines the ops yard as four closed sides' reads the yard's outline from OpsYard's YARD_SEGMENTS (xyz pairs from the shared rectSegments) instead of the deleted private rectangleSegments(4, 2, 0.6) Vector3 list: still eight end points, the last equal to the first, every one at the outline's height. The import line follows; a regression case pins YARD_SEGMENTS to rectSegments. Every other case and assertion is unchanged.",
    reason: "Agent World perf/DRY pass (2026-12-16): OpsYard drew its dashed outline with its own private segment builder and LineSegments; it now uses the construction scenery's ONE dashed implementation (construction/dashed.ts rectSegments + useLineSet) and the private copy is deleted, so the case reads the shared builder's output.",
    approvedBy: APPROVED_BY,
  },
  {
    file: "packages/knowledge-graph-view/src/stage/interaction/elevatorStops.test.ts",
    changed: "The case 'no agent offers Pause (no host can pause a run, AE-G103), so the action does not exist' becomes 'an agent offers Pause beside Follow now that both hosts can pause a run (AE-G103)': ACTION_IDS contains 'pause' and AFFORD.agent.bar is ['chat', 'follow', 'pause']. Every other case and assertion is unchanged.",
    reason: "AE-G103 (2026-12-16, user-approved: \"yes stop and resume\"): the case pinned the ABSENCE of Pause only until a host could pause a run. The shared run store now holds a run at its next step boundary (agent-loop PauseGate, brain-embedded pauseRun / resumeRun) for both hosts, so the chip returns with its port; it still shows only where a host passes ActionPorts.pause (affordances.test.ts's no-port case is unchanged).",
    approvedBy: APPROVED_BY,
  },
  // ONLY THE WORLD (user, 2026-12-16): the Canvas surface switcher (World · Board · Preview · Code · Data · Runs · Insights · Chat ·
  // Ideas · Knowledge — WorkspaceViewBar, CanvasSurfaceSwitcher, CanvasSurfaceStrip, PhaseModalitySelector) is deleted. Every
  // surface is an object in the World, opened from its Places in the ONE ObjectPanel over the still-visible world
  // (canvasWorldReading + useSurfacePanelView); the flat board's row hands the World back (SurfaceTools). Tests that drove or
  // asserted the switcher now drive the World's Places or assert the switcher is gone.
  ...[
    ['frontend/src/components/creation-canvas/chrome/workspaceViewBar.test.tsx', 4, 'Deleted with WorkspaceViewBar: its tabs no longer exist. canvasTopChromeWorldOnly.test.tsx pins that no strip is drawn and that the flat board offers Back to the world.'],
    ['frontend/src/components/creation-canvas/CanvasPhoneAppBar.test.tsx', 2, "The describe 'CanvasSurfaceStrip under a phase' (2 cases) is deleted with the strip; renderBar and two renders no longer pass surface/onSurfaceChange (the bar has no surface row). Every other assertion is unchanged."],
    ['frontend/src/components/creation-canvas/CanvasWorldSurface.header.test.tsx', 1, "The case 'regression: an object-scoped runtime is the object panel's content, a flex slot' is deleted with the objectContent prop: object-scoped runtimes open in the ONE ObjectPanel (objectView, chromeless) instead of the Selected tab's aw-object-slot; CanvasSurfaceStage.worldPanel.test.tsx covers the new path. Its now-unused React import names go too."],
    ['frontend/src/components/creation-canvas/canvasSurfaces.test.tsx', 7, "Six switcher cases are deleted ('replaces the board with the conversation…', 'stops offering to move the conversation…', 'hands the board back from inside the conversation…', 'never offers an object surface on the switcher', 'puts the surface decision in the session header…', 'lets exactly one surface be lit…') with their switcher/surfaceButton helpers; the calendar case drops its 'not in the rail' line (there is no rail). 'offers Operate from Run onward and Launch only at Reach' is deleted with surfacesForPhase (no production caller once the switcher went; surfacesAddedByPhase, the phase stepper's reader, keeps its own cases), and the now-unused CANVAS_PHASES / CanvasSurfaceId imports go."],
    ['frontend/src/components/creation-canvas/CreationCanvas.test.tsx', 0, "No case is lost: the cases that switched surfaces through the strip now open them from the World's Places (a local openPlace helper: Back to the world from the flat board, close an open panel, open Places, press the place): 'keeps the prompt open and centred when chat becomes the surface…' opens Chat and leaves it for Board, 'keeps Brain one full-height column…' opens App then Board, the phone 'arms Ask while the Brain sheet is open…' and the composer-intent case open Ideas; their assertions are unchanged. enterThreeD reaches the World through surface-tools-world instead of the Room switcher button; the 3D case drops the switcher toggle's aria-pressed/title lines and hands the board back from the Places (Board); the phone case asserts no canvas-surface-strip."],
    ['packages/knowledge-graph-view/src/viewSpec/worldHeaderHost.test.tsx', 2, "The two cases that kept the host objectPanel prop alive are deleted with it ('the object panel is the tab body on its own…' and 'every box from the drawer panel to the page is a flex column…', the .aw-selected--host / .aw-object-slot rules): a host's opened object is the ONE ObjectPanel (objectView). The file's doc line follows; 'without an object panel, Selected keeps its sub-tabs' is unchanged."],
    ['frontend/src/lib/canvasPhases.test.ts', 7, "surfacesForPhase is deleted (no production caller once the switcher went), with the seven cases that read it ('which surfaces each phase offers' and 'App starts at Make'). The phase map itself is still pinned through surfacesAddedByPhase: its per-phase additions case is unchanged, and 'adds up … to what the last phase offers' now compares with every board surface (boardCanvasSurfaces) instead of surfacesForPhase('reach') — the same set, and the old 'offered by no phase' regression."],
    ['frontend/src/components/creation-canvas/canvasCommandBar.test.tsx', 1, "'takes its add-object button away on a surface with no board' is deleted (it reached Chat through the 'Canvas view' switcher group); the header case asserts no Board tab and the one-bar case asserts no 'Canvas view' group."],
    ['frontend/src/components/creation-canvas/canvasSessionActions.test.tsx', 0, 'The phone rail case asserts no canvas-surface-strip instead of one (comment updated).'],
    ['frontend/src/components/creation-canvas/canvasChrome.test.tsx', 0, "The collapsed-bar case asserts the 'Back to the world' button (navigation) instead of the 'Canvas view' switcher group, expanded and collapsed."],
    ['frontend/src/components/creation-canvas/chrome/canvasTopChromePath.test.tsx', 0, "The chrome() harness no longer passes surface= (CanvasTopChrome has no switcher), and the desktop-header case drops its three workspace-view-bar lines."],
    ['frontend/src/components/creation-canvas/chrome/CanvasTopChrome.phoneProjects.test.tsx', 0, 'The surface="knowledge" prop line is removed: CanvasTopChrome no longer takes a surface (no switcher). Every assertion is unchanged.'],
    ['frontend/src/components/creation-canvas/chrome/canvasTopChromeOneRow.test.tsx', 0, 'The surface="knowledge" prop line is removed: CanvasTopChrome no longer takes a surface (no switcher). Every assertion is unchanged.'],
    ['frontend/src/components/creation-canvas/chrome/canvasTopChromeWorldTools.test.tsx', 0, 'The surface="knowledge" prop line is removed: CanvasTopChrome no longer takes a surface (no switcher). Every assertion is unchanged.'],
    ['qa-e2e/tests/canvas-offline-acceptance.spec.ts', 0, '?surface=graph asserts the flat board by its surface-tools-world button instead of a selected Board tab.'],
    ['frontend/src/components/creation-canvas/regions/canvasRegions.test.tsx', 0, "The header case asserts CanvasTopChrome is handed no prove and no surface (expect(props).not.toHaveProperty) instead of expect(props.prove).toBe(handlers.prove): Prove it moved from the stage toolbar into the Ideas panel's bar (CanvasIdeasSurface's contribution), and the header has no surface switcher. Earlier AE-G105 changes kept."],
    ['qa-e2e/tests/creation-canvas.spec.ts', 0, "Surfaces open from the World's Places (openPlace helper) instead of tabs: the QA-objects case opens Board; the phone case asserts no canvas-surface-strip; the bookmarks case asserts surface-tools-world for ?surface=graph and agent-world-surface for the World; the narrow-World case keeps its WebGL fallback and World assertions but drops the tab keyboard navigation (renamed 'narrow World has a working WebGL fallback'); the website case reopens the app by its kiosk title from the Places. Earlier AE-G105 changes kept."],
  ].map(([file, cases, changed]) => ({
    file,
    cases,
    changed,
    reason: "Only the World (user, 2026-12-16): the surface switcher strip is deleted; every surface is an object in the World, opened in the ONE ObjectPanel over the still-visible world, so tests stop driving or asserting the switcher.",
    approvedBy: APPROVED_BY,
  })),
  // SEC-G017: mayRunBuiltinTool fails closed for a mutating tool with no role.
  ...[
    ['api/src/application/llm/builtinToolAuthority.test.ts', 'c47ff0f99af71f00fb121358af297588e58b2394', "The role-less mutating-tool expectation flips from true to false (line 28); two `regression:` cases are appended (mutating + undefined/null role refused, read-only + no role allowed, developer allowed). Security review L4: that case is renamed to 'never gates a read, and refuses a role-less (agent/server) caller every mutating tool' (it described the old behaviour, leaving a role-less caller to its run) and its tasks.create/undefined assertion, a pure duplicate of the regression case below it, becomes projects.create/null."],
    ['api/src/application/llm/builtinMcpService.test.ts', 'dc530c732ad3b1cca6c3c7531820e44e27be7446', 'Every callBuiltinTool call to a mutating tool (projects.create, tasks.create, tasks.update, tasks.archive_many, chats.link_ticket, attachments.write) gains `role: TenantRole.DEVELOPER`; no expectation changes. Security review L2: `role` is now a required argument (`TenantRole | null`), so every read-only call that omitted it (creative.compose, projects.list, tasks.list, tasks.get, agents.list, registered_agents.list, attachments.read, the unknown-tool call) gains `role: null`; no expectation changes.'],
    ['api/src/application/llm/builtinToolIds.test.ts', 'a2c45e4b75e5ec1f55820a9d086d0f9678e3f747', 'The tasks.delete, tasks.create and tickets.from_delta calls gain `role: TenantRole.DEVELOPER` (plus the TenantRole import); no expectation changes. Security review L2: the read-only chats.list_tickets call gains `role: null` because `role` is now a required argument; no expectation changes.'],
    ['api/src/application/llm/builtinMcpService.reportedCatch.test.ts', 'd6bd72515d024b00d30abd69b3eff3f803c8ca90', 'Security review L2: both read-only manager.policy calls gain `role: null` because `role` is now a required callBuiltinTool argument (`TenantRole | null`); no expectation changes.'],
    ['api/src/application/llm/mcpGateway.role.test.ts', 'c590696a3524177830dcac6c53879d0c20e4731c', "Security review L3: 'leaves a role-less (machine/agent) caller the whole catalog' becomes 'offers a role-less (machine/agent) caller only the read-only tools' (roleFilterBuiltinTools(null|undefined) now drops tools needing write approval, so the list agrees with the dispatch gate); a `regression:` case and the mayRunBuiltinTool import are added. Security review round 2 (L3): the separate null-role branch in roleFilterBuiltinTools is deleted so the list uses the dispatch predicate; one more `regression:` case pins list == dispatch for a role-less caller; existing cases unchanged."],
    ['api/src/application/llm/builtinMcpService.specsImport.test.ts', '9c8014e306d4618316d5c0bf46387c5e22886d7e', 'Every specs.import call gains `role: TenantRole.DEVELOPER` (plus the TenantRole import); no expectation changes.'],
    ['api/src/application/llm/strategyStatusTools.test.ts', '5840c501475639c369964df2929f4e2e8e0174df', 'The `call` and `callWithEnv` helpers pass `role: TenantRole.DEVELOPER` (plus the TenantRole import); no expectation changes.'],
  ].map(([file, blob, changed]) => ({
    file,
    blob,
    changed,
    reason: 'SEC-G017: the built-in tool gate fails closed; mutating calls now pass the caller\'s role explicitly',
    approvedBy: APPROVED_BY,
  })),
  // Security review round 2 (2026-12-18): fail closed for a role-less caller / a dead key creator.
  {
    file: 'api/src/application/llm/agentAssignmentToolCatalog.test.ts',
    blob: '70e5f4d25acfb463281c91918a294105ff67ba32',
    changed: "'leaves a role-less (agent/server) caller to its run, as every builtin tool does' becomes 'regression: a role-less (agent/server) caller fails closed on a configurable scope ...': agent_assignments.assign on the workspace scope without a role now rejects (/manager/) and svc.assign is not called (was: assign called). Every other case is unchanged. Then (2026-12-25): one case is added, 'regression: a tool refusal is THE shared Manager role refusal ...'; no existing case is edited.",
    reason: "Security review L2: mayWriteAssignmentScope returned true for an undefined role, contradicting builtinToolAuthority (a role-less caller fails closed). The old case pinned the superseded behaviour. Then: tool refusals now carry the shared role_required code and requiredRole, and the added case pins that.",
    approvedBy: 'planning model',
  },
  // MEM-G117 (2026-12-18): one memory tool contract everywhere. The user decided: no transition aliases, a breaking change.
  {
    file: 'agent-runtime/extensions/memory-lancedb/index.test.ts',
    changed: "The registered tool is `memory_remember` (was `memory_store`) and the live e2e calls use `content` (was `text`) and `key` (was `memoryId`); the registration count, recall, duplicate-detection and forget-then-gone expectations are unchanged. The two prompt-injection fixtures that only quote the old tool name as text are untouched.",
    reason: "MEM-G117 (user decision 2026-12-18): memory_recall, memory_remember and memory_forget take one parameter contract (@seanhogg/builderforce-memory/tool-contract) in every implementation. memory-lancedb renames memory_store to memory_remember, text to content and memoryId to key, with no aliases; the new regression cases are in memory-contract.test.ts.",
    approvedBy: APPROVED_BY,
  },
  // Review fixes (2026-12-18): one context-pack deadline (CONTEXT_PREFETCH_BUDGET_MS) and a direct chatId argument.
  ...[
    ['clients/vscode/src/chat/chatRequestHandler.busy.test.ts', '4eb8a2a7cb9415475191ba019247eb0e162bd7d1', 'The dead `vi.mock("../contextPack/deadline", ...)` line is deleted: that module no longer exists and nothing the handler imports reads it; no case or assertion changes.', 'contextPack/deadline.ts only re-exported CONTEXT_PREFETCH_BUDGET_MS under a second name; the readers use the shared constant, so the mock of the removed module is dead.'],
    ['clients/vscode/src/run/runSetupPorts.deadline.test.ts', 'd8f3e90ed801b50ff391cec25f644b011f37b7e9', 'The 100 ms deadline override moves from the buildContextPack mock (CONTEXT_PACK_DEADLINE_MS) to a partial mock of @builderforce/agent-tools/prefetch (CONTEXT_PREFETCH_BUDGET_MS); every case and assertion is unchanged.', 'runSetupPorts reads CONTEXT_PREFETCH_BUDGET_MS directly now that the CONTEXT_PACK_DEADLINE_MS alias is deleted, so the test overrides the constant it reads.'],
    ['clients/vscode/src/run/runSetupPorts.chatTouched.test.ts', 'c285329e11cc9d59509902768c3c2bf8b3ae70b2', 'The 100 ms deadline override moves from the buildContextPack mock (CONTEXT_PACK_DEADLINE_MS) to a partial mock of @builderforce/agent-tools/prefetch (CONTEXT_PREFETCH_BUDGET_MS); every case and assertion is unchanged.', 'runSetupPorts reads CONTEXT_PREFETCH_BUDGET_MS directly now that the CONTEXT_PACK_DEADLINE_MS alias is deleted, so the test overrides the constant it reads.'],
    ['clients/vscode/src/tools/launchAppTool.test.ts', '2be17724fd14c5a7fa6b05c6cef84bd94396e66f', 'Two `toHaveBeenCalledWith(line)` assertions become `toHaveBeenCalledWith(line, undefined)`: the tool passes its chat id straight through (undefined for a run with no chat) instead of choosing between a one- and a two-argument call.', 'Review finding: the `chatId === undefined ? f(a) : f(a, b)` contortion is removed; the editor command reads an absent chat argument as "no chat given", so behaviour is unchanged.'],
  ].map(([file, blob, changed, reason]) => ({ file, blob, changed, reason, approvedBy: APPROVED_BY })),
  // ONE read-only-shell classifier (2026-12-18): packages/agent-tools/src/readOnlyShell.ts is the single copy; the run-guards and
  // brain-embedded copies are deleted and their tests moved into agent-tools.
  {
    file: 'packages/agent-tools/src/run-guards/progressFinish.test.ts',
    blob: '63af56317f1c0c75db784863d9836af913ac8873',
    changed: "One import line: `isReadOnlyShellCall` comes from `@builderforce/agent-tools` instead of `./readOnlyShell.js`. Every case and assertion is unchanged.",
    reason: 'The run-guards copy of readOnlyShell is deleted (one classifier, in agent-tools), so the test imports the function from where it now lives.',
    approvedBy: APPROVED_BY,
  },
  {
    file: 'packages/run-guards/src/readOnlyShell.test.ts',
    changed: 'Deleted with packages/run-guards/src/readOnlyShell.ts; its cases moved unchanged to packages/agent-tools/src/readOnlyShell.test.ts.',
    reason: 'One read-only-shell classifier: the run-guards copy is gone, its tests now run against the single copy in packages/agent-tools.',
    approvedBy: APPROVED_BY,
  },
  {
    file: 'packages/brain-embedded/src/readOnlyShell.test.ts',
    changed: 'Deleted with packages/brain-embedded/src/readOnlyShell.ts; its cases moved unchanged to packages/agent-tools/src/readOnlyShell.brainEmbedded.test.ts.',
    reason: 'One read-only-shell classifier: the brain-embedded copy is gone, its tests now run against the single copy in packages/agent-tools.',
    approvedBy: APPROVED_BY,
  },
  // HOST-G007 (user decision 2026-12-18): live container preview is gated per execution on the project being PUBLISHED; the global
  // PREVIEW_INGRESS_ENABLED flag is retired. The QA allow-lists stay as an override. New cases: previewPublished.test.ts.
  ...[
    ['api/src/application/runtime/previewIngress.test.ts', '7c7d4a8de69d91d4e2270a72810feec627686a47', 'The executionRolloutTask mock becomes a partial mock of ./previewPublished (previewExecutionRef / executionProjectPublished). A request with no token expects 400 and a non-token path expects 400 (was a flag-dependent 404); a forged token-shaped link expects 401. The task-selection case asserts previewExecutionRef(env, db, 42, share_token) instead of taskIdForRolloutExecution. New cases: published project proxied, unpublished refused with the plain-words reason, regression that PREVIEW_INGRESS_ENABLED=true opens nothing, inert without the binding.', 'With no global flag, a missing token is malformed on every deployment, and the token is verified before any execution lookup; the execution → task resolution now goes through the cached shared resolver.'],
    ['api/src/application/runtime/previewDevServer.test.ts', 'b6bfae4ce32f8e615624a8386b2bb0d693ec0d29', 'Adds a partial mock of ./previewPublished. Cases that turned the flag on now publish the project and pass an executionId; the inert case covers no binding, no execution and an unpublished project; the task case stubs the resolver instead of the db chain; unavailable/mint refusals expect detail = PREVIEW_UNPUBLISHED_MESSAGE. New regression: the flag gives an unpublished run no step and the start op names the reason.', 'PREVIEW_INGRESS_ENABLED is retired; the step, the ops and the mint are allowed per execution by the published gate, and an unpublished refusal now says why.'],
    ['api/src/application/runtime/runtimePreviewTools.test.ts', '8efff55461b37706ce6fbefb8fb6d97e93dcbe2d', 'The callers drop PREVIEW_INGRESS_ENABLED; deps() gains previewAccess (allowed) and projectPublished (true). The scoped-rollout case refuses through the previewAccess dep and asserts its arguments. New cases: an unpublished run of this project, and a project with no run that is unpublished, both tell the agent "Live preview is available once this project is published."; another project\'s refused run does not.', 'The per-execution verdict is injected like the other collaborators, so the gate is tested without a database; agents must be told in plain words that preview waits on publishing.'],
  ].map(([file, blob, changed, reason]) => ({ file, blob, changed, reason, approvedBy: APPROVED_BY })),
  // Review fixes (2026-12-18): SEC-G021 retired proof-console handlers, secret masking in scan-codebase, jsonb stageHistory copy.
  ...[
    ['api/src/application/backend/ingress.test.ts', '0a21267b96fb65978a63c0ee52a0a0f48866858c', 'The `handlers` mock type gains an optional `retired` list. New cases only: the legacy public `queue` and `pilot-report` handlers answer 410 Gone, and a user handler named queue that is signed or reads no proof collection is still served. Every existing case and assertion is unchanged.', 'SEC-G021: loadHandlers partitions the legacy public proof-console handlers into `retired` and the ingress refuses them, so the mock carries that partition.'],
    ['scripts/scan-codebase.test.mjs', '1c8cb1d11298913985ace6f9e483b3c14bd25e99', 'Adds a planted/creds.ts fixture and five regression cases: a punctuated password, a short secret and a SAST (eval) credential line are masked after their first 4 characters, no snippet carries a planted credential, and a non-credential SAST line keeps its full snippet. Adds a code-health describe: planted complexity and timer findings, worker and serial agreement, and coverage with the stage off. Every existing case and assertion is unchanged.', 'Review finding: the 12+-character token mask left `P@ssw0rd!2024xyz` and short secrets readable in findings.json; credential values are now masked whole. Code health (2026-12-30): the user asked for complexity and memory analysis in the full scan.'],
    ['api/src/application/swimlane/SwimlaneCoordinator.singleWriter.test.ts', '7d95f849d47d8f06ad5d4b36af153a285474acf5', 'One new regression case: an already-parsed (jsonb) stageHistory on the caller\'s run keeps its length after expireParkedRun, and the written history still appends park_timeout. Every existing case and assertion is unchanged.', 'Review finding: writeLifecycle pushed onto the array parseJsonArray returns as-is for a jsonb row, mutating the caller\'s run; it now copies first.'],
  ].map(([file, blob, changed, reason]) => ({ file, blob, changed, reason, approvedBy: APPROVED_BY })),
  // MEM-G117 review fixes (2026-12-18): the editor's memory tools run the memory contract's pre-flight instead of dropping parameters.
  {
    file: 'clients/vscode/src/memory/cognition.test.ts',
    blob: '2e9e37d48ad7b6f5402f4433d5a4d518abd99444',
    changed: "'keeps the write project-scoped when the call includes a wider model scope' becomes 'regression: refuses a wider model scope instead of silently writing project-scoped': `scope: \"tenant\"` now expects the `{ ok: false, error: \"memory_remember failed: scope is not supported here: …\" }` envelope and no write (was ok:true and a project-scoped write; `ttl_days: 1` moves to its own case). The wireName, mutating and advertised-keys assertions are unchanged. New `regression:` cases: ttl_days is rejected naming ttlMs; tags / importance / ttlMs are rejected with their reasons; recall_facts rejects topK and k. Every other case is unchanged.",
    reason: "MEM-G117 review M3 (user decision 2026-12-18: one breaking contract, no silent drops): remember_fact / recall_facts silently dropped renamed and unsupported parameters; they now run the contract's memoryArgsError and return its failure text. The old case pinned the silent drop.",
    approvedBy: APPROVED_BY,
  },
  // Pipeline-bench D2 (2026-12-18): the cross-surface tool-set comparison is replaced by catalog-order stability.
  {
    file: 'packages/pipeline-bench/src/consistency.test.ts',
    blob: '1c638fe702517a52b457a4174eb108931c8912f7',
    changed: "One assertion in 'consistencyRules over the shipped data files': `comparedHelpers` must contain `catalogOrderStable` instead of `toolRanker`. The shipped profile must now have zero tool renames across every surface. Synthetic rename detection still runs.",
    reason: "User approved migration of obsolete workforce naming expectations on 2026-12-21. D2 measurement (replay run 50320777803): comparing the advertised tool SET across surfaces gave 48 findings that only reflect catalogs that differ by surface by design (cloud canvas_* vs vscode git/file tools), so no ranker change could close them. toolRanker / catalogOrderHash are now informational; the compared helper is catalogOrderStable (one tool order across a run's turns keeps the vendor prompt cache warm).",
    approvedBy: APPROVED_BY,
  },
  {
    file: 'packages/brain-embedded/src/selectTools.testkit.ts',
    blob: 'faaf5e85d4260470214b7b73e8dbe3d62ad5af43',
    changed: "The `rank: relevantTools` override and `capRequired: true` are removed from the options it passes, its import of the deleted `./selectTools` goes, and `SelectToolsOptions<BrainToolSpec>` loses its now-unused generic; the doc comment says the selector runs the one ranker and the one required-tools rule. Every case in the two suites that use this kit is unchanged.",
    reason: "Pipeline-bench D2: the Brain's ranker moved into agent-run (`policy/tools/toolRanker.ts`) as the ONE ranker, the `rank` seam was deleted, and `capRequired` was deleted (required tools are held to the limit on every surface), so the kit can pass neither.",
    approvedBy: APPROVED_BY,
  },
  {
    file: 'packages/agent-run/test/tools/roleCap.test.ts',
    blob: 'ed0e7cdbffb9b1c79a905ceeab2ecb0ea6753fdb',
    changed: "`capRequired: true` is removed from the `selection` literal in `selectFor`. Every case and assertion is unchanged.",
    reason: "Pipeline-bench D2: the `capRequired` option was deleted; holding required tools to the limit (catalog order) is now the one rule on every surface, so the property no longer exists.",
    approvedBy: APPROVED_BY,
  },
  {
    file: 'packages/agent-run/test/tools/toolVocabulary.test.ts',
    blob: 'e2643dbc6de242be976692482e9ffc1e7df8b916',
    changed: "Pure move from packages/brain-embedded/src/toolVocabulary.test.ts; only the import line changes, from '@builderforce/agent-run' to '../../src/policy/tools/toolVocabulary.js'. Every case is unchanged.",
    reason: "Pipeline-bench D2: this suite was the only user of agent-run's public `expandWithSynonyms` / `synonymsFor` export (its production consumer, the Brain ranker, moved into agent-run), so the export is removed and the suite sits beside the module it tests.",
    approvedBy: APPROVED_BY,
  },
  // Silent-catch fixes (2026-12-18): a catch reports, never swallows.
  {
    file: 'agent-runtime/src/discord/monitor.test.ts',
    blob: '648e4de724f7899bf0b583f3e57abd5aa26747bb',
    changed: "One new case in 'discord reaction notification modes': 'regression: reports a failed message fetch in own mode instead of silently dropping the reaction' — the message fetch rejects, no system event is enqueued, and logger.warn names the failed fetch. Re-bound 2026-12-18 (listeners split): import-only, DiscordReactionListener is imported from ./monitor/reaction-listeners.js instead of ./monitor/listeners.js. Every existing case and assertion is unchanged.",
    reason: "The own-mode reaction handler swallowed a failed message fetch (`.catch(() => null)`) and silently dropped the reaction; it now reports the failure through the listener's logger. The reaction listeners moved to their own module when listeners.ts was split under 400 lines.",
    approvedBy: APPROVED_BY,
  },
  // Places off the menu (user, 2026-12-18: "I want all the places to be added to the 3D world. Remove the places option from the menu"):
  // every place is an object in the world (the six connector docks are their own landmarks), the drawer has no Places tab, list
  // or group switcher, and an opened dock is the ONE object panel. Tests that drove the Places list now reach a place through the
  // world (header search, Design mode, a go-to); tests that pinned the dock exclusion now pin the docks' landmarks.
  ...[
    ["packages/knowledge-graph-view/src/stage/world/hq/hqLayout.test.ts", 'ab56d167fccd684d82995d93c95b38f4742aab34', "Re-bound 2026-12-18 (place registry, WP-0): hqLayout.ts was split by reason to change, so its cases MOVED with their subjects, assertions unchanged: 'sorts places by what they are drawn as…' and 'regression: no row is drawn by both…' to ../placeRegistry.test.ts, 'regression: every object this layer draws…' to ../placeHandle.test.ts, the two board cases to ../board/boardLayout.test.ts, the kiosk arc and screen cases to ../kiosk/kioskLayout.test.ts. This file keeps 'the HQ shell' (unchanged) and gains one case for the HQ caption anchor (hqCaptionAt). Earlier: in 'sorts places by what they are drawn as…', the dock row carries its own landmark (files) and hqPlaceKind of a dock row with landmark ads is null. Since (review fix, 2026-12-18): hqPlaceKind / HqPlaceKind / hqRow are deleted (classifyPlaces is rowsIn per group), so in the moved copies in ../placeRegistry.test.ts and ../placeHandle.test.ts each hqPlaceKind(row) === null / 'kiosk' assertion is re-expressed as the same rows' classifyPlaces lists (empty / the kiosk) and hqRow(rows) as hqRows(rows)[0]; the per-row hqPlaceKind loop in 'no row is drawn by both…' is dropped, its classifyPlaces assertion keeps the same guarantee."],
    ["packages/knowledge-graph-view/src/stage/interaction/affordances.test.ts", 'b7f93b5630d3638b7902c306ccee09909966d540', "Re-bound 2026-12-25 (badge bands by camera distance, M:3020-3021): the declutter case builds its views with viewAt(116 / 57 / 39 mockup metres) instead of the deleted FAR_PX / NEAR_PX px-per-unit constants; every expected value is unchanged. Earlier: Re-bound 2026-12-18 (place registry, WP-0): import-only, kindOfPlace is imported from ../world/placeRegistry (the ONE place-kind lookup) instead of ./affordances. Earlier: one line, kindOfPlace of a dock row (dock:files, landmark files) is 'door' instead of null; every other assertion is unchanged."],
    ["packages/knowledge-graph-view/src/stage/world/landmarks/placeBuilders.test.ts", '2106ee8b564ab65f4957d63df5341f65eba78f5d', "Re-bound 2026-12-18 (one world shape system): import-only, shapeGeometry is imported from ../worldShapes (the world's ONE shape table, moved out of ./parts) instead of ./parts; every case and assertion is unchanged. Earlier re-bind 2026-12-18 (landmarks own their motion, WP-L): the shared landmarks/idleLoop.ts is deleted and each landmark keeps its own motion constants, so 'the idle loops' imports droneHeight/DRONE_IDLE from ./ModelPlinth, orbAt/KNOWLEDGE_IDLE from ./Knowledge and sourcesLit from ./SourcesMast, and composes the cases' IDLE as { ...DRONE_IDLE, ...KNOWLEDGE_IDLE } (same keys and values); every assertion is textually unchanged. Earlier: the registry-list regression adds the six connector-dock kinds (ads, environments, files, miro, outline, social) to the sorted LANDMARK_KINDS list and names them in its title; the one-builder-per-kind cases are unchanged."],
  ].map(([file, blob, changed]) => ({ file, blob, changed, reason: "Places off the menu (2026-12-18): there is ONLY the world, so no menu lists its places; each test follows the way a place is now reached or drawn.", approvedBy: APPROVED_BY })),
  // The place registry (Agent World places refactor WP-0, 2026-12-18): ONE registry classifies every place kind
  // (world/placeRegistry.ts), the handles moved to world/placeHandle.ts, and the HQ-and-lots layer split into one layer per
  // place (hq-room, board, kiosks, website-lots). Tests follow the module or layer that now owns what they assert.
  ...[
    // Include the object-field layer in the exact World rendering order.
    ['packages/knowledge-graph-view/src/stage/world/hq/sharedPlaceHandle.test.ts', 'b6e8b7e3a2341d950455a78349e0e2507dd8ae4a', 'Re-bound 2026-12-31 (the World is the only workspace): The fixture id is renamed from the deleted `canvas:graph`, and a door\'s bar gains Enter (spec §7), which shows only where the host can enter that object (`interiorDoor.test.ts`). Before: Re-bound 2026-12-18 (one lookup, DRY): the hqRows / boardRows wrappers are deleted, so in \'finds the HQ and board rows…\' and \'is keyed by the first…\' hqRows(x)/boardRows(x) → rowsIn(x,\'hq\'|\'board\'); same assertions. Earlier: import-only, sharedPlaceHandle comes from ../placeHandle and the row lookup from ../placeRegistry instead of ./hqLayout.'],
    ['packages/knowledge-graph-view/src/stage/world/landmarks/landmarkSites.test.ts', '98212b3394769424e3ed7fd90d841b50c88a1c92', 'Import-only: busyAnchorIds moved to placeAnchors.'],
    ['packages/knowledge-graph-view/src/stage/world/landmarks/landmarkHandle.test.ts', 'ad7b234062d7fd15bedb1896c05581dda8c695ec', 'Import-only: kindOfPlace comes from ../placeRegistry instead of ../../interaction/affordances. No assertion changes.'],
  ].map(([file, blob, changed, reviewer]) => ({ file, blob, changed, reason: 'Place registry (WP-0, 2026-12-18): one registry, one handle module and one layer per place; each test follows the module or layer that owns what it asserts.', approvedBy: reviewer ?? APPROVED_BY })),
  // Release 50374584738: reconcile the rebased API contracts and the World's independent menu state.
  ...[
    ["api/src/application/backend/serverConversion/detect.fallthrough.test.ts", "3b9d794cfcf0fa86b1fe928a121dc96d0c3abc93", "Exercise guarded /api routes on an explicitly listening app because the auth module is absent (HOST-G015)."],
    ["api/src/application/backend/serverConversion/detect.middleware.test.ts", "02db4ec4714b01fbea3ef666de6738eca98d1c97", "Exercise /api middleware on an explicitly listening app because the auth module is absent (HOST-G015)."],
    ["api/src/application/backend/serverConversion/detect.round5.test.ts", "423a0ccf09d641dc078daf4daa741a878c69031f", "Add listen to the Express fixture with an unresolved auth import to identify the served root (HOST-G015)."],
    ["api/src/application/backend/serverConversion/detect.round6.test.ts", "15c94690fc7e3104fbde243864d21792e408b660", "Exercise mount resolution, registration order and guard matching on convertible /api paths. Re-bound 2026-12-19 (round 7 detect options): the `outcomes` helper passes `{ listed }` instead of a bare Set, as detectServer now takes a DetectOptions object; no assertion changed."],
    ["frontend/src/components/ServerConversionNotice.test.tsx", "11670df94d2d4733d182b5a8fbedfca1b689e43b", "Drive the shared polling scheduler through its async timer and verify exactly one additional view request."],
    ["api/src/application/backend/ingressRequestInput.test.ts", "05b932d66b47586b603c311c1388b18342242d97", "Disable stream prefetch so the fixture records consumer reads."],
    ["api/src/application/backend/serverConversion/agentRun.test.ts", "6a8b55578c36f64714d8407c1c1663283d993e8c", "Assert the specific already-running refusal returned when a conversion job is already active."],
    ["api/src/application/backend/serverConversion/detect.test.ts", "14cd929176e58c9ded705896c0ccd818fc03a772", "Exercise opaque registrations and add listen to the Express fixture with an unresolved auth import (HOST-G015)."],
    ["api/src/application/backend/serverConversion/planChecks.order.test.ts", "a223f660db80a2e93b68b383e8b3c51400efed34", "Constrain the route fixture method to ClassifiedRoute.method."],
    ["api/src/application/backend/serverConversion/planChecks.round7.test.ts", "2fb43b624e1a3371a28e26322dd532d618fcc72f", "Require route-conflict for both colliding routes when their registration order is unknown (HOST-G015)."],
    ["api/src/application/backend/serverConversion/sources.test.ts", "783cfc6c6a9542403893c524ecb1f97d26e4c2f1", "Exercise the total byte limit using files that qualify under the individual file limit."],
    ["api/src/application/incident/incidentLearning.acceptance.test.ts", "0b43f1404101a8ae6616adfd52055d13cb934130", "Normalize missing result entries to an empty array before the existing count and content checks."],
    ["api/src/application/marketing/featureInterest.test.ts", "9b732a10d0a0cbfd5ab7602db0c07a68af1a95a7", "Type the activity recorder mock with the real function signature."],
    ["api/src/application/runOutcomes/verifiedOutcomeLearning.acceptance.test.ts", "ce23bb83eecb214f79ab6776acaf849f6e5e8a91", "Normalize missing result entries to an empty array before the existing count and content checks."],
    ["api/src/application/runtime/cloudAdapterTools.writeScope.test.ts", "b930cb894c14389df4310f280ef0bdf8e0c24450", "Accept the readonly tool schema array in the test helper."],
    ["api/src/application/runtime/cloudAgent/runWritePaths.test.ts", "9989ccaca73e1eeb2c3f6c2dcb4d663ded67c515", "Use an explicitly typed provider fixture for the write-scope assertions. Pass the admission read to the scope resolver, including the missing execution case."],
    ["api/src/infrastructure/database/connection.savepoint.pglite.test.ts", "a5348458d6506872163d54d7f2322896779636e6", "Await the query inside the transaction callback and inspect the PostgreSQL cause code wrapped by Drizzle."],
    ["api/src/presentation/routes/projectKnowledgePacks.portability.test.ts", "04ad79249f43611d3bc06be518a9ac78d1a90347", "Type the known final CRC byte in the intentionally damaged fixture."],
    ["api/src/presentation/routes/projectServerConversionRoutes.test.ts", "ab2ea6885f8003b380cf3b52963b03c5a4c5a787", "Check storage in env.UPLOADS on the launched conversion job."],
  ].map(([file, blob, changed]) => ({ file, blob, changed, reason: 'Repair the CI failures after integrating main on 2026-12-18.', approvedBy: APPROVED_BY })),
];
export const APPROVED = [...APPROVED_PERMANENT, ...APPROVED_THIS_PUSH];
