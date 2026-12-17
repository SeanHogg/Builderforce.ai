import { build } from 'esbuild';
import { join } from 'node:path';
import { writeFileSync } from 'node:fs';
const root = process.argv[2], out = process.argv[3];
const frontendBundle = { absWorkingDir: root, tsconfig: 'frontend/tsconfig.json', bundle: true, write: false,
  nodePaths: [join(root,'frontend/node_modules'), join(root,'clients/vscode/node_modules')], ignoreAnnotations: true, logLevel: 'error' };
const define = { 'import.meta.url': '"http://x/run.js"', 'process.env.NEXT_RUNTIME': '""', 'process.env.NODE_ENV': '"production"', 'process.env': '{}' };
for (const e of ['frontend/src/lib/browserRuntime/codeScan.worker.ts','frontend/src/lib/training/torchPythonExtension.ts','frontend/src/lib/training/checkpointCompletion.worker.ts']) {
  const r = await build({ ...frontendBundle, format: 'esm', entryPoints: [e] }); console.log('esm ok', e, r.outputFiles[0].text.length);
}
const app = await build({ ...frontendBundle, format: 'iife', define, stdin: { resolveDir: root, contents: `
  import { createWorkspaceApplication } from './frontend/src/components/builder/workspaceApplication';
  import { workspaceApplicationActions } from './frontend/src/components/builder/workspaceApplicationActions';
  import { localFileStore, readLocalWorkspace } from './frontend/src/lib/workspace/localFileStore';
  import { saveLocalCheckpoint, readLocalCheckpoint } from './frontend/src/lib/creationCheckpoints';
  import { writeLocalCreationSession, readLocalCreationSession } from './frontend/src/lib/pendingWork';
  import { startRun, RUN_TARGETS } from './frontend/src/lib/runTarget/runTargetRegistry';
  import { callBrowserRuntimeMcp } from './frontend/src/lib/runTarget/runtimeTools/browserRuntimeMcp';
  import { defaultBrowserToolDeps } from './frontend/src/lib/runTarget/runtimeTools/browserRuntimeTools';
  import { peekSharedPreviewRuntime, sharedPreviewRuntimeOwner } from './frontend/src/lib/browserRuntime/previewRuntime';
  import { RUN_TARGET_OWNER } from './frontend/src/lib/runTarget/browserRunTarget';
  import { readLogTail } from './frontend/src/lib/runTarget/runtimeTools/logTail';
  window.x = [createWorkspaceApplication, workspaceApplicationActions, localFileStore, readLocalWorkspace, saveLocalCheckpoint, readLocalCheckpoint,
    writeLocalCreationSession, readLocalCreationSession, startRun, RUN_TARGETS, callBrowserRuntimeMcp, defaultBrowserToolDeps,
    peekSharedPreviewRuntime, sharedPreviewRuntimeOwner, RUN_TARGET_OWNER, readLogTail];
` } });
writeFileSync(join(out, 'app.js'), app.outputFiles[0].text);
const fx = await build({ ...frontendBundle, format: 'iife', entryPoints: ['qa-e2e/fixtures/webcontainer-training.ts'] });
writeFileSync(join(out, 'fixture.js'), fx.outputFiles[0].text);
console.log('iife ok');
