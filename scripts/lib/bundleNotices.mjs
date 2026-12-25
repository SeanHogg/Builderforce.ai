/**
 * Writes THIRD_PARTY_NOTICES beside a set of esbuild bundles: ONE collector per shipped artefact, whose `plugin` goes into
 * every build of it. What was bundled comes from the metafiles, never from a list; `packageNotices.mjs` makes the text.
 *
 * Not seen: code a package copied into its own sources, and what a package pre-bundled without a source map.
 */
import { existsSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { bundleContents } from './bundledPackages.mjs';
import { containedNotices, packageNotice, renderNotices } from './packageNotices.mjs';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
export const NOTICES_FILE = 'THIRD_PARTY_NOTICES';

/** The files in packages/ that the root notice lists as ported (`- agent-loop/src/reasoning.ts (in part)`), from the repo root. */
export const portedFiles = (notice) => [...notice.matchAll(/^- (\S+)/gm)].map(([, file]) => `packages/${file}`);

/** The bundled files that belong to this repository, as real paths: also the sources its own built packages were made of. */
function workspaceFiles(metafiles, workingDir, repoRoot) {
  const files = new Set();
  const outputs = {};
  const lost = new Set();
  const inDependency = (path) => path.replaceAll('\\', '/').includes('/node_modules/');
  for (const metafile of metafiles) {
    for (const { inputs } of Object.values(metafile.outputs)) {
      for (const [input, { bytesInOutput }] of Object.entries(inputs)) {
        const path = resolve(workingDir, input);
        if (bytesInOutput === 0 || !existsSync(path)) continue;
        const file = realpathSync(path);
        if (inDependency(file) || files.has(file)) continue;
        files.add(file);
        // A linked package's dist (packages/brain-ui) is a bundle itself: its map names what went into it.
        if (!existsSync(`${file}.map`)) continue;
        const sources = (JSON.parse(readFileSync(`${file}.map`, 'utf8')).sources ?? []).map((source) => resolve(dirname(file), source));
        for (const source of sources) if (inDependency(source) && !existsSync(source)) lost.add(`${relative(repoRoot, file)} contains ${source}, which is not installed, so its licence was not found`);
        outputs[file] = { inputs: Object.fromEntries(sources.filter((source) => existsSync(source)).map((source) => [source, { bytesInOutput: 1 }])) };
      }
    }
  }
  const inner = Object.values(outputs).flatMap(({ inputs }) => Object.keys(inputs));
  for (const source of inner) if (!inDependency(source)) files.add(source);
  return { files: [...files], built: { outputs }, lost: [...lost] };
}

/** The nearest directory above `file` with a package.json. */
function packageRoot(file) {
  for (let dir = dirname(file); dirname(dir) !== dir; dir = dirname(dir)) if (existsSync(join(dir, 'package.json'))) return dir;
  return null;
}

/**
 * @param {object} options
 * @param {string} options.product     What the notices are of, for their first line.
 * @param {string} [options.workingDir]  What the metafiles' paths are relative to.
 * @param {Record<string, string>} [options.elsewhere]  Our packages whose notices the artefact ships as another file → that file.
 * @param {string} [options.repoRoot]
 */
export function bundleNotices({ product, workingDir = process.cwd(), elsewhere = {}, repoRoot = REPO_ROOT }) {
  const metafiles = [];
  const folders = new Set();
  const extra = { notices: [], problems: [] };

  function text() {
    const outputs = metafiles.flatMap((metafile) => Object.values(metafile.outputs));
    const { files, built, lost } = workspaceFiles(metafiles, workingDir, repoRoot);
    const { installs, absent, unrecognised } = bundleContents({ outputs: { ...outputs, ...built.outputs } }, workingDir);
    const roots = new Set(files.map(packageRoot).filter((dir) => dir !== null && existsSync(join(dir, NOTICES_FILE))).map((dir) => dir.replaceAll('\\', '/')));
    const results = [...new Set([...installs.keys(), ...roots, ...folders])].map((dir) => packageNotice(dir));
    const named = results.flatMap(({ notice }) => notice ?? []);
    const contained = containedNotices(named);
    const problems = [
      ...extra.problems, ...contained.problems, ...lost, ...results.flatMap((result) => result.problems),
      ...[...absent].map(([name, parent]) => `${name} is inside ${parent} but not installed, so its licence was not found`),
    ];
    if (problems.length > 0) throw new Error(`Third-party notices of ${product}:\n  ${[...new Set(problems)].sort().join('\n  ')}`);

    const separate = named.filter(({ name }) => Object.hasOwn(elsewhere, name)).map(({ name }) => `\n${name}: its notices are in ${elsewhere[name]}.`);
    const notices = [...extra.notices, ...contained.notices, ...named.filter(({ name }) => !Object.hasOwn(elsewhere, name))];
    const rootNotice = readFileSync(join(repoRoot, NOTICES_FILE), 'utf8').replaceAll('\r\n', '\n').trim();
    const ported = new Set(portedFiles(rootNotice));
    if (files.some((file) => ported.has(relative(repoRoot, file).replaceAll('\\', '/')))) {
      notices.push({ name: 'Code ported from OpenClaw', version: null, url: 'https://github.com/openclaw/openclaw', remarks: [], texts: [rootNotice] });
    }
    const intro = `Third-party notices\n===================\n\n${product} contains the software below. Each part keeps its own copyright notice and licence, reproduced here in\nfull. Our own licence is in LICENSE.${[...new Set(separate)].sort().join('')}`;
    return { text: renderNotices(intro, notices), count: notices.length, unrecognised };
  }

  return {
    /** For the `plugins` of every build. */
    plugin: {
      name: 'third-party-notices',
      setup(build) {
        build.initialOptions.metafile = true;
        build.onEnd(({ metafile }) => { if (metafile) metafiles.push(metafile); });
      },
    },
    /** A build that cannot take plugins (`buildSync`). */
    addMetafile: (metafile) => { metafiles.push(metafile); },
    /** A file that was copied, not bundled: the package it is from. */
    addCopied: (file) => { folders.add(packageRoot(realpathSync(file)).replaceAll('\\', '/')); },
    /** Notices of what is no package (`grammarNotices`). */
    add: ({ notices, problems = [] }) => { extra.notices.push(...notices); extra.problems.push(...problems); },
    /** After the last build. Throws, naming every package, when a licence is missing or undecided. */
    write(file) {
      const start = performance.now();
      const result = text();
      writeFileSync(file, result.text);
      console.log(`[notices] ${product}: ${result.count} notices, ${(Buffer.byteLength(result.text) / 1024).toFixed(0)} KiB, ${(performance.now() - start).toFixed(0)} ms → ${file}`);
      // Nothing to look a licence up by: a person has to read these.
      if (result.unrecognised.length > 0) console.warn(`[notices] ${product}: sources that name no package:\n  ${result.unrecognised.join('\n  ')}`);
    },
  };
}
