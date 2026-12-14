/**
 * The Mocha entry `@vscode/test-electron` loads INSIDE the extension host.
 *
 * The suites are imported statically rather than globbed off disk, because this file
 * is bundled by esbuild (same as the extension and the harness) — one bundle, no
 * runtime file discovery, and a missing suite is a build error instead of a silently
 * empty run.
 */

import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { strict as assert } from 'node:assert';
import { writeFile } from 'node:fs/promises';
import { relative, isAbsolute } from 'node:path';
import * as vscode from 'vscode';

// This startup entry runs only in the disposable grant window, where VS Code can
// show its authentication consent dialog. The extension-test window refuses dialogs.
export async function activate(): Promise<void> {
  if (!['grant', 'composer'].includes(process.env.BF_VSIX_OFFLINE_PHASE ?? '')) return;
  try {
    await run();
  } catch (error) {
    const result = process.env.BF_VSIX_OFFLINE_RESULT;
    assert.ok(result, 'missing phase result path');
    await writeFile(result, JSON.stringify({ error: error instanceof Error ? error.stack : String(error) }));
  } finally {
    await vscode.commands.executeCommand('workbench.action.quit');
  }
}

export async function run(): Promise<void> {
  const packagedRoot = process.env.BF_PACKAGED_VSIX_ROOT;
  if (packagedRoot) {
    const extension = vscode.extensions.getExtension('builderforce.builderforce-ai');
    assert.ok(extension, 'packaged extension was not installed');
    const location = relative(packagedRoot, extension.extensionPath);
    assert.ok(location && !location.startsWith('..') && !isAbsolute(location), 'extension was loaded outside the installed VSIX directory');
  }
  const worldScript = process.env.BF_VSIX_WORLD_SCRIPT;
  if (packagedRoot && worldScript) {
    const portFile = process.env.BF_VSIX_DEBUG_PORT_FILE;
    assert.ok(portFile);
    await vscode.commands.executeCommand('builderforce.chatView.focus');
    const result = await promisify(execFile)(process.execPath, [worldScript, portFile], {
      timeout: 110_000, env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
    });
    console.info(result.stdout.trim());
    const tabs = vscode.window.tabGroups.all.flatMap(group => group.tabs);
    assert.ok(tabs.some(tab => tab.input instanceof vscode.TabInputWebview && tab.input.viewType.endsWith('builderforce.visualization')),
      'the Visualizer icon must open the extension World editor');
    return;
  }
  // The measured performance gate: runs against the generated large workspace the launcher opened (`runTests.ts`).
  if (process.env.BF_PERF_SCENARIO) {
    await require('./perfBaseline.scenario').runPerfScenario();
    return;
  }
  if (process.env.BF_VSIX_OFFLINE_PHASE === 'composer') {
    await require('./packagedComposer').verifyPackagedComposer();
    await writeFile(process.env.BF_VSIX_OFFLINE_RESULT!, JSON.stringify({ verified: true }));
    return;
  }
  if (process.env.BF_VSIX_OFFLINE_PHASE) {
    await require('./offlineHost').runOfflineHostPhase();
    return;
  }
  const Mocha = require('mocha') as typeof import('mocha');
  const mocha = new Mocha({ ui: 'tdd', color: true, timeout: 20_000 });
  // `suite`/`test` are globals installed by the TDD interface, which only exists once
  // the runner is constructed — hence the deferred require rather than a top import.
  mocha.suite.emit('pre-require', globalThis, 'extension.test', mocha);
  require('./extension.test');
  return new Promise((resolve, reject) => {
    try {
      mocha.run((failures) => {
        if (failures > 0) reject(new Error(`${failures} extension-host test(s) failed`));
        else resolve();
      });
    } catch (err) {
      reject(err instanceof Error ? err : new Error(String(err)));
    }
  });
}
