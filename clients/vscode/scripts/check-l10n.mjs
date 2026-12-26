/**
 * Guard: every string the extension passes to `vscode.l10n.t` is in ALL FIVE bundles of `l10n/`, and the bundles agree
 * with each other. VS Code falls back to the English source text for a key a bundle does not have, so a missing one is
 * invisible: the person reads English and nothing fails. (24 strings had shipped that way: register entry OWN-G051.)
 *
 * Fails on: a used string missing from a bundle; a key one bundle has and another does not; a translation whose
 * `{0}` / `{name}` placeholders are not its key's; an empty translation; a source file that does not parse cleanly.
 * Reports without failing: the calls whose string it could not work out, and the keys nothing it could read uses
 * (those can include the strings of the first list). `--list` prints both in full.
 *
 * How a string is found is `l10nValues.mjs`: literals in any quotes, `const t = vscode.l10n.t`, a function that passes its
 * argument on (`template`, `webviewLabels`), an injected `t`, label tables and imported constants, and the object form.
 * `package.nls*.json` (the manifest's strings) is a different mechanism and is not checked here.
 *
 * Run: `node scripts/check-l10n.mjs` from `clients/vscode` (`check:l10n`; `type-check`, a CI leg, runs it).
 */
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { collectSourceFiles } from "../../../scripts/lib/collectSourceFiles.mjs";
import { createDirLister } from "../../../scripts/lib/dirLister.mjs";
import { isCheckedTsSource, isTestFile, packageRoot, resolveRelativeFile, toPosix } from "../../../scripts/lib/moduleImports.mjs";
import { loadParser } from "../../../scripts/lib/oxcParse.mjs";
import { pathsCandidates, readTsconfig } from "../../../scripts/lib/tsconfigPaths.mjs";
import { workspacePackageDirs } from "../../../scripts/lib/workspacePackages.mjs";
import { createModules } from "./l10nModules.mjs";
import { createEvaluator, unwrap } from "./l10nValues.mjs";

/** The shipped bundles, English first. */
export const BUNDLES = Object.freeze(["bundle.l10n.json", "bundle.l10n.de.json", "bundle.l10n.es.json", "bundle.l10n.fr.json", "bundle.l10n.zh-cn.json"]);

/**
 * The bundle keys one `t(first, …)` can ask for. The object form's key is VS Code's own: `message`, then `/` and the
 * joined comment when there is one.
 */
function keysOf(first, mod, { evaluate, member, elements }) {
  const keys = [];
  let resolved = true;
  const strings = (values) => {
    if (values.length === 0 || values.some((v) => v.type !== "string")) resolved = false;
    return values.filter((v) => v.type === "string").map((v) => v.value);
  };
  const values = evaluate(first, mod);
  if (values.length === 0) resolved = false;
  for (const value of values) {
    if (value.type === "string") keys.push(value.value);
    else if (value.type === "node" && value.node.type === "ObjectExpression") {
      const comments = member([value], "comment");
      const isList = comments.some((c) => c.type === "node" && c.node.type === "ArrayExpression");
      // An array comment is joined in order, which only a literal one shows.
      const parts = comments.length === 0 ? [""] : isList ? [strings(elements(comments)).join("")] : strings(comments);
      for (const message of strings(member([value], "message"))) keys.push(...parts.map((c) => (c ? `${message}/${c}` : message)));
    } else resolved = false;
  }
  return { keys, resolved };
}

/**
 * Every string the checked files localize, and the calls it could not read.
 *
 * @param {Parameters<typeof createModules>[0]} ports
 * @returns {{ calls: number, used: Map<string, string[]>, unresolved: { at: string, text: string }[] }} `used`: key → places.
 */
export function collectL10nStrings(ports) {
  const modules = createModules(ports);
  const evaluator = createEvaluator(modules);
  const label = ports.label ?? ((file) => file);
  const used = new Map();
  const unresolved = [];
  /** The `l10n.t` calls inside functions that only pass a message on: read where those functions are called. */
  const forwarded = new Set();
  let calls = 0;

  for (const file of modules.files) {
    const mod = modules.get(file);
    for (const node of mod.calls) {
      const callee = unwrap(node.callee);
      const at = `${label(file)}:${mod.lineOf(node.start)}`;
      const notRead = () => unresolved.push({ at, node, text: ports.read(file).slice(node.start, node.end).replace(/\s+/g, " ").slice(0, 120) });
      // `labels.map(vscode.l10n.t)`: whoever calls it then is code this check does not read.
      const handedOver = node.arguments.some((a) => (a.name ?? a.property?.name) === "t" && evaluator.evaluate(a, mod).some((v) => v.type === "translate"));
      if (handedOver && !evaluator.evaluate(callee, mod).some((v) => v.type === "node")) notRead();
      if (callee.type === "Identifier" ? modules.comesFromOutside(mod, callee) : !(callee.type === "MemberExpression" && callee.property.name === "t")) continue;
      const targets = evaluator.evaluate(callee, mod).filter(evaluator.translates);
      if (targets.length === 0) continue;
      for (const target of targets) if (target.type === "node") forwarded.add(evaluator.forwardedCall(target));
      calls += 1;
      const { keys, resolved } = node.arguments.length > 0 ? keysOf(node.arguments[0], mod, evaluator) : { keys: [], resolved: false };
      for (const key of keys) used.set(key, [...new Set([...(used.get(key) ?? []), at])]);
      if (!resolved) notRead();
    }
  }
  return { calls, used, unresolved: unresolved.filter(({ node }) => !forwarded.has(node)).map(({ at, text }) => ({ at, text })) };
}

/** The distinct `{0}` / `{name}` placeholders of a message, in one comparable string. */
const placeholders = (text) => [...new Set(text.match(/\{\w+\}/g) ?? [])].sort().join(" ");

/**
 * What is wrong between the strings in use and the bundles.
 *
 * @param {Map<string, string[]>} used
 * @param {Record<string, Record<string, string>>} bundles File name → its keys.
 */
export function compareBundles(used, bundles) {
  const names = Object.keys(bundles);
  const lackedBy = (key) => names.filter((name) => !Object.hasOwn(bundles[name], key));
  const allKeys = new Set(names.flatMap((name) => Object.keys(bundles[name])));
  const missing = [...used].map(([key, at]) => ({ key, at, bundles: lackedBy(key) })).filter((m) => m.bundles.length > 0);
  const uneven = [...allKeys].filter((key) => !used.has(key)).map((key) => ({ key, bundles: lackedBy(key) })).filter((m) => m.bundles.length > 0);
  const entries = names.flatMap((name) => Object.entries(bundles[name]).map(([key, text]) => ({ bundle: name, key, text })));
  const empty = entries.filter(({ text }) => typeof text !== "string" || !text.trim());
  const placeholderMismatch = entries.filter(({ key, text }) => typeof text === "string" && text.trim() && placeholders(key) !== placeholders(text));
  return { missing, uneven, empty, placeholderMismatch, unused: [...allKeys].filter((key) => !used.has(key)) };
}

/**
 * Imports as the extension's own build reads them: relative, then `tsconfig` paths, then a workspace package's source
 * (its `dist`, which the paths of a built package name, holds no constants). Anything from npm is null.
 */
export function createImportResolver(repoRoot, projectDir) {
  const paths = readTsconfig(join(projectDir, "tsconfig.json")).compilerOptions.paths ?? {};
  const packages = workspacePackageDirs(repoRoot);
  const { isFile } = createDirLister();
  const source = (dir, specifier) => {
    const file = resolveRelativeFile(join(dir, "x.ts"), specifier, isFile);
    return file && !file.endsWith(".d.ts") ? file : null;
  };
  const cache = new Map();
  const bare = (specifier) => {
    for (const target of pathsCandidates(paths, projectDir, specifier)) {
      if (target.includes("node_modules")) continue;
      const file = source(dirname(target), target);
      if (file) return file;
    }
    const name = packageRoot(specifier);
    const dir = packages.get(name);
    return dir ? source(join(dir, "src"), `./${specifier.slice(name.length + 1) || "index"}`) : null;
  };
  return (specifier, fromFile) => {
    const key = specifier.startsWith(".") ? `${dirname(fromFile)}\0${specifier}` : specifier;
    if (!cache.has(key)) cache.set(key, specifier.startsWith(".") ? source(dirname(fromFile), specifier) : bare(specifier));
    return cache.get(key);
  };
}

/** A read that parses each file and refuses a partial tree: a call in a broken span would go unseen. */
function strictParser(repoRoot) {
  const parse = loadParser(repoRoot);
  return (file, text) => {
    const parsed = parse(file, text);
    if (parsed.errors.length > 0) throw new Error(`${file}:${parsed.errors[0].line} does not parse: ${parsed.errors[0].message}`);
    return parsed;
  };
}

function main() {
  const project = resolve(dirname(fileURLToPath(import.meta.url)), "..");
  const repoRoot = resolve(project, "../..");
  const listAll = process.argv.includes("--list");
  const texts = new Map();
  const read = (file) => {
    if (!texts.has(file)) texts.set(file, readFileSync(file, "utf8"));
    return texts.get(file);
  };
  const files = collectSourceFiles(join(project, "src"), { match: (name) => isCheckedTsSource(name) && !isTestFile(name), sorted: true });
  const { calls, used, unresolved } = collectL10nStrings({
    files, read, parse: strictParser(repoRoot), resolveImport: createImportResolver(repoRoot, project),
    label: (file) => toPosix(relative(project, file)),
  });
  const bundles = Object.fromEntries(BUNDLES.map((name) => {
    const file = join(project, "l10n", name);
    return [name, existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {}];
  }));
  const { missing, uneven, empty, placeholderMismatch, unused } = compareBundles(used, bundles);
  const short = (names) => names.map((name) => name.replace(/^bundle\.l10n\.?|\.?json$/g, "") || "en").join(", ");
  const quote = JSON.stringify;

  const failures = [
    ...missing.map((m) => `missing from ${short(m.bundles)}: ${quote(m.key)}\n      ${m.at.join("\n      ")}`),
    ...uneven.map((m) => `not in every bundle, missing from ${short(m.bundles)}: ${quote(m.key)}`),
    ...empty.map((e) => `no translation in ${short([e.bundle])}: ${quote(e.key)}`),
    ...placeholderMismatch.map((e) => `placeholders differ in ${short([e.bundle])}: ${quote(e.key)} -> ${quote(e.text)}`),
  ];
  const summary = `${files.length} files, ${calls} l10n.t calls, ${used.size} strings; missing: ${missing.length}; `
    + `keys not in every bundle: ${uneven.length}; empty: ${empty.length}; placeholder mismatches: ${placeholderMismatch.length}; `
    + `calls not resolved: ${unresolved.length}; bundle keys no resolved call uses: ${unused.length}`;
  for (const u of unresolved) console.log(`  not resolved  ${u.at}  ${u.text}`);
  if (listAll) for (const key of unused) console.log(`  not used  ${quote(key)}`);
  if (failures.length === 0) {
    console.log(`check-l10n: ok - ${summary}`);
    return;
  }
  console.error(`check-l10n: FAIL - ${summary}\n`);
  for (const failure of failures) console.error(`  ${failure}`);
  console.error("\nFix: add the string to ALL FIVE files in clients/vscode/l10n/, with a real translation in each and the same placeholders.");
  process.exit(1);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) main();
