import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";
import { sourcePackageAliases } from "../scripts/sourcePackages.mjs";
import { BFI_EMBEDDER_SOURCE } from "./scripts/bfiEmbedderSource.ts";
import { BFI_EMBEDDER_MODULE } from "./src/agents/knowledge/index/bfiEmbedderModule.ts";

const repoRoot = path.dirname(fileURLToPath(import.meta.url));
/** `packages/` lives one level up — the source-package registry keys off the REPO root. */
const monorepoRoot = path.join(repoRoot, "..");
const isCI = process.env.CI === "true" || process.env.GITHUB_ACTIONS === "true";
const isWindows = process.platform === "win32";
const localWorkers = Math.max(4, Math.min(16, os.cpus().length));
const ciWorkers = isWindows ? 2 : 3;

export default defineConfig({
  resolve: {
    // Keep this ordered: the base `@seanhogg/builderforce-agents/plugin-sdk` alias is a prefix match.
    alias: [
      {
        // agent-tools' node-only export, spelled the way NodeNext source spells it
        // (`src/agents/node-capability-provider.ts` imports `…/node-path.js`).
        // The registry keys on the EXPORTED specifier, which has no `.js`, so this
        // one variant stays hand-written — and it MUST come first, because the
        // registry's anchored `…/node-path` pattern does not match the `.js` form
        // while a prefix alias for the package root would swallow it.
        find: "@builderforce/agent-tools/node-path.js",
        replacement: path.join(monorepoRoot, "packages", "agent-tools", "src", "node-path.ts"),
      },
      {
        // The shared interpreter routing (a POSIX script → bash on Windows), same NodeNext `.js` form.
        find: "@builderforce/agent-tools/node-posix-shell.js",
        replacement: path.join(monorepoRoot, "packages", "agent-tools", "src", "node-posix-shell.ts"),
      },
      {
        // The ONE process-tree kill (`kill-tree` + the shell/exec callers), same NodeNext `.js` form.
        find: "@builderforce/agent-tools/node-process.js",
        replacement: path.join(monorepoRoot, "packages", "agent-tools", "src", "node-process.ts"),
      },
      {
        // The ONE exact/regex `search_code` searcher (`node-capability-provider.ts`), same NodeNext `.js` form.
        find: "@builderforce/agent-tools/node-text-search.js",
        replacement: path.join(monorepoRoot, "packages", "agent-tools", "src", "node-text-search.ts"),
      },
      {
        // Node-only exports importers spell in the NodeNext `.js` form (watcher port, on-prem index layout).
        find: "@builderforce/agent-tools/node-watch-port.js",
        replacement: path.join(monorepoRoot, "packages", "agent-tools", "src", "node-watch-port.ts"),
      },
      {
        find: "@builderforce/agent-tools/node-index-layout.js",
        replacement: path.join(monorepoRoot, "packages", "agent-tools", "src", "node-index-layout.ts"),
      },
      {
        // The second node-only export (the definition index behind find_symbol /
        // file_outline), spelled the same NodeNext way for the same reason.
        find: "@builderforce/agent-tools/node-symbols.js",
        replacement: path.join(monorepoRoot, "packages", "agent-tools", "src", "node-symbols.ts"),
      },
      {
        // Desktop loopback client (repo.semantic probe), same NodeNext `.js` form.
        find: "@builderforce/agent-tools/node-desktop.js",
        replacement: path.join(monorepoRoot, "packages", "agent-tools", "src", "node-desktop.ts"),
      },
      {
        // local_research's Node half (fingerprints + persisted answer cache), same form.
        find: "@builderforce/agent-tools/node-research.js",
        replacement: path.join(monorepoRoot, "packages", "agent-tools", "src", "node-research.ts"),
      },
      {
        // The checkout's git remote (the knowledge root-id rule), same NodeNext `.js` form.
        find: "@builderforce/agent-tools/node-git-remote.js",
        replacement: path.join(monorepoRoot, "packages", "agent-tools", "src", "node-git-remote.ts"),
      },
      {
        // The review's git history port (the `churn` badge), same NodeNext `.js` form.
        find: "@builderforce/agent-tools/node-git-history.js",
        replacement: path.join(monorepoRoot, "packages", "agent-tools", "src", "node-git-history.ts"),
      },
      {
        // The ONE local SQLite loader/opener and the process warning filter (G03), same NodeNext `.js` form.
        find: "@builderforce/agent-tools/node-local-sqlite.js",
        replacement: path.join(monorepoRoot, "packages", "agent-tools", "src", "node-local-sqlite.ts"),
      },
      {
        // The Node knowledge store (G03): the on-prem manifest and the legacy import, same NodeNext `.js` form.
        find: "@builderforce/agent-tools/node-knowledge-store.js",
        replacement: path.join(monorepoRoot, "packages", "agent-tools", "src", "node-knowledge-store.ts"),
      },
      {
        // PreFetch tool detection's Node probe, same NodeNext `.js` form.
        find: "@builderforce/agent-tools/node-prefetch.js",
        replacement: path.join(monorepoRoot, "packages", "agent-tools", "src", "node-prefetch.ts"),
      },
      {
        // The knowledge review composition (`agents/knowledge/onPremKnowledge.ts`), spelled
        // as its NodeNext entry file because the subpath is a directory.
        find: "@builderforce/agent-tools/knowledge/index.js",
        replacement: path.join(monorepoRoot, "packages", "agent-tools", "src", "knowledge", "index.ts"),
      },
      {
        // The shared PreFetch rows and executors (`onprem-prefetch-port.ts`), spelled as
        // their NodeNext entry file because the subpath is a directory.
        find: "@builderforce/agent-tools/prefetch/index.js",
        replacement: path.join(monorepoRoot, "packages", "agent-tools", "src", "prefetch", "index.ts"),
      },
      {
        // The local host knowledge index (`agents/knowledge/index/onPremKnowledgeIndex.ts`),
        // same NodeNext `.js` form.
        find: "@builderforce/agent-tools/knowledge-index.js",
        replacement: path.join(monorepoRoot, "packages", "agent-tools", "src", "knowledge-index.ts"),
      },
      {
        // Document text extraction over the local filesystem (`withFsDocumentText`, used by
        // `agents/knowledge/onPremKnowledge.ts`), same NodeNext `.js` form.
        find: "@builderforce/agent-tools/documents.js",
        replacement: path.join(monorepoRoot, "packages", "agent-tools", "src", "documents.ts"),
      },
      {
        // The A2A transport (`extensions/a2a`: inbound server + a2a_send client), same NodeNext `.js` form.
        find: "@builderforce/agent-tools/a2a.js",
        replacement: path.join(monorepoRoot, "packages", "agent-tools", "src", "a2a.ts"),
      },
      // The embedder the build inlines (tsdown.config.ts), from the same source file.
      { find: BFI_EMBEDDER_MODULE, replacement: BFI_EMBEDDER_SOURCE },
      // Every source-only package under `packages/`, derived from their manifests.
      // These were six hand-written entries and had already fallen behind the
      // registry: `canvas-widget-protocol`, `creation-canvas-contract`,
      // `ide-file-contract` and `ide-templates` were missing, so a test that
      // reached one of them failed to resolve and took its whole file with it.
      // See scripts/sourcePackages.mjs; `check:source-package-graph` holds it.
      ...sourcePackageAliases(monorepoRoot),
      {
        find: "@seanhogg/builderforce-agents/plugin-sdk/account-id",
        replacement: path.join(repoRoot, "src", "plugin-sdk", "account-id.ts"),
      },
      {
        find: "@seanhogg/builderforce-agents/plugin-sdk",
        replacement: path.join(repoRoot, "src", "plugin-sdk", "index.ts"),
      },
    ],
  },
  test: {
    testTimeout: 120_000,
    hookTimeout: isWindows ? 180_000 : 120_000,
    // Many suites rely on `vi.stubEnv(...)` and expect it to be scoped to the test.
    // This is especially important under `pool=vmForks` where env leaks cross-file.
    unstubEnvs: true,
    // Same rationale as unstubEnvs: avoid cross-test pollution under vmForks.
    unstubGlobals: true,
    pool: "forks",
    maxWorkers: isCI ? ciWorkers : localWorkers,
    include: [
      "src/**/*.test.ts",
      "extensions/**/*.test.ts",
      "test/**/*.test.ts",
      "ui/src/ui/views/usage-render-details.test.ts",
    ],
    setupFiles: ["test/setup.ts"],
    exclude: [
      "dist/**",
      "**/node_modules/**",
      "**/vendor/**",
      "dist/Builderforce.app/**",
      "**/*.live.test.ts",
      "**/*.e2e.test.ts",
    ],
    coverage: {
      provider: "v8",
      reporter: ["text", "lcov"],
      // Keep coverage stable without an ever-growing exclude list:
      // only count files actually exercised by the test suite.
      all: false,
      thresholds: {
        lines: 70,
        functions: 70,
        branches: 55,
        statements: 70,
      },
      // Anchor to repo-root `src/` only. Without this, coverage globs can
      // unintentionally match nested `*/src/**` folders (extensions, apps, etc).
      include: ["./src/**/*.ts"],
      exclude: [
        // Never count workspace packages/apps toward core coverage thresholds.
        "extensions/**",
        "apps/**",
        "ui/**",
        "test/**",
        "src/**/*.test.ts",
        // Entrypoints and wiring (covered by CI smoke + manual/e2e flows).
        "src/entry.ts",
        "src/index.ts",
        "src/runtime.ts",
        "src/channel-web.ts",
        "src/extensionAPI.ts",
        "src/logging.ts",
        "src/cli/**",
        "src/commands/**",
        "src/daemon/**",
        "src/hooks/**",
        "src/macos/**",

        // Large integration surfaces; validated via e2e/manual/contract tests.
        "src/acp/**",
        "src/agents/**",
        "src/channels/**",
        "src/gateway/**",
        "src/line/**",
        "src/media-understanding/**",
        "src/node-host/**",
        "src/plugins/**",
        "src/providers/**",

        // Some agent integrations are intentionally validated via manual/e2e runs.
        "src/agents/model-scan.ts",
        "src/agents/pi-embedded-runner.ts",
        "src/agents/sandbox-paths.ts",
        "src/agents/sandbox.ts",
        "src/agents/skills-install.ts",
        "src/agents/pi-tool-definition-adapter.ts",
        "src/agents/tools/discord-actions*.ts",
        "src/agents/tools/slack-actions.ts",

        // Hard-to-unit-test modules; exercised indirectly by integration tests.
        "src/infra/state-migrations.ts",
        "src/infra/skills-remote.ts",
        "src/infra/update-check.ts",
        "src/infra/ports-inspect.ts",
        "src/infra/outbound/outbound-session.ts",
        "src/memory/batch-gemini.ts",

        // Gateway server integration surfaces are intentionally validated via manual/e2e runs.
        "src/gateway/control-ui.ts",
        "src/gateway/server-bridge.ts",
        "src/gateway/server-channels.ts",
        "src/gateway/server-methods/config.ts",
        "src/gateway/server-methods/send.ts",
        "src/gateway/server-methods/skills.ts",
        "src/gateway/server-methods/talk.ts",
        "src/gateway/server-methods/web.ts",
        "src/gateway/server-methods/wizard.ts",

        // Process bridges are hard to unit-test in isolation.
        "src/gateway/call.ts",
        "src/process/tau-rpc.ts",
        "src/process/exec.ts",
        // Interactive UIs/flows are intentionally validated via manual/e2e runs.
        "src/tui/**",
        "src/wizard/**",
        // Channel surfaces are largely integration-tested (or manually validated).
        "src/discord/**",
        "src/imessage/**",
        "src/signal/**",
        "src/slack/**",
        "src/browser/**",
        "src/channels/web/**",
        "src/telegram/index.ts",
        "src/telegram/proxy.ts",
        "src/telegram/webhook-set.ts",
        "src/telegram/**",
        "src/webchat/**",
        "src/gateway/server.ts",
        "src/gateway/client.ts",
        "src/gateway/protocol/**",
        "src/infra/tailscale.ts",
      ],
    },
  },
});
