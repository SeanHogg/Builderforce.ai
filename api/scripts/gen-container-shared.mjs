#!/usr/bin/env node
/**
 * Generate the shared TypeScript modules the Cloudflare Container sandbox imports —
 * the same pattern as `gen-agent-loop-bundle.mjs`. The outputs are gitignored: they are
 * produced by `prepare` (every install), `npm run gen:container` and `deploy:worker`,
 * never committed.
 *
 * The container is plain Node ESM with no build step (its Dockerfile copies `.mjs`
 * files), so it cannot import a source-only package. Rather than hand-copy the logic
 * (which is how the container came to return the HEAD of a command's output while its
 * capture buffer kept the TAIL), the module below is compiled from its ONE source into
 * a dependency-free `.mjs` beside `server.mjs`. Every tool definition (the `read_file`
 * window, the `edit_file` core, `repo_map`) runs in the Worker's engine now, so the
 * sandbox needs only the output cuts for what its shell prints:
 *
 *   • `container/toolOutputPolicy.mjs` ← `packages/tool-output-policy` (PRD C7: caps,
 *     head+tail cuts, the shell/test summarizer, JSON projection, read_file windows);
 *   • `container/workspaceGlob.mjs` ← `packages/code` `walk/glob.ts` + `walk/skipDirs.ts` and `packages/agent-tools` `workspaceList.ts` (the
 *     workspace agent's `list` walk: the glob matcher, the directory ignore policy and the walk itself
 *     (`walkWorkspace`), so the container lists exactly what the editor, the on-prem agent and the Worker list);
 *
 * Never hand-edit a generated file; each header carries a hash of the source it was built from.
 *
 *   node scripts/gen-container-shared.mjs           # write (needs `typescript`)
 */
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const API_ROOT = resolve(HERE, '..');
const REPO_ROOT = resolve(API_ROOT, '..');
const HASH_TAG = '@source-sha256';

/** Each bundle: its source files in dependency order and the names it exports. */
const BUNDLES = [
  {
    out: join(API_ROOT, 'container', 'nodeProcess.mjs'),
    srcDir: join(REPO_ROOT, 'packages', 'agent-tools', 'src'),
    files: ['node-process.ts'],
    exports: ['killTree', 'treeSpawnOptions'],
  },
  {
    out: join(API_ROOT, 'container', 'toolOutputPolicy.mjs'),
    srcDir: join(REPO_ROOT, 'packages', 'tool-output-policy', 'src'),
    files: ['caps.ts', 'textCut.ts', 'shellSummary.ts', 'jsonProjection.ts', 'readFileWindow.ts', 'policy.ts', 'modelPolicy.ts'],
    exports: [
      'DEFAULT_COMMAND_TIMEOUT_MS', 'BACKGROUND_JOB_LIMIT_ERROR', 'createBackgroundJobRegistry', 'waitForBackgroundJob',
      'SHELL_CAPTURE_CHARS', 'TOOL_OUTPUT_CAPS', 'toolOutputCap', 'keepTail', 'cutHead', 'cutHeadTail',
      'summarizeShellOutput', 'detectRunner', 'projectJson', 'windowReadFile', 'fitToolText', 'shapeToolResult',
      'modelToolResultPolicy', 'LIST_MAX_FILES', 'LIST_RETURN_MAX', 'READ_MAX_BYTES', 'SEARCH_MAX_MATCHES',
    ],
  },
  {
    // The workspace agent's `list` walk: the glob matcher and the directory ignore policy every host shares.
    out: join(API_ROOT, 'container', 'workspaceGlob.mjs'),
    srcDir: join(REPO_ROOT, 'packages'),
    // `glob.ts` + `skipDirs.ts` are `@builderforce/code/walk`; `workspaceList.ts` (agent-tools) brings `walkWorkspace` (THE breadth-first walk) and `listingResult` / `summarizeDirs` (the big-listing directory summary); its caps come from the sibling policy module.
    files: ['code/src/walk/glob.ts', 'code/src/walk/skipDirs.ts', 'agent-tools/src/workspaceList.ts'],
    imports: "import { LIST_MAX_FILES, LIST_RETURN_MAX } from './toolOutputPolicy.mjs';",
    exports: [
      'matchGlobInScope', 'dirMayContainGlobMatch', 'emptyGlobListingNote', 'normalizeScopeDir', 'toPosixPath',
      'isListedDirName', 'isVcsMetadataName', 'summarizeDirs', 'walkWorkspace', 'listingResult',
    ],
  },
];

/** Every file this script writes (all gitignored). */
export const OUTPUTS = BUNDLES.map((bundle) => bundle.out);

const lf = (text) => text.replace(/\r\n/g, '\n');

async function readSources(bundle) {
  return Promise.all(bundle.files.map(async (file) => [file, lf(await readFile(join(bundle.srcDir, file), 'utf8'))]));
}

function sourceHash(sources) {
  const hash = createHash('sha256');
  for (const [file, text] of sources) hash.update(`${file}\n${text}\n`);
  return hash.digest('hex');
}

/** One module, transpiled and flattened: sibling imports dropped (they are inlined in
 *  this same file) and `export` keywords stripped — the bundle exports its own list. */
function flatten(ts, file, source) {
  const js = ts.transpileModule(source, {
    fileName: file,
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, removeComments: false },
  }).outputText;
  const body = lf(js)
    .replace(/^import\s[^;]*?\sfrom\s+["'](?:\.\/[^"']+|@builderforce\/[^"']+)["'];?[ \t]*\n/gm, '')
    .replace(/^export \{[^}]*\};?[ \t]*\n/gm, '')
    .replace(/^export /gm, '');
  return `// ── ${file} ──\n${body.trim()}\n`;
}

function render(bundle, hash, modules) {
  const rel = bundle.srcDir.slice(REPO_ROOT.length + 1).replace(/\\/g, '/');
  return `/**
 * GENERATED FILE — do not edit by hand.
 *
 * Compiled from \`${rel}\` (${bundle.files.join(', ')}) into one dependency-free ESM
 * module for the Cloudflare Container, which has no build step.
 *
 * Gitignored: produced by \`npm run gen:container\` (run from \`prepare\` and \`deploy:worker\`),
 * never committed. Regenerate with \`node scripts/gen-container-shared.mjs\` (from \`api/\`).
 *
 * ${HASH_TAG} ${hash}
 */
${bundle.imports ? `${bundle.imports}\n` : ''}${modules.join('\n')}
export { ${bundle.exports.join(', ')} };
`;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const ts = (await import('typescript')).default;
  for (const bundle of BUNDLES) {
    const sources = await readSources(bundle);
    const hash = sourceHash(sources);
    await writeFile(bundle.out, render(bundle, hash, sources.map(([file, text]) => flatten(ts, file, text))));
    console.log(`[gen-container-shared] wrote ${bundle.out}`);
  }
}
