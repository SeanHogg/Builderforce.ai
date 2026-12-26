/**
 * What `check-l10n.mjs` knows about each source file: which declaration a name refers to, what the module exports, and
 * who calls a function by name. Read from the oxc AST (`scripts/lib/oxcParse.mjs`); `l10nValues.mjs` evaluates over it.
 */
import { nameOf, walk } from "../../../scripts/lib/oxcParse.mjs";

const FUNCTION = /^(FunctionDeclaration|FunctionExpression|ArrowFunctionExpression)$/;
const SCOPE = /^(Program|BlockStatement|StaticBlock|SwitchStatement|CatchClause|For(In|Of)?Statement)$/;
/** The top-level scope. Not the `Program` node: its span can start after a leading comment. */
const WHOLE_FILE = { start: 0, end: Number.MAX_SAFE_INTEGER };

export const isFunction =(node) => FUNCTION.test(node?.type ?? "");

/**
 * A declaration's value: `source` says where the whole value comes from, `steps` which part of it the name takes
 * (`{ key }` for an object property, `{ index }` for an array element, `{ rest: true }` for what is left over).
 *
 * @typedef {{ kind: "init", node: any } | { kind: "elements", node: any } | { kind: "param", fn: any, index: number }
 *   | { kind: "function", node: any } | { kind: "import", specifier: string, imported: string | null }
 *   | { kind: "unset" } | { kind: "opaque" }} Source `unset` is `let x;` (its assignments say the value); `opaque` is unknown.
 * @typedef {{ source: Source, steps: any[], fallback: any[], scope: { start: number, end: number }, assigned: any[] }} Binding
 */

/** One parsed file, indexed. */
export function indexModule(file, parsed) {
  /** @type {Map<string, Binding[]>} */
  const bindings = new Map();
  /** @type {Map<string, any>} */
  const exports = new Map();
  /** @type {string[]} */
  const stars = [];
  const calls = [];
  const assignments = [];
  const parents = new Map();

  const declare = (name, source, scope, steps = [], fallback = []) => {
    if (!bindings.has(name)) bindings.set(name, []);
    bindings.get(name).push({ source, steps, fallback, scope, assigned: [] });
  };
  /** Every name a pattern binds. `fallback` collects the defaults (`= x`) on the way down. */
  const declarePattern = (pattern, source, scope, steps = [], fallback = []) => {
    switch (pattern?.type) {
      case "Identifier": declare(pattern.name, source, scope, steps, fallback); break;
      case "AssignmentPattern": declarePattern(pattern.left, source, scope, steps, [...fallback, pattern.right]); break;
      case "RestElement": declarePattern(pattern.argument, source, scope, [...steps, { rest: true }]); break;
      case "TSParameterProperty": declarePattern(pattern.parameter, source, scope, steps, fallback); break;
      case "ObjectPattern":
        for (const property of pattern.properties) {
          if (property.type === "RestElement") declarePattern(property, source, scope, steps);
          else declarePattern(property.value, source, scope, [...steps, { key: property.computed ? null : nameOf(property.key) }]);
        }
        break;
      case "ArrayPattern":
        pattern.elements.forEach((element, index) => declarePattern(element, source, scope, [...steps, { index }]));
        break;
      default:
    }
  };
  const exportDeclaration = (declaration) => {
    if (declaration.type === "VariableDeclaration") {
      for (const { id } of declaration.declarations) if (id.type === "Identifier") exports.set(id.name, { local: id.name });
    } else if (declaration.id) exports.set(declaration.id.name, { local: declaration.id.name });
  };

  walk(parsed.program, (node, ancestors) => {
    const parent = ancestors.at(-1);
    parents.set(node, parent);
    // Asked for by the few nodes that declare something: most nodes never need it.
    const scopeHere = () => {
      const owner = ancestors.findLast((a) => SCOPE.test(a.type) || isFunction(a));
      return !owner || owner.type === "Program" ? WHOLE_FILE : owner;
    };
    if (isFunction(node)) {
      if (node.type === "FunctionDeclaration" && node.id) declare(node.id.name, { kind: "function", node }, scopeHere());
      if (node.type === "FunctionExpression" && node.id) declare(node.id.name, { kind: "function", node }, node);
      node.params.forEach((param, index) => {
        const rest = param.type === "RestElement";
        declarePattern(rest ? param.argument : param, { kind: "param", fn: node, index, rest }, node);
      });
      return;
    }
    switch (node.type) {
      case "VariableDeclarator": {
        const scope = scopeHere();
        const loop = ancestors.at(-2);
        const iterates = /^For(In|Of)Statement$/.test(loop?.type ?? "") && loop.left === parent;
        if (iterates) declarePattern(node.id, loop.type === "ForOfStatement" ? { kind: "elements", node: loop.right } : { kind: "opaque" }, scope);
        else declarePattern(node.id, node.init ? { kind: "init", node: node.init } : { kind: "unset" }, scope);
        break;
      }
      case "ClassDeclaration": case "TSEnumDeclaration":
        if (node.id) declare(node.id.name, { kind: "opaque" }, scopeHere());
        break;
      case "CatchClause":
        declarePattern(node.param, { kind: "opaque" }, node);
        break;
      case "ImportDeclaration":
        for (const spec of node.specifiers) {
          const imported = spec.type === "ImportNamespaceSpecifier" ? null : spec.type === "ImportDefaultSpecifier" ? "default" : nameOf(spec.imported);
          declare(spec.local.name, { kind: "import", specifier: node.source.value, imported }, WHOLE_FILE);
        }
        break;
      case "ExportAllDeclaration":
        if (!node.exported) stars.push(node.source.value);
        break;
      case "ExportNamedDeclaration":
        if (node.declaration) exportDeclaration(node.declaration);
        for (const spec of node.specifiers ?? []) {
          exports.set(nameOf(spec.exported), node.source ? { specifier: node.source.value, imported: nameOf(spec.local) } : { local: nameOf(spec.local) });
        }
        break;
      case "ExportDefaultDeclaration":
        exports.set("default", { node: node.declaration });
        break;
      case "AssignmentExpression":
        if (node.left.type === "Identifier") assignments.push(node);
        break;
      case "CallExpression":
        calls.push(node);
        break;
      default:
    }
  });

  /** The innermost declaration of `name` that is in scope at `offset`. */
  const lookup = (name, offset) => (bindings.get(name) ?? [])
    .filter(({ scope }) => scope.start <= offset && offset <= scope.end)
    .reduce((best, b) => (!best || b.scope.end - b.scope.start <= best.scope.end - best.scope.start ? b : best), undefined);

  for (const node of assignments) lookup(node.left.name, node.start)?.assigned.push(node);
  return { file, lineOf: parsed.lineOf, lookup, exports, stars, calls, parentOf: (node) => parents.get(node) };
}

/**
 * The files of one check run, parsed when first asked for.
 *
 * @param {{
 *   files: string[],
 *   read: (file: string) => string,
 *   parse: (file: string, text: string) => import("../../../scripts/lib/oxcParse.mjs").ParsedModule,
 *   resolveImport: (specifier: string, fromFile: string) => string | null,
 * }} ports `files` are the checked sources: only they can call `l10n.t`, or call a function that does.
 */
export function createModules({ files, read, parse, resolveImport }) {
  const loaded = new Map();
  const get = (file) => {
    if (!loaded.has(file)) loaded.set(file, indexModule(file, parse(file, read(file))));
    return loaded.get(file);
  };

  /** Where an exported name is declared: `{ mod, name }`, `{ mod, node }` for a default expression, or null. */
  const findExport = (file, name, seen = new Set()) => {
    if (!file || seen.has(`${file}\0${name}`)) return null;
    seen.add(`${file}\0${name}`);
    const mod = get(file);
    const found = mod.exports.get(name);
    if (found?.local) {
      const local = mod.lookup(found.local, 0) ?? null;
      if (local?.source.kind !== "import") return { mod, name: found.local };
      return findExport(resolveImport(local.source.specifier, file), local.source.imported, seen);
    }
    if (found?.node) return { mod, node: found.node };
    if (found) return findExport(resolveImport(found.specifier, file), found.imported, seen);
    for (const specifier of name === "default" ? [] : mod.stars) {
      const target = findExport(resolveImport(specifier, file), name, seen);
      if (target) return target;
    }
    return null;
  };

  let callIndex;
  /** Every call in the checked files whose callee is spelled `name` (an aliased import counts under its real name). */
  const callsNamed = (name) => {
    if (!callIndex) {
      callIndex = new Map();
      for (const file of files) {
        const mod = get(file);
        for (const node of mod.calls) {
          if (node.callee.type !== "Identifier") continue;
          const source = mod.lookup(node.callee.name, node.start)?.source;
          const spelled = source?.kind === "import" && source.imported ? source.imported : node.callee.name;
          if (!callIndex.has(spelled)) callIndex.set(spelled, []);
          callIndex.get(spelled).push({ mod, node });
        }
      }
    }
    return callIndex.get(name) ?? [];
  };

  const checked = new Set(files);
  /** Whether a name is imported from outside the checked files: a package cannot reach the extension's `l10n.t`. */
  const comesFromOutside = (mod, { name, start }) => {
    const source = mod.lookup(name, start)?.source;
    return source?.kind === "import" && !checked.has(resolveImport(source.specifier, mod.file));
  };

  return { files, get, findExport, resolveImport, callsNamed, comesFromOutside };
}
