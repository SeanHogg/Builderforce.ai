/**
 * Launcher for the extension-host suite: downloads a real VS Code (cached under
 * `.vscode-test/`), installs THIS extension into it, and runs `index.ts` inside it.
 *
 * Deliberately NOT part of `pnpm test`: the first run downloads ~150 MB, so the unit
 * suite stays offline and instant while this is the pre-package gate
 * (`pnpm test:integration`).
 */

import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { execFile } from 'node:child_process';
import { lookup } from 'node:dns/promises';
import { networkInterfaces, tmpdir } from 'node:os';
import { promisify } from 'node:util';
import { downloadAndUnzipVSCode, resolveCliPathFromVSCodeExecutablePath, runTests } from '@vscode/test-electron';
import { runNetworkDenialScenario, NetworkDenialViolation, type OfflineWorkIdentity, type OfflineWorkState } from '../../../packages/local-first/src/networkDenialScenario.js';
import { startFakeSyncServer } from '../../../packages/local-first/src/acceptance/fakeSyncServer.js';
import type { ChatTicketLinkValue } from '../../../packages/local-first/src/records.js';
import { startVsixOfflineGateway } from './offlineGateway.js';
import { preparePerfInstall } from './perfInstall.js';
import { generatePerfTree } from '../src/diagnostics/perfWorkspaceTree.js';

const exec = promisify(execFile);
const EXTENSION_ID = 'builderforce.builderforce-ai';
const INSTALL_TIMEOUT_MS = 20 * 60_000;

/** Waits between attempts to resolve VS Code; one fewer than the attempts made. */
const RESOLVE_BACKOFF_MS = [10_000, 30_000, 60_000];

/** An install folder `.vscode-test/vscode-<platform>-<x.y.z>` (not `user-data/`, `extensions/`). */
const INSTALL_DIR = /^vscode-[a-z0-9-]+-\d+\.\d+/;

/**
 * Resolve and download VS Code, retrying transient network failures.
 *
 * The launcher's first network call asks `update.code.visualstudio.com` which stable
 * version satisfies `engines.vscode`. That lookup is NOT retried by the library and
 * only falls back to an already-cached install — so on a fresh CI runner one dropped
 * connection (`connect ETIMEDOUT`) failed the whole release before a single test ran.
 * The library retries the archive download itself; this covers the lookup too. With a
 * cached install present (see the release workflow's cache step) an unreachable update
 * service resolves to that install instead of throwing, so no retry is spent.
 */
async function resolveVSCode(extensionDevelopmentPath: string, cachePath: string): Promise<string> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await downloadAndUnzipVSCode({ extensionDevelopmentPath, cachePath, timeout: 60_000 });
    } catch (err) {
      const wait = RESOLVE_BACKOFF_MS[attempt];
      if (wait === undefined) throw err;
      console.warn(`resolving VS Code failed (attempt ${attempt + 1}); retrying in ${wait / 1000}s:`, err);
      await new Promise((resolve) => setTimeout(resolve, wait));
    }
  }
}

/**
 * Delete every cached install except the one about to run. Each new stable release
 * lands in a new folder, so without this `.vscode-test/` (and the CI cache built from
 * it) grows by ~320 MB per VS Code release forever.
 */
async function pruneStaleInstalls(cachePath: string, vscodeExecutablePath: string): Promise<void> {
  const inUse = path.relative(cachePath, vscodeExecutablePath).split(path.sep)[0];
  const entries = await fs.readdir(cachePath).catch((): string[] => []);
  await Promise.all(
    entries
      .filter((entry) => INSTALL_DIR.test(entry) && entry !== inUse)
      .map((entry) => fs.rm(path.join(cachePath, entry), { recursive: true, force: true })),
  );
}

/**
 * Strip the Electron/VS Code variables the SURROUNDING editor exports.
 *
 * The common way to run this is a terminal inside VS Code, and a VS Code integrated
 * terminal (or an extension-host child process) exports `ELECTRON_RUN_AS_NODE=1`. The
 * downloaded `Code.exe` inherits it, starts as plain Node instead of Electron, and
 * rejects every flag it is handed — `Code.exe: bad option: --extensionTestsPath`,
 * exit 9 — which reads like a broken launcher rather than a leaked variable. The
 * `VSCODE_*` handles (IPC pipe, PID, NLS config) belong to the outer instance too and
 * confuse the inner one, so they go with it.
 */
function cleanElectronEnv(): void {
  // Mutating THIS process's env is what actually works: the launcher spawns
  // `Code.exe` with `process.env` as the base and merges `extensionTestsEnv` on top,
  // so a key deleted from a copy is still inherited from the original.
  delete process.env.ELECTRON_RUN_AS_NODE;
  for (const key of Object.keys(process.env)) {
    if (key.startsWith('VSCODE_')) delete process.env[key];
  }
}

function option(name: string): string | undefined {
  const at = process.argv.indexOf(name);
  if (at === -1) return undefined;
  const value = process.argv[at + 1];
  if (!value || value.startsWith('--')) throw new Error(`${name} requires a value`);
  return value;
}

async function assertIsolatedNetwork(): Promise<void> {
  if (process.platform !== 'linux' || Object.values(networkInterfaces()).flat().some((entry) => entry && !entry.internal)) {
    throw new Error('packaged denial requires a Linux network namespace with loopback only');
  }
  for (const name of ['builderforce.ai', 'api.builderforce.ai']) {
    const addresses = await lookup(name, { all: true });
    if (addresses.length === 0 || addresses.some((entry) => entry.address !== '127.0.0.1')) {
      throw new Error(`packaged denial requires ${name} to resolve only to 127.0.0.1`);
    }
  }
}

async function windowsCliScript(executable: string): Promise<string> {
  const folder = path.dirname(executable);
  const entries = await fs.readdir(folder, { withFileTypes: true });
  for (const root of [folder, ...entries.filter((entry) => entry.isDirectory()).map((entry) => path.join(folder, entry.name))]) {
    const script = path.join(root, 'resources', 'app', 'out', 'cli.js');
    if (await fs.stat(script).then((stat) => stat.isFile(), () => false)) return script;
  }
  throw new Error('could not locate the CLI script inside the VS Code archive');
}

/** The workspace of the performance gate: the 2026-12-13 crash workspace in miniature (~40k dependency files, ~2k sources, no git). */
const PERF_WORKSPACE = { sourceFiles: 2_000, depFilesPerFolder: 3_600, git: false } as const;

/**
 * The measured performance gate (`perfBaseline.scenario.ts`): generates the large non-git workspace, opens it in a VS Code that has
 * the extension (the dev build, or the installed VSIX), and runs the scenario inside its host. A run over budget rejects with the
 * table of measured vs budget, which fails the release job before the VSIX is published. The perf host has its own clean
 * profile and an independent driver, so the smoke driver's activation dependencies never preload the product.
 */
async function runPerfScenario(opts: {
  vscodeExecutablePath: string;
  productPath: string;
  extensionTestsPath: string;
  dev?: boolean;
}): Promise<void> {
  const profile = await fs.mkdtemp(path.join(tmpdir(), 'bf-perf-host-'));
  const workspace = path.join(profile, 'workspace');
  try {
    await fs.mkdir(workspace);
    const install = await preparePerfInstall(profile, opts.productPath, path.join(__dirname, 'perfActivationProbe.cjs'), opts.dev === true);
    const tree = await generatePerfTree(workspace, PERF_WORKSPACE);
    console.log(`perf workspace: ${tree.totalFiles} files (${tree.sources.length} sources, the rest dependency folders) at ${workspace}`);
    await runTests({
      vscodeExecutablePath: opts.vscodeExecutablePath,
      extensionDevelopmentPath: install.driver,
      extensionTestsPath: opts.extensionTestsPath,
      launchArgs: [workspace, `--extensions-dir=${install.extensions}`, `--user-data-dir=${path.join(profile, 'user-data')}`,
        '--password-store=basic', '--disable-gpu', '--disable-workspace-trust'],
      extensionTestsEnv: { BF_PACKAGED_VSIX_ROOT: install.extensions, BF_PERF_SCENARIO: '1', BF_PERF_BASELINE: path.resolve(__dirname, '../perf-baseline.json'), BF_PERF_PROFILE: process.env.BF_PERF_PROFILE },
    });
  } finally {
    await fs.rm(profile, { force: true, recursive: true, maxRetries: 6 });
  }
}

async function runPackaged(vscodeExecutablePath: string, extensionTestsPath: string, vsix: string, offline: boolean, inject: boolean, perfOnly: boolean): Promise<void> {
  if (offline) await assertIsolatedNetwork();
  const profile = await fs.mkdtemp(path.join(tmpdir(), 'bf-vsix-integration-'));
  const development = path.join(profile, 'driver');
  const extensions = path.join(profile, 'extensions');
  const userData = path.join(profile, 'user-data');
  const workspace = path.join(profile, 'workspace');
  const phaseOutput = path.join(profile, 'out.json');
  const debugPortFile = path.join(userData, 'DevToolsActivePort');
  const args = [`--extensions-dir=${extensions}`, `--user-data-dir=${userData}`];
  try {
    await Promise.all([fs.mkdir(development), fs.mkdir(extensions), fs.mkdir(workspace)]);
    await fs.writeFile(path.join(development, 'package.json'), JSON.stringify({
      name: 'offline-acceptance-driver', publisher: 'builderforce-test', version: '1.0.0',
      engines: { vscode: '^1.101.0' }, extensionDependencies: [EXTENSION_ID],
      main: './suite.cjs', activationEvents: ['onStartupFinished'],
    }));
    await fs.copyFile(extensionTestsPath, path.join(development, 'suite.cjs'));
    const install = [...args, '--install-extension', path.resolve(vsix), '--force'];
    const cli = resolveCliPathFromVSCodeExecutablePath(vscodeExecutablePath);
    // VS Code's Windows CLI is a cmd wrapper. Use Electron's bundled Node and cli.js directly.
    if (process.platform === 'win32') {
      const cliJs = await windowsCliScript(vscodeExecutablePath);
      await exec(vscodeExecutablePath, [cliJs, ...install], {
        env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
        timeout: INSTALL_TIMEOUT_MS,
      });
    } else {
      await exec(cli, install, { timeout: INSTALL_TIMEOUT_MS });
    }

    const launch = async (phase?: 'act' | 'read' | 'grant' | 'composer' | 'world', ticketId?: string): Promise<void> => {
      const launchArgs = [
        ...(phase ? [workspace, '--password-store=basic'] : []),
        ...(phase === 'world' ? ['--locale=en', '--remote-debugging-port=0', '--remote-debugging-address=127.0.0.1'] : []), ...args, '--disable-gpu', '--disable-workspace-trust',
      ];
      const extensionTestsEnv = {
        BF_PACKAGED_VSIX_ROOT: extensions,
        BF_VSIX_OFFLINE_PHASE: phase === 'world' ? undefined : phase,
        BF_VSIX_WORLD_SCRIPT: phase === 'world' ? path.resolve(__dirname, '../../../qa-e2e/src/packagedWorld.mjs') : undefined,
        BF_VSIX_OFFLINE_RESULT: phase ? phaseOutput : undefined,
        BF_VSIX_OFFLINE_TICKET: ticketId,
        BF_VSIX_OFFLINE_INJECT: inject && phase === 'act' ? '1' : undefined,
        BF_VSIX_DEBUG_PORT_FILE: phase === 'world' || phase === 'grant' || phase === 'composer' ? debugPortFile : undefined,
      };
      if (phase === 'grant' || phase === 'composer') {
        // A window launched with --extensionTestsPath deliberately refuses consent dialogs.
        await exec(vscodeExecutablePath, [
          ...launchArgs, `--extensionDevelopmentPath=${development}`,
          '--skip-welcome', '--skip-release-notes', '--disable-updates', '--disable-telemetry',
          '--locale=en', '--remote-debugging-port=0', '--remote-debugging-address=127.0.0.1',
          ...(process.platform === 'linux' ? ['--no-sandbox', '--disable-dev-shm-usage'] : []),
        ], { env: { ...process.env, ...extensionTestsEnv }, timeout: 240_000, maxBuffer: 8 * 1024 * 1024 });
        return;
      }
      await runTests({ vscodeExecutablePath, extensionDevelopmentPath: development, extensionTestsPath, launchArgs, extensionTestsEnv });
    };
    // The performance gate runs against the INSTALLED VSIX, after the composer verification (or alone with `--perf-only`).
    const perf = async (): Promise<void> => {
      const packages = (await fs.readdir(extensions, { withFileTypes: true })).filter(entry =>
        entry.isDirectory() && entry.name.startsWith(EXTENSION_ID + '-'));
      if (packages.length !== 1) throw new Error(`Expected one installed ${EXTENSION_ID}, found ${packages.length}`);
      await runPerfScenario({ vscodeExecutablePath, productPath: path.join(extensions, packages[0]!.name), extensionTestsPath });
    };
    if (process.argv.includes('--world-only')) {
      await launch('world');
      return;
    }
    if (perfOnly && !offline) {
      await perf();
      return;
    }
    if (!offline) {
      await launch();
      await fs.mkdir(path.join(userData, 'User'), { recursive: true });
      await fs.writeFile(path.join(userData, 'User', 'settings.json'), JSON.stringify({
        'window.dialogStyle': 'custom',
        // The test connects to the actual launcher. Keep its browser hand-off inside this disposable profile.
        'workbench.externalBrowser': process.platform === 'win32' ? path.join(process.env.SystemRoot!, 'System32', 'where.exe') : '/usr/bin/true',
      }));
      await launch('composer');
      const result = JSON.parse(await fs.readFile(phaseOutput, 'utf8')) as { verified?: boolean; error?: string };
      if (!result.verified) throw new Error(result.error ?? 'Packaged composer verification did not finish');
      await perf();
      return;
    }
    const fake = await startFakeSyncServer([80, 443]);
    try {
      let output: { work: OfflineWorkState; attempted: number };
      let identity: OfflineWorkIdentity;
      const runPhase = async (phase: 'act' | 'read' | 'grant', ticketId?: string): Promise<OfflineWorkState> => {
        await fs.rm(phaseOutput, { force: true });
        await launch(phase, ticketId);
        const result = JSON.parse(await fs.readFile(phaseOutput, 'utf8')) as typeof output | { error: string };
        if ('error' in result) throw new Error(result.error);
        output = result;
        return output.work;
      };
      try {
        await runNetworkDenialScenario({
          host: 'vsix',
          async boot() {},
          async act() { return identity = await runPhase('act'); },
          async restart() { await runPhase('read', identity.ticketId); },
          async read() { return output.work; },
          async account() { return { attempted: output.attempted }; },
          async observed() { return fake.observed(); },
          async grant(work) {
            const gateway = await startVsixOfflineGateway(fake.baseUrl);
            try {
              const settings = path.join(userData, 'User');
              await fs.mkdir(settings, { recursive: true });
              await fs.writeFile(path.join(settings, 'settings.json'), JSON.stringify({
                'builderforce.baseUrl': gateway.baseUrl,
                'builderforce.webUrl': gateway.baseUrl,
                'builderforce.platform.synchronize': false,
                'builderforce.platform.connectedFeatures': false,
                'builderforce.platform.gatewayInference': false,
                'telemetry.telemetryLevel': 'off',
                'window.dialogStyle': 'custom',
              }));
              await runPhase('grant', work.ticketId);
              if (!gateway.authenticated()) throw new Error('the VSIX did not exchange a device code for a tenant session');
              const pushed = fake.batches().flatMap((batch) => batch.events);
              if (!pushed.some((event) => event.entityType === 'ticket' && event.clientEntityId === work.ticketId)
                || !pushed.some((event) => event.entityType === 'chat' && event.clientEntityId === work.chatId)) {
                throw new Error('the VSIX did not replay the same ticket and chat');
              }
              if (!pushed.some((event) => {
                if (event.entityType !== 'chat-ticket-link') return false;
                const link = event.payload as Partial<ChatTicketLinkValue> | null;
                return link?.ticketClientId === work.ticketId && link.chatClientId === work.chatId;
              })) throw new Error('the VSIX did not replay the same chat-ticket link');
            } catch (error) {
              throw new Error(`VSIX grant failed. Local gateway responses: ${gateway.exchanges().join(', ') || 'none'}`, { cause: error });
            } finally {
              await gateway.close();
            }
          },
        });
        if (inject) throw new Error('the VSIX denial accepted an injected platform request');
        console.log('VSIX kept linked work through restart with zero platform connections and replayed it in one push after granting sync.');
      } catch (error) {
        if (!inject || !(error instanceof NetworkDenialViolation) || error.phase !== 'act'
          || fake.observed().platformConnections === 0) throw error;
        console.log(`VSIX denial caught the injected connection: ${error.evidence}`);
      }
    } finally {
      await fake.close();
    }
  } finally {
    await fs.rm(profile, { force: true, recursive: true, maxRetries: 6 });
  }
}

async function main(): Promise<void> {
  cleanElectronEnv();
  // `out-integration/` sits beside `out/`, so both resolve relative to the extension
  // root — which is what VS Code is handed as `--extensionDevelopmentPath`.
  const extensionDevelopmentPath = path.resolve(__dirname, '..');
  const extensionTestsPath = path.resolve(__dirname, './suite.cjs');
  const cachePath = path.join(extensionDevelopmentPath, '.vscode-test');
  const suppliedExecutable = option('--vscode-executable');
  const vscodeExecutablePath = suppliedExecutable ? path.resolve(suppliedExecutable) : await resolveVSCode(extensionDevelopmentPath, cachePath);
  if (!suppliedExecutable) {
    await pruneStaleInstalls(cachePath, vscodeExecutablePath).catch((err) =>
      console.warn('could not prune stale VS Code installs:', err),
    );
  }
  if (process.argv.includes('--prepare')) {
    console.log(vscodeExecutablePath);
    return;
  }
  const vsix = option('--vsix');
  if (vsix) {
    await runPackaged(vscodeExecutablePath, extensionTestsPath, vsix, process.argv.includes('--offline'), process.argv.includes('--inject'), process.argv.includes('--perf-only'));
    return;
  }
  if (process.argv.includes('--perf-only')) {
    // `pnpm test:perf`: the same scenario against the dev build, with no other suite.
    await runPerfScenario({ vscodeExecutablePath, productPath: extensionDevelopmentPath, extensionTestsPath, dev: true });
    return;
  }
  await runTests({
    vscodeExecutablePath,
    extensionDevelopmentPath,
    extensionTestsPath,
    launchArgs: [
      // No user extensions and a clean profile: the assertions are about OUR
      // contributions, and a stray extension registering a `builderforce.*` command
      // would otherwise fail the "registered but undeclared" check.
      '--disable-extensions',
      '--disable-gpu',
      // A workspace-less window. Nothing here needs a folder, and opening one would
      // make the run depend on whatever is in it.
      '--disable-workspace-trust',
    ],
  });
}

main().catch((err) => {
  console.error('extension-host tests failed:', err);
  process.exit(1);
});
