import EDIT_RATCHETS from './edit-ratchets.manifest.mjs';

/**
 * The guards `npm test` runs before vitest, as [reporting name, script, ...args].
 * Paths are relative to this file. Run by `../scripts/run-checks.mjs`, which owns
 * the concurrency and the exit contract.
 *
 * This is the ONLY list — `npm test` calls the runner rather than restating the
 * chain, so adding a guard is one line here.
 */
export default [
  // The fast, file-local ratchets, spread from their ONE declaration so this list
  // and the PostToolUse hook can never disagree about what they are.
  ...EDIT_RATCHETS,
  ['check:api-transport', 'check-api-transport.mjs'],
  ['check:architecture', 'check-frontend-architecture.mjs'],
  ['check:use-client-boundaries', 'check-redundant-use-client.mjs'],
  ['check:destinations', 'check-destinations.mjs'],
  ['check:container-queries', 'check-container-queries.mjs'],
  ['check:edge-runtime', 'check-edge-runtime.mjs'],
  ['check:i18n-keys', 'check-i18n-keys.mjs'],
  ['check:route-exports', 'check-route-exports.mjs'],
  ['check:root-routes', 'check-root-routes.mjs'],
  ['check:wordmark', 'check-wordmark.mjs'],
  // The localization heuristic, ONE implementation shared with the edit hook (.claude/hooks/localize-guard.mjs).
  // Baseline: scripts/.hardcoded-strings-baseline.txt, seeded with `node scripts/check-hardcoded-strings.mjs --update`.
  ['check:hardcoded-strings', 'check-hardcoded-strings.mjs'],
  ['check:root-layout-providers', 'check-root-layout-providers.mjs'],
  ['check:declared-deps', 'check-declared-deps.mjs'],
  ['check:methodology', 'check-methodology.mjs'],
  ['check:canvas-glossary', 'check-canvas-glossary.mjs'],
  ['check:canvas-kind-labels', 'check-canvas-kind-labels.mjs'],
  ['check:frontend-layering', 'check-layering.mjs'],
  ['check:root-closure', 'check-root-closure.mjs'],
  // What of the app is in the server's bundle, as that guard reads it: no 3D package may be.
  ['check:server-graph-rule', 'lib/serverGraph.test.mjs'],
  ['check:server-graph-forms', 'lib/moduleText.test.mjs'],
  // It reads text; oxc reads the same modules here and must find the same imports.
  ['check:server-graph-parity', 'lib/serverGraph.parity.test.mjs'],
  ['check:primitives', 'check-primitive-duplication.mjs'],
  // A tab strip or toolbar is an <IconBar>: hand-made ones may only shrink, in the web, the packages and both clients.
  ['check:icon-bar', 'check-icon-bar.mjs'],
  ['check:icon-bar-rule', 'lib/iconBarRule.test.mjs'],
  ['check:collect-source-files', '../../scripts/lib/collectSourceFiles.test.mjs'],
  ['check:tsconfig-paths', '../../scripts/lib/tsconfigPaths.test.mjs'],
  ['check:hardcoded-strings-rule', 'check-hardcoded-strings.test.mjs'],
  ['check:skip-dirs', '../../scripts/lib/skipDirs.test.mjs'],
  ['check:blog-index', 'publish-blog-content.mjs', '--check'],
  // Repo-level: the product names retired in the BuilderForce rebrand stay out of the catalogs and the blog.
  ['check:retired-names', '../../scripts/check-retired-names.mjs'],
  ['check:retired-names-rule', 'lib/retiredNamesRule.test.mjs'],
  // The marketing release gate (docs/specs/reach.md › Design — Marketing claims review process): the tested-wording
  // ratchet on public copy, and the vendor-fact rule on comparison content.
  ['check:public-copy-absolutes', 'check-public-copy-absolutes.mjs'],
  ['check:compare-vendor-facts', 'check-compare-vendor-facts.mjs'],
  // Repo-level: the WebLLM rows of the page engines' catalog are GENERATED from the
  // installed `@mlc-ai/web-llm` (packages/local-inference/src/webllmCatalog.generated.ts).
  // Here rather than in api's manifest because the frontend's install filter takes in
  // brain-embedded (a workspace dependency) and its dependencies, so the library is on disk.
  ['check:webllm-catalog', '../../scripts/gen-webllm-catalog.mjs', '--check'],
  // `--changed`, not a full sweep: four of the six rules run the React Compiler,
  // so all 2,071 files cost ~10 minutes and a single component costs ~17s. The
  // cost here is proportional to the diff, and a change touching no component
  // costs nothing. See scripts/check-react-hooks-ratchet.mjs.
  ['check:react-hooks', 'check-react-hooks-ratchet.mjs', '--changed'],
  // Its baseline merge/prune rules (scripts/lib/reactHooksBaseline.mjs), pinned. Plain node:test.
  ['check:react-hooks-baseline-rule', 'lib/reactHooksBaseline.test.mjs'],
];

export { fileRules, checkFileRules } from './edit-ratchets.manifest.mjs';
