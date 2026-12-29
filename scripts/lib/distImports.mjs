/**
 * What a BUILT package imports — the pure core of `check-publishable-deps.mjs`.
 *
 * A package's `dist` is what consumers install, so every bare specifier in it must
 * resolve from the package's own `dependencies`/`peerDependencies` (or Node). A
 * private package that was meant to be bundled but leaked as an import
 * (`@webdit/runtime`) installs fine locally through a `file:` link and breaks only
 * for the consumer; this is the check that sees it.
 */
import { builtinModules } from 'node:module';
import { runtimeDeclaredNames } from './declaredDependencies.mjs';
import { packageRoot as packageNameOf } from './moduleNames.mjs';
import { moduleReaches, stringValue, walk } from './oxcParse.mjs';

export { packageNameOf };

const BUILTINS = new Set([...builtinModules, ...builtinModules.map((m) => `node:${m}`)]);

/** `from "x"`, side-effect `import "x"`, `import("x")`, `require("x")`, `export * from "x"`. */
const SPECIFIER_HEAD = String.raw`(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s*|\brequire\s*\(\s*|\bdeclare\s+module\s*)`;

/**
 * A quoted npm package specifier: an optional `@scope/`, a lowercase name, then optional subpath
 * segments. Anything else between the quotes is not a package import - in minified output a
 * `from`/`import` token followed by a quote can otherwise swallow a whole run of code up to the
 * next quote. Relative, absolute, `node:` and `data:` specifiers fail this shape and are skipped,
 * which is the same outcome the not-a-package filter below gives them.
 */
const PACKAGE_SPECIFIER = String.raw`((?:@[a-z0-9][\w.-]*\/)?[a-z0-9][\w.-]*(?:\/[\w.@-]+)*)`;

const SPECIFIER = new RegExp(`${SPECIFIER_HEAD}(?:/\\*.*?\\*/\\s*)?(["'\`])${PACKAGE_SPECIFIER}\\1`, 'g');
const TYPE_REFERENCE = /^[ \t]*\/\/\/\s*<reference\s+types\s*=\s*(["'])([^"'\r\n]+)\1/gm;

/** Lines that are only a comment (JSDoc examples in declaration files quote imports that are not imports). */
const COMMENT_LINE = /^\s*(?:\*(?!\s*(?:from|as)\b)|\/\/|\/\*(?!.*\*\/\s*\S))/;

const withoutCommentLines = (source) =>
  source.split('\n').filter((line) => !COMMENT_LINE.test(line)).join('\n');

/** True for relative, absolute, `node:`/builtin, `data:`, `http(s):` and `#` specifiers. */
export function isNotAPackage(specifier) {
  return (
    specifier.startsWith('.') ||
    specifier.startsWith('/') ||
    specifier.startsWith('#') ||
    /^(data|https?|blob):/.test(specifier) ||
    BUILTINS.has(specifier) ||
    BUILTINS.has(packageNameOf(specifier))
  );
}

/**
 * The bare package names a built file imports.
 *
 * @param {string} source
 * @param {Set<string>} [declared] A type directive can resolve via the corresponding @types package.
 * @returns {Set<string>}
 */
export function bareImports(source, declared = new Set()) {
  const found = new Set();
  for (const match of withoutCommentLines(source).matchAll(SPECIFIER)) {
    const specifier = match[2];
    if (!isNotAPackage(specifier)) found.add(packageNameOf(specifier));
  }
  for (const [, , specifier] of source.matchAll(TYPE_REFERENCE)) {
    const name = packageNameOf(specifier);
    const types = '@types/' + name.replace(/^@/, '').replace('/', '__');
    if (!declared.has(types) && !specifier.startsWith('.')) found.add(name);
  }
  return found;
}

/**
 * A STATEMENT-level import/re-export at the start of a line: `import x from "m"`, `import "m"`,
 * `export * from "m"`. Line-anchored on purpose: built output carries code inside strings
 * (`node -e "require('fs')…"` shell commands), which is not an import of the bundle.
 */
const STATIC_IMPORT = /^[ \t]*(?:import|export)\b[^'";]*?\bfrom[ \t]*(["'])([^"'\n]+)\1|^[ \t]*import[ \t]*(["'])([^"'\n]+)\3/gm;

/**
 * Every specifier an ESM file imports or re-exports statically, whatever its kind, each once and in source order.
 *
 * @param {string} source
 * @returns {string[]}
 */
export function staticImports(source) {
  return [...new Set([...withoutCommentLines(source).matchAll(STATIC_IMPORT)].map((match) => match[2] ?? match[4]))];
}

/**
 * The Node builtins a built ESM file imports statically (`fs`, `node:module`, …), sorted.
 * A browser bundler (Next's webpack, Vite) cannot resolve them, so a package that ships into
 * a browser must have none in its ESM output.
 *
 * @param {string} source
 * @returns {string[]}
 */
export function staticBuiltinImports(source) {
  return staticImports(source).filter((specifier) => BUILTINS.has(specifier) || BUILTINS.has(packageNameOf(specifier))).sort();
}

/**
 * Imports of `source` that the package does not declare.
 *
 * @param {string} source
 * @param {{ dependencies?: object, peerDependencies?: object }} pkg
 * @param {Iterable<string>} [allow] explicit allowlist of package names
 * @returns {string[]}
 */
export function undeclaredImports(source, pkg, allow = []) {
  const declared = runtimeDeclaredNames(pkg);
  for (const name of allow) declared.add(name);
  return [...bareImports(source, declared)].filter((name) => !declared.has(name)).sort();
}

/**
 * The `names` a parsed file really imports. The text scan above also matches an import QUOTED inside a string (a lint
 * rule's advice, bundled as data); the parser does not.
 *
 * @param {string[]} names Package names the text scan found.
 * @param {import('./oxcParse.mjs').ParsedModule} parsed The same file, parsed.
 * @returns {string[]}
 */
export function confirmedImports(names, parsed) {
  if (parsed.errors.length) return names; // A recovered tree may omit the broken span.
  const imported = new Set(moduleReaches(parsed).map(({ specifier }) => packageNameOf(specifier)));
  const { body, sourceType } = parsed.program;
  // In a module, a quoted declaration augments an existing package. A script can define its own ambient module.
  if (sourceType === 'module') {
    for (const node of body) {
      if (node.type === 'TSModuleDeclaration' && node.id.type === 'Literal') imported.add(packageNameOf(node.id.value));
    }
  }
  // TypeScript only reads reference directives in leading comments.
  for (const comment of parsed.comments) {
    if (comment.start >= body[0]?.start) break;
    if (comment.type !== 'Line') continue;
    for (const match of parsed.text.slice(comment.start, comment.end).matchAll(TYPE_REFERENCE)) imported.add(packageNameOf(match[2]));
  }
  if (/\.\s*require\b/.test(parsed.text)) {
    walk(parsed.program, (node) => {
      if (node.type !== 'CallExpression' || node.callee.object?.name !== 'module' || node.callee.property?.name !== 'require') return;
      const specifier = stringValue(node.arguments[0]);
      if (specifier) imported.add(packageNameOf(specifier));
    });
  }
  return names.filter((name) => imported.has(name));
}
