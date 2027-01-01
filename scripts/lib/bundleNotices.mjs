/**
 * Writes THIRD_PARTY_NOTICES beside a set of esbuild bundles: ONE collector per shipped artefact, whose `plugin` goes into
 * every build of it. What was bundled comes from the metafiles, never from a list; `packageNotices.mjs` makes the text.
 *
 * Not seen: code a package copied into its own sources, and what a package pre-bundled without a source map. A package
 * without one stops the build until someone read what is in it (`unmappedPackages.mjs`).
 */
import { appendFileSync, existsSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { bundleContents, packagePath } from './bundledPackages.mjs';
import { fileInputs } from './bundleInputs.mjs';
import { REVIEWED_SOURCES, UNREAD_SOURCES } from './noticeChoices.mjs';
import { nestedNotices } from './nestedNotices.mjs';
import { ownContents } from './ownPackages.mjs';
import { UNMAPPED, undecidedParts, unmappedProblems } from './unmappedPackages.mjs';
import { containedNotices, isOwnPackage, packageNotice, renderNotices } from './packageNotices.mjs';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
export const NOTICES_FILE = 'THIRD_PARTY_NOTICES';

/** The files in packages/ that the root notice lists as ported (`- agent-loop/src/reasoning.ts (in part)`), from the repo root. */
export const portedFiles = (notice) => [...notice.matchAll(/^- (\S+)/gm)].map(([, file]) => `packages/${file}`);

/** A built file of a linked package: without a source map only the package can say what is inside. */
const PREBUILT = /[\\/]dist[\\/].*\.[cm]?js$/;

/**
 * A source of a linked package's map as a file: itself, or its package's manifest when that package is installed without
 * its sources. `null`: neither. `undefined`: a private part of a package that is listed (UNREAD_SOURCES).
 */
function sourceOnDisk(source) {
  if (existsSync(source)) return source;
  const owner = packagePath(source);
  if (owner && existsSync(join(owner.dir, 'package.json'))) return join(owner.dir, 'package.json');
  return owner && UNREAD_SOURCES.some(({ folder }) => folder && owner.name.startsWith(folder)) ? undefined : null;
}

/** The bundled files that belong to this repository, as real paths: also the sources its own built packages were made of. */
function workspaceFiles(metafiles, workingDir, repoRoot) {
  const files = new Set();
  const outputs = {};
  const lost = new Set();
  const opaque = new Set();
  const inDependency = (path) => path.replaceAll('\\', '/').includes('/node_modules/');
  for (const metafile of metafiles) {
    for (const { inputs } of Object.values(metafile.outputs)) {
      for (const input of Object.keys(inputs)) {
        const file = realpathSync(resolve(workingDir, input));
        if (inDependency(file) || files.has(file)) continue;
        files.add(file);
        // A linked package's dist (packages/brain-ui) is a bundle itself: its map names what went into it.
        if (!existsSync(`${file}.map`)) {
          if (PREBUILT.test(file)) opaque.add(packageRoot(file));
          continue;
        }
        const sources = (JSON.parse(readFileSync(`${file}.map`, 'utf8')).sources ?? []).map((source) => resolve(dirname(file), source));
        const found = sources.map(sourceOnDisk);
        const unknown = new Map(sources.filter((source, at) => found[at] === null && inDependency(source)).map((source) => [packagePath(source)?.name, source]));
        for (const source of unknown.values()) lost.add(`${relative(repoRoot, file)} contains ${source}, which is not installed, so its licence was not found`);
        outputs[file] = { inputs: Object.fromEntries(found.filter(Boolean).map((source) => [source, { bytesInOutput: 1 }])) };
      }
    }
  }
  const inner = Object.values(outputs).flatMap(({ inputs }) => Object.keys(inputs));
  for (const source of inner) if (!inDependency(source)) files.add(source);
  return { files: [...files], built: { outputs }, lost: [...lost], opaque: [...opaque].map((dir) => dir.replaceAll('\\', '/')) };
}

/** Whether `<package>: <source>` is known to be the package's own: webpack put its name first, or a person read it (UNREAD_SOURCES). */
function isPackagesOwn(entry) {
  const at = entry.indexOf(': ');
  const [owner, source] = [entry.slice(0, at), entry.slice(at + 2)];
  if (source.startsWith(`webpack://${owner}/`)) return true;
  return UNREAD_SOURCES.some(({ name, prefix }) => name === owner && source.startsWith(prefix) && !source.slice(prefix.length).includes('../'));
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
 * @param {string[]} [options.ownNamespaces]  The namespaces of our own esbuild plugins that make modules (`fileInputs`).
 * @param {string} [options.repoRoot]
 * @param {object[]} [options.unread]  The packages without a source map that someone read (UNMAPPED). It covers this repository's installs.
 */
export function bundleNotices({ product, workingDir = process.cwd(), elsewhere = {}, ownNamespaces = [], repoRoot = REPO_ROOT, unread = resolve(repoRoot) === REPO_ROOT ? UNMAPPED : null }) {
  const metafiles = [];
  const folders = new Set();
  const extra = { notices: [], problems: [], separate: [] };

  function text() {
    const inputs = metafiles.map((metafile) => fileInputs(metafile, workingDir, ownNamespaces));
    const outputs = inputs.flatMap(({ metafile }) => Object.values(metafile.outputs));
    const { files, built, lost, opaque } = workspaceFiles(inputs.map(({ metafile }) => metafile), workingDir, repoRoot);
    const { installs, absent, unmapped, unmappedFiles, unrecognised } = bundleContents({ outputs: { ...outputs, ...built.outputs } }, workingDir, REVIEWED_SOURCES);
    // Shared scripts resolve to the repository itself. Its notice is matched by ported file below.
    const workspaceRoot = realpathSync(repoRoot);
    const roots = new Set(files.map(packageRoot).filter((dir) => dir !== null && dir !== workspaceRoot && existsSync(join(dir, NOTICES_FILE))).map((dir) => dir.replaceAll('\\', '/')));
    const unnamed = unrecognised.filter((source) => !isPackagesOwn(source));
    const results = [...new Set([...installs.keys(), ...roots, ...opaque, ...folders])].map((dir) => {
      const { name } = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
      const result = packageNotice(dir);
      if (result.notice !== null || !isOwnPackage(name) || Object.hasOwn(elsewhere, name)) return result;
      return { notice: null, inner: ownContents(dir, { unmapped: opaque.includes(dir) ? [...unmapped, name] : unmapped, unrecognised: unnamed }) };
    });
    const inner = results.flatMap((result) => result.inner ?? []);
    const named = results.flatMap(({ notice }) => notice ?? []);
    const contained = containedNotices([...named, ...inner.flatMap((part) => part.notices)], { without: (unread ?? []).filter((entry) => entry.noContainedParts).flatMap(({ packages }) => packages) });
    const containedNames = new Set(contained.notices.map(({ name }) => name));
    const nested = nestedNotices(outputs.flatMap((output) => Object.keys(output.inputs)).map((input) => realpathSync(resolve(workingDir, input))));
    const problems = [
      ...inputs.flatMap((read) => read.problems), ...extra.problems, ...contained.problems, ...nested.problems, ...lost,
      ...results.flatMap((result) => result.problems ?? []), ...inner.flatMap((part) => part.problems),
      ...(unread ? unmappedProblems(unmappedFiles, unread) : []),
      ...unnamed.map((source) => `${source} names no package: read what it is, then add it to UNREAD_SOURCES in scripts/lib/noticeChoices.mjs`),
      ...[...absent].filter(([name]) => !containedNames.has(name)).map(([name, parent]) => `${name} is inside ${parent} but not installed, so its licence was not found`),
    ];
    if (problems.length > 0) throw new Error(`Third-party notices of ${product}:\n  ${[...new Set(problems)].sort().join('\n  ')}`);

    const separate = named.filter(({ name }) => Object.hasOwn(elsewhere, name)).map(({ name }) => `\n${name}: its notices are in ${elsewhere[name]}.`);
    const notices = [...extra.notices, ...inner.flatMap((part) => part.notices), ...contained.notices, ...nested.notices, ...named.filter(({ name }) => !Object.hasOwn(elsewhere, name))];
    const rootNotice = readFileSync(join(repoRoot, NOTICES_FILE), 'utf8').replaceAll('\r\n', '\n').trim();
    const ported = new Set(portedFiles(rootNotice));
    if (files.some((file) => ported.has(relative(repoRoot, file).replaceAll('\\', '/')))) {
      notices.push({ name: 'Code ported from OpenClaw', version: null, url: 'https://github.com/openclaw/openclaw', remarks: [], texts: [rootNotice] });
    }
    const intro = `Third-party notices\n===================\n\n${product} contains the software below. Each part keeps its own copyright notice and licence, reproduced here in\nfull. Our own licence is in LICENSE.${[...new Set([...separate, ...extra.separate])].sort().join('')}`;
    return { text: renderNotices(intro, notices), count: notices.length, names: notices.map(({ name }) => name), unmapped: unmapped.filter((name) => !isOwnPackage(name)), undecided: undecidedParts(unmappedFiles) };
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
    /** A part that is no package, whose notices the artefact ships as `file`, copied from `source`: that text must name it. */
    addElsewhere({ name, file, source }) {
      if (!readFileSync(source, 'utf8').includes(name)) extra.problems.push(`${relative(repoRoot, source)} does not name ${name}`);
      extra.separate.push(`\n${name}: its notices are in ${file}.`);
    },
    /** Instead of `write`, for a bundle that ships no notices file: throws when it would need one. */
    expectNone() {
      const { names } = text();
      if (names.length > 0) throw new Error(`${product} ships no notices file, and it now contains ${[...new Set(names)].sort().join(', ')}: write one beside it (\`write\`), or keep them out`);
      console.log(`[notices] ${product}: nothing third-party in it`);
    },
    /** After the last build. Throws, naming every package, when a licence is missing or undecided. */
    write(file, { inlineJavaScript = false } = {}) {
      const start = performance.now();
      const result = text();
      if (inlineJavaScript) {
        // The preview serves a single module. Include our licence alongside the collected notices.
        // Prefix every JS line, even after a Unicode separator. A notice can contain a block-comment terminator.
        const licence = readFileSync(join(repoRoot, 'LICENSE'), 'utf8');
        const lines = `LICENSE\n${licence}\n${result.text}`.split(/\r\n|[\r\n\u2028\u2029]/u);
        appendFileSync(file, `\n${lines.map((line) => `// | ${line}`).join('\n')}\n`);
      } else {
        writeFileSync(file, result.text);
      }
      console.log(`[notices] ${product}: ${result.count} notices, ${(Buffer.byteLength(result.text) / 1024).toFixed(0)} KiB, ${(performance.now() - start).toFixed(0)} ms → ${file}`);
      if (result.unmapped.length > 0) console.log(`[notices] ${product}: nothing but a person can look into these, they have files without a usable source map:\n  ${result.unmapped.join(', ')}`);
      if (result.undecided.length > 0) console.log(`[notices] ${product}: nobody decided on the licence of these parts yet:\n  ${result.undecided.join('\n  ')}`);
    },
  };
}
