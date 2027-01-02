/**
 * The guards `npm test` runs before vitest, as [reporting name, script, ...args].
 * Paths are relative to this file. Run by `../scripts/run-checks.mjs`, which owns
 * the concurrency and the exit contract.
 *
 * This is the ONLY list — `npm test` calls the runner rather than restating the
 * chain, so adding a guard is one line here.
 */
export default [
  // Repo-level rather than api's own: the source-only package graph spans every
  // toolchain in the repository, and this is the gate every change goes through.
  // The guard derives its own repo root, so the cwd it runs from does not matter.
  ['check:source-package-graph', '../../scripts/check-source-package-graph.mjs'],
  // Its rule modules (scripts/lib/sourceGraph*.mjs), each on a repo of a few files. Plain node:test.
  ['check:source-graph-rules', '../../scripts/lib/sourceGraphRules.test.mjs'],
  // Its rule 10 (a wrangler bundle resolves through its project's paths), pinned. Plain node:test.
  ['check:wrangler-bundles-rule', '../../scripts/lib/wranglerBundles.test.mjs'],
  // The .NET runtime bundle mirror's rules (lockfile version, keys, manifest-last, hash check), pinned. Plain node:test.
  ['check:dotnet-runtime-bundle', '../../scripts/lib/dotnetRuntimeBundle.test.mjs'],
  // One tool side-effect classifier: no second TOOL_SIDE_EFFECT / isMutatingTool / evaluatePolicyGate outside packages/agent-tools.
  ['check:single-tool-classifier', '../../scripts/check-single-tool-classifier.mjs'],
  // One model-ref grammar: `tenant_model:` / `project_evermind:` are spelled only in packages/model-artifact
  // (docs/specs/own-model.md §2). Its rules' own test runs next to it (plain node:test).
  ['check:own-model-ref', '../../scripts/check-own-model-ref.mjs'],
  ['check:own-model-ref-rules', '../../scripts/lib/ownModelRef.test.mjs'],
  // Also repo-level: a package nobody depends on directly is held at one version by
  // an `overrides` entry per project, and the version itself lives in exactly one
  // file. Without this, the number is copied into a manifest per project and the
  // projects that carry the package transitively — with no entry at all — are
  // invisible. See scripts/pinnedDependencies.mjs.
  ['check:pinned-deps', '../../scripts/check-pinned-deps.mjs'],
  ['check:pinned-deps-rules', '../../scripts/pinnedDependencies.test.mjs'],
  // Also repo-level: ONE pnpm workspace at the repo root — one lockfile, settings only at the root, every project a
  // member, local packages by `workspace:*`. The rules' own test and the shared workspace reader's run next to it.
  ['check:single-workspace', '../../scripts/check-single-workspace.mjs'],
  ['check:single-workspace-rules', '../../scripts/check-single-workspace.test.mjs'],
  ['check:workspace-packages', '../../scripts/lib/workspacePackages.test.mjs'],
  ['check:linked-packages', '../../scripts/linkedPackages.test.mjs'],
  // What scripts/ensure-linked-builds.mjs calls a current dist, whose source it counts as an input of one, and the lock its
  // builds take. Its own runs: checks.ci.manifest.mjs.
  ['check:linked-build-stamp', '../../scripts/lib/linkedBuildStamp.test.mjs'],
  ['check:linked-build-sources', '../../scripts/lib/linkedBuildSources.test.mjs'],
  ['check:cross-process-lock', '../../scripts/lib/crossProcessLock.test.mjs'],
  ['check:pnpm-lockfile', '../../scripts/lib/pnpmLockfile.test.mjs'],
  ['check:pre-push-install', '../../scripts/lib/prePushInstall.test.mjs'],
  // Also repo-level (docs/done/2026-11.md, typed entity ids archive §8): every UUID check and whole-string integer id parse goes through
  // packages/local-first/src/entityId.ts; the non-id sites and the api's §7 UUID sweep are in
  // scripts/entity-id-parsing.allowlist.mjs. Its matcher's own test runs next to it (plain node:test).
  ['check:entity-id-parsing', '../../scripts/check-entity-id-parsing.mjs'],
  ['check:entity-id-parsing-scan', '../../scripts/lib/entityIdParsing.test.mjs'],
  // Also repo-level (PRD 41 §D0): measured decides, predicted advises — nothing under
  // packages/agent-tools/src/run-delta/{engine,rules,verdict} may reach predict/, by any import chain.
  // Its rule's own test runs next to it (plain node:test).
  ['check:run-delta-layers', '../../scripts/check-run-delta-layers.mjs'],
  ['check:run-delta-layers-rule', '../../scripts/lib/runDeltaLayers.test.mjs'],
  // The shared ratchet (baseline file + adjudications) the api and frontend ratchet guards both import.
  ['check:ratchet', '../../scripts/lib/ratchet.test.mjs'],
  // The ONE oxc parse helper every AST guard reads through (an unparseable file throws, never walks as empty) and the
  // ESTree shapes those guards depend on. Plain node:test.
  ['check:oxc-parse-rule', '../../scripts/lib/oxcParse.test.mjs'],
  // The import scanner (scripts/lib/moduleImports.mjs) behind check:source-package-graph, check:run-delta-layers and
  // check:one-execution. Plain node:test.
  ['check:module-imports-rule', '../../scripts/lib/moduleImports.test.mjs'],
  // The repo walkers' shared pieces: the skip list (also run by the frontend's own guards, in the separate
  // Verify frontend job) and the git-listed file walk check:duplicate-implementations and the publish guards use.
  ['check:skip-dirs-rule', '../../scripts/lib/skipDirs.test.mjs'],
  ['check:repo-files-rule', '../../scripts/lib/repoFiles.test.mjs'],
  // Also repo-level: docs/roadmap/ is data. Ids unique and prefixed by program, dependencies real and acyclic, `blocked`
  // names a blocker, the execution order cites real ids, every gap-register line is addressable.
  ['check:roadmap-entries', '../../scripts/check-roadmap-entries.mjs'],
  // Also repo-level: `packages/bfi-web` is a VENDORED wasm-pack build (PRD 34 §4). This
  // holds its bytes to the commit + hashes in its SOURCE.json — no Rust needed — so a
  // hand-edited or half-replaced engine fails here instead of in a browser.
  ['check:bfi-web-vendored', '../../scripts/vendor-bfi-web.mjs', '--check'],
  // Its native twin: `packages/bfi-node` (the addon the editor's extension host runs),
  // each platform's binary held to the commit it was built from.
  ['check:bfi-node-vendored', '../../scripts/vendor-bfi-node.mjs', '--check'],
  // The licence notices the vendored engine ships with (the .vsix, the Chrome zip, the agent runtime, the web app), and
  // the LICENSE beside every package.json that declares MIT. The rules' own tests are plain node:test.
  ['check:bfi-notices', '../../scripts/lib/bfiNotices.test.mjs'],
  ['check:bfi-vendoring', '../../scripts/lib/vendoredBuild.test.mjs'],
  ['check:bfi-node-interface', '../../scripts/lib/bfiNodeInterface.test.mjs'],
  ['check:license-files', '../../scripts/check-license-files.mjs'],
  ['check:license-files-rule', '../../scripts/lib/licenseFiles.test.mjs'],
  ['check:pinned-texts', '../../scripts/lib/pinnedTexts.test.mjs'],
  ['check:native-lint-configs', '../../scripts/lib/nativeLintConfigs.test.mjs'],
  ['check:bundled-packages', '../../scripts/lib/bundledPackages.test.mjs'],
  ['check:package-notices', '../../scripts/lib/packageNotices.test.mjs'],
  ['check:bundle-notices', '../../scripts/lib/bundleNotices.test.mjs'],
  ['check:web-notices', '../../scripts/lib/webpackInputs.test.mjs'],
  ['check:left-out-parts', '../../scripts/lib/leftOutParts.test.mjs'],
  ['check:rollup-inputs', '../../scripts/lib/rollupInputs.test.mjs'],
  ['check:native-addon-format','../../scripts/lib/nativeAddonFormat.test.mjs'],
  ['check:schema', 'check-schema-drift.mjs'],
  // Type-checks, passes every stubbed test, and fails on EVERY execution against a real
  // Postgres: an ON CONFLICT on a partial unique index that omits the predicate. That
  // is how every VSIX chat send broke. Lexical, so it runs before anything builds.
  ['check:conflict-targets', 'check-conflict-targets.mjs'],
  ['check:db-access', 'check-db-access.mjs'],
  ['check:sites-worker-graph', 'check-sites-worker-graph.mjs'],
  ['check:gateway-worker-graph', 'check-gateway-worker-graph.mjs'],
  ['check:migrations', 'check-migrations.mjs'],
  ['check:swept-tables', 'check-swept-tables.mjs'],
  ['check:usage-counts', 'check-usage-counts.mjs'],
  ['check:signature-duplication', 'check-signature-duplication.mjs'],
  // Zero-cost-platform spec 0.3/0.5: the duplication and anti-pattern signals (scripts/code-signals.json) ratchet down, never up.
  // The counting's own test runs next to it (plain node:test).
  ['check:code-signals', 'check-code-signals.mjs'],
  ['check:code-signals-scan', 'lib/codeSignals.test.mjs'],
  // Spec 0.1/0.5: production lines and god files of each named scope (scripts/code-size.baseline.json) never rise. Scopes
  // only: the whole-repository total is too slow for a guard. Also holds the combined `lineBudgets` ceilings (zero-cost platform: 100,000). It re-runs itself under tsx (agent-runtime's install).
  ['check:code-size', '../../scripts/measure-code-size.mjs', '--check', '--scopes'],
  ['check:rerun-with-tsx', '../../scripts/lib/rerunWithTsx.test.mjs'],
  // Zero-cost-platform §3.2: a Durable Object accepts WebSockets hibernatably (HibernatingRoom), never with a raw
  // `.accept()` that pins it in memory. The rule's own test runs next to it (plain node:test).
  ['check:do-accept', 'check-do-accept.mjs'],
  ['check:do-accept-rule', 'lib/doAccept.test.mjs'],
  // THE migration listing (runner, sequence guard, drift guard, adoption scan, bootstrap ledger) and its apply order. Plain node:test.
  ['check:migration-files', 'lib/migrationFiles.test.mjs'],
  ['check:bootstrap-ddl', 'lib/bootstrapDdl.test.mjs'],
  ['check:migration-foreign-keys', 'lib/migrationForeignKeys.test.mjs'],
  ['check:strip-comments', '../../scripts/lib/stripComments.test.mjs'],
  ['check:shape-lint', 'check-shape-lint.mjs'],
  ['check:tenant-column', 'check-tenant-column.mjs'],
  ['check:polymorphic-fk', 'check-polymorphic-fk.mjs'],
  ['check:domain-boundary', 'check-domain-boundary.mjs'],
  // Two at-rest credential chains, one owner each. Using the wrong one does not
  // throw — it derives a different key and the row will not open — so it is a guard.
  ['check:credential-secret', 'check-credential-secret.mjs'],
  ['check:domain-root-table', 'check-domain-root-table.mjs'],
  ['check:model-coverage', 'check-model-coverage.mjs'],
  ['check:table-adoption', 'check-table-adoption.mjs'],
  ['check:layering', 'check-layering.mjs'],
  ['check:application-layering', 'check-application-layering.mjs'],
  // ONE wire format, declared twice on purpose (agent-runtime takes no runtime
  // dependency on the Worker package). This fails the build the moment the two
  // hand-written declarations disagree.
  ['check:api-contract-mirror', 'check-api-contract-mirror.mjs'],
  ['check:project-ownership', 'check-project-ownership.mjs'],
  ['check:tenant-scope', 'check-tenant-scope.mjs'],
  // Its rules' own test (tenant-owned tables, global tables, the violation matcher). Plain node:test.
  ['check:tenant-scope-rule', 'lib/tenantScopeRules.test.mjs'],
  ['check:execution-landing', 'check-execution-landing.mjs'],
  // tool_audit_events is inserted ONLY through insertToolAudit, which redacts args/result first.
  ['check:tool-audit-writes', 'check-tool-audit-writes.mjs'],
  ['check:source', 'check-source-text.mjs'],
  // Repo-level: ONE silent-catch guard scans every package's source tree against
  // the shared baseline in scripts/silent-catches.baseline.txt. api's chain runs
  // the full sweep; frontend's runs only its own tree for fast local feedback.
  ['check:silent-catches', '../../scripts/check-silent-catches.mjs'],
  // Its rules' own test: the `error-logging:` marker (a real reason, never a placeholder) and the checked-response
  // fallbacks. Plain node:test.
  ['check:silent-catches-rule', '../../scripts/lib/silentCatchRules.test.mjs'],
  // Repo-level (PRD 35 §3.3 / §5.1): guards for the one-agent-one-kernel program.
  // check:one-execution runs ENFORCED, with an empty allowlist: it fails on any import of
  // `runAgentLoop` outside the one agent, on any reach into agent-run's `policy/*`, and on a
  // second driver inside agent-run. check:tests-unchanged ENFORCES §5.1: a pre-existing oracle file (chosen by path, never
  // by commit subject) changed since the base, and every test brought along into packages/agent-run (against its source as it was
  // before the program), may differ only by imports unless scripts/tests-unchanged.approved.mjs
  // lists the change; a new skip marker or a lower case count fails. The `guards` CI leg
  // unshallows the clone first, because the originals are read from git history.
  ['check:one-execution', '../../scripts/check-one-execution.mjs', '--enforce'],
  ['check:tests-unchanged', '../../scripts/check-tests-unchanged.mjs'],
  // check:duplicate-implementations (AE-G090) and check:scan-codebase are SLOW: they live in checks.ci.manifest.mjs
  // (`npm run check:ci`, the CI `guards (slow)` leg); the pre-push hook runs the duplicate gate itself.
  // The guard's own test: which paths it holds to section 5.1 (scripts/lib/oracleScope.mjs). Plain node:test, run with node.
  ['check:tests-unchanged-scope', '../../scripts/lib/oracleScope.test.mjs'],
  // The publish guard's built-output import scan (scripts/lib/distImports.mjs). Plain node:test.
  ['check:publishable-deps-scan', '../../scripts/lib/distImports.test.mjs'],
  // The rules of the agent CLI's install guard (scripts/check-installable-tarball.mjs, run in agent-release.yml). Plain node:test.
  ['check:installable-tarball-rules', '../../scripts/lib/installableTarball.test.mjs'],
  ['check:built-imports-rule', '../../scripts/lib/builtImports.test.mjs'],
  // Per-file ratchet over raw `c.req.json` reads; parseBody (requestBody.ts) is the
  // one validated read. Seeded 2026-09-06; the counts can only fall.
  ['check:unvalidated-bodies', 'check-unvalidated-bodies.mjs'],
  ['check:dispatch-budget', 'check-dispatch-budget.mjs'],
  ['check:pinned-defects', 'check-pinned-defects.mjs'],
  ['check:prompt-tools', 'check-prompt-tool-names.mjs'],
  ['check:canvas-tools', 'check-canvas-tool-contract.mjs'],
  // The generated container bundles are produced by install/CI/deploy (`npm run gen:container`), never committed:
  // every output is gitignored and prepare / deploy:worker run the generators. Plain node:test.
  ['check:generated-container-outputs', 'generatedContainerOutputs.test.mjs'],
  ['check:trigger-palette', 'check-trigger-palette-parity.mjs'],
  ['check:no-burnrate-runtime', 'check-no-burnrate-runtime.mjs'],
  ['check:burnrate-policy', 'check-burnrate-cutover-policy.mjs'],
  ['check:burnrate-parity', 'check-burnrate-parity.mjs'],
  ['audit:burnrate-cutover', 'audit-burnrate-cutover.mjs', '--validate-only'],
  ['audit:burnrate-tenancy', 'audit-burnrate-tenancy.mjs', '--validate-only'],
];

export { fileRules, checkFileRules } from './fileRules.mjs';
