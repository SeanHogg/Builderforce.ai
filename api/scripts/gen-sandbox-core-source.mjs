#!/usr/bin/env node
/**
 * Generate the inlinable copy of THE run sandbox. The output is gitignored: it is produced
 * by `prepare` (every install), `npm run gen:container` and `deploy:worker`, never committed.
 *
 * `api/container/sandboxCore.mjs` is the one implementation of a run sandbox's
 * primitives (shell, working tree, post-edit checks), and two transports serve it. The
 * Cloudflare Container imports the file directly. The GitHub Actions runner cannot: it is
 * a single file served over HTTP into a bare checkout with no `npm install`, rendered by
 * a Worker that has no filesystem to read the module from at request time. So the module
 * — with the siblings it imports — is baked into the Worker bundle as a
 * string, and the runner inlines it.
 *
 * Never hand-edit the generated file; run this script (after gen-container-shared.mjs).
 *
 *   node scripts/gen-sandbox-core-source.mjs           # write
 */
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const API_ROOT = resolve(HERE, '..');
const CONTAINER = join(API_ROOT, 'container');
/** In dependency order: the core imports its sibling modules. */
const MODULES = ['nodeProcess.mjs', 'toolOutputPolicy.mjs', 'postEditChecks.mjs', 'sandboxJobs.mjs', 'workspaceClient.mjs', 'sandboxGit.mjs', 'sandboxCore.mjs'];
/** The workspace helper is NOT inlined: it is its own process (run as the shell user), so the runner writes it to a file. */
const HELPER = 'workspaceAgent.mjs';
/** The generated modules the helper imports. The runner writes the helper ALONE to a file, so they are inlined into it (see {@link toHelperInline}). */
const HELPER_SIBLINGS = ['toolOutputPolicy.mjs', 'workspaceGlob.mjs'];
const OUT = join(API_ROOT, 'src', 'application', 'runtime', 'generated', 'sandboxCoreSource.ts');
/** Every file this script writes (gitignored). */
export const OUTPUTS = [OUT];

/**
 * One module as the runner needs it: LF line endings (so the artifact does not depend on
 * which machine ran the generator), its import statements removed (the siblings are
 * inlined beside it; the node builtins are collected into {@link builtinImports}), and
 * `export` keywords / export lists stripped — the runner is ONE file, so declarations
 * become top-level bindings there.
 */
function toInline(name, source) {
  const body = source.replace(/\r\n/g, '\n')
    .replace(/^import\s[\s\S]*?\sfrom\s+['"][^'"]+['"];?[ \t]*\n/gm, '')
    .replace(/^export \{[^}]*\};?[ \t]*\n/gm, '')
    .replace(/^export /gm, '');
  return `// ── ${name} ──\n${body.trim()}\n`;
}

/**
 * The helper as the runner writes it: a file of its own with no siblings beside it, so the
 * generated modules it imports (`./toolOutputPolicy.mjs`, `./workspaceGlob.mjs`) are inlined
 * after its `node:` imports and the relative import lines dropped. The container image runs
 * the helper unchanged, with those files beside it.
 */
function toHelperInline(helper, siblings) {
  // `[^;]` keeps each match inside ONE import statement (a lazy `[\s\S]` would run on to a later `./` import).
  const body = helper.replace(/^import\s[^;]*?\sfrom\s+['"]\.\/[^'"]+['"];?[ \t]*\n/gm, '');
  const lastImport = [...body.matchAll(/^import\s[^;]*?\sfrom\s+['"][^'"]+['"];?[ \t]*\n/gm)].pop();
  const at = lastImport ? lastImport.index + lastImport[0].length : 0;
  const inlined = HELPER_SIBLINGS.map((name, i) => toInline(name, siblings[i])).join('\n');
  return `${body.slice(0, at)}${inlined}${body.slice(at)}`;
}

/** Every `node:` builtin the modules import, merged per specifier, as import lines. */
function builtinImports(sources) {
  const bySpecifier = new Map();
  for (const source of sources) {
    for (const m of source.replace(/\r\n/g, '\n').matchAll(/^import\s*\{([^}]*)\}\s*from\s*['"](node:[^'"]+)['"];?/gm)) {
      const names = bySpecifier.get(m[2]) ?? new Set();
      for (const n of m[1].split(',').map((s) => s.trim()).filter(Boolean)) names.add(n);
      bySpecifier.set(m[2], names);
    }
  }
  return [...bySpecifier.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([spec, names]) => `import { ${[...names].sort().join(', ')} } from '${spec}';`)
    .join('\n');
}

function render(sources, helper) {
  const imports = builtinImports(sources);
  const inline = MODULES.map((name, i) => toInline(name, sources[i])).join('\n');
  return `/**
 * GENERATED FILE — do not edit by hand.
 *
 * The inlinable form of \`api/container/sandboxCore.mjs\` (with \`toolOutputPolicy.mjs\`,
 * \`postEditChecks.mjs\` and \`sandboxJobs.mjs\`), baked into the Worker bundle so \`githubActionsRunner.ts\`
 * can emit it inside the single-file runner script it serves. \`SANDBOX_CORE_IMPORTS\`
 * is the node builtins the code needs, which the runner places at its top.
 *
 * Gitignored: produced by \`npm run gen:container\` (run from \`prepare\` and \`deploy:worker\`),
 * never committed. Regenerate with \`node scripts/gen-sandbox-core-source.mjs\` (from \`api/\`),
 * AFTER \`gen-container-shared.mjs\` (it reads that script's output).
 */

export const SANDBOX_CORE_IMPORTS = ${JSON.stringify(imports)};

export const SANDBOX_CORE_INLINE = ${JSON.stringify(inline)};

/** \`workspaceAgent.mjs\` with its generated siblings inlined: the runner writes it to a file and the server spawns it as the shell user. */
export const WORKSPACE_AGENT_SOURCE = ${JSON.stringify(helper)};
`;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const sources = await Promise.all(MODULES.map((m) => readFile(join(CONTAINER, m), 'utf8')));
  const helperSiblings = await Promise.all(HELPER_SIBLINGS.map((m) => readFile(join(CONTAINER, m), 'utf8')));
  const helperSource = toHelperInline((await readFile(join(CONTAINER, HELPER), 'utf8')).replace(/\r\n/g, '\n'), helperSiblings);
  await mkdir(dirname(OUT), { recursive: true });
  await writeFile(OUT, render(sources, helperSource));
  console.log(`[gen-sandbox-core-source] wrote ${OUT}`);
}
