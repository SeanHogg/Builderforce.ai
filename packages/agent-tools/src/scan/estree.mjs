/**
 * Sorted offsets of every line start, so an offset resolves by binary search instead of a scan of the file per node.
 * @param {string} text
 * @returns {(offset: number) => number}
 */
export function lineResolver(text) {
  const starts = [0];
  for (let i = 0; i < text.length; i += 1) if (text.charCodeAt(i) === 10) starts.push(i + 1);
  return (offset) => {
    let lo = 0;
    let hi = starts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (starts[mid] <= offset) lo = mid;
      else hi = mid - 1;
    }
    return lo + 1;
  };
}

const SKIPPED_KEYS = new Set(['type', 'start', 'end', 'range', 'loc', 'parent']);

/**
 * Depth-first walk over every node of an ESTree tree.
 *
 * @param {any} root
 * @param {(node: any, ancestors: any[]) => (boolean | void)} visit `ancestors` runs root-first to the node's parent and is
 *   reused between calls — copy it to keep it. Return `false` to skip the node's children.
 */
export function walk(root, visit) {
  /** @type {any[]} */
  const ancestors = [];
  const step = (node) => {
    if (visit(node, ancestors) === false) return;
    ancestors.push(node);
    for (const key of Object.keys(node)) {
      if (SKIPPED_KEYS.has(key)) continue;
      const value = node[key];
      if (Array.isArray(value)) {
        for (const item of value) if (item && typeof item.type === 'string') step(item);
      } else if (value && typeof value === 'object' && typeof value.type === 'string') step(value);
    }
    ancestors.pop();
  };
  step(root);
}


/** The text of a string-like literal node (`'x'`, or a template with no substitutions), or null. */
export function stringValue(node) {
  if (!node) return null;
  if (node.type === 'Literal' && typeof node.value === 'string') return node.value;
  if (node.type === 'TemplateLiteral' && node.expressions.length === 0 && node.quasis.length === 1) {
    return node.quasis[0].value.cooked ?? node.quasis[0].value.raw;
  }
  return null;
}

/** The name an Identifier or string-Literal module-export name spells (`{ a as b }`, `{ 'a-b' as c }`). */
export function nameOf(node) {
  if (!node) return null;
  return node.type === 'Identifier' ? node.name : stringValue(node);
}

/** The statically-known module specifier of an `import(...)` / `require(...)` / import-type node, or null. */
function importTypeSource(node) {
  // oxc 0.161 spells it `source` (a plain Literal); earlier versions used `argument` / `parameter`,
  // either the literal itself or wrapped in a TSLiteralType.
  const argument = node.source ?? node.argument ?? node.parameter;
  return stringValue(argument?.type === 'TSLiteralType' ? argument.literal : argument);
}

/**
 * Every module reach the PARSER sees: static imports and re-exports, `import x = require()`, `import()` (expression
 * and type position) and `require()`. A specifier inside a string or template is not a node of any of these kinds.
 *
 * `names` is the list of names taken from the module, or null when the whole module is taken (a namespace import,
 * `export *`, a `require` / `import()` not destructured into names).
 *
 * @param {{program: any}} parsed
 * @param {boolean} [staticOnly] Limit inspection to top-level static imports and re-exports.
 * @returns {{ specifier: string, offset: number, dynamic: boolean, typeOnly: boolean, names: string[] | null }[]}
 */
export function moduleReaches(parsed, staticOnly = false) {
  const found = [];
  const take = (specifier, node, dynamic, typeOnly, names) => {
    if (specifier !== null) found.push({ specifier, offset: node.start, dynamic, typeOnly, names });
  };

  walk(parsed.program, (node, ancestors) => {
    if (staticOnly && ancestors.length === 1) {
      const specs = node.specifiers;
      if (node.source && ['ImportDeclaration', 'ExportNamedDeclaration', 'ExportAllDeclaration'].includes(node.type)) {
        const erased = node.importKind === 'type' || node.exportKind === 'type'
          || (specs?.length && specs.every(spec => spec.importKind === 'type' || spec.exportKind === 'type'));
        if (!erased) take(stringValue(node.source), node.source, false, false, null);
      } else if (node.type === 'TSImportEqualsDeclaration' && node.importKind !== 'type' && node.moduleReference?.type === 'TSExternalModuleReference') {
        const ref = node.moduleReference.expression;
        take(stringValue(ref), ref, false, false, null);
      }
      return false;
    }
    switch (node.type) {
      case 'ImportDeclaration': {
        let names = [];
        for (const spec of node.specifiers ?? []) {
          if (spec.type === 'ImportDefaultSpecifier') names.push('default');
          else if (spec.type === 'ImportNamespaceSpecifier') names = null;
          else if (names) names.push(nameOf(spec.imported));
          if (names === null) break;
        }
        take(stringValue(node.source), node.source, false, node.importKind === 'type', names);
        break;
      }
      case 'ExportAllDeclaration':
        take(stringValue(node.source), node.source, false, node.exportKind === 'type', null);
        break;
      case 'ExportNamedDeclaration':
        if (node.source) {
          take(stringValue(node.source), node.source, false, node.exportKind === 'type', (node.specifiers ?? []).map((s) => nameOf(s.local)));
        }
        break;
      case 'TSImportEqualsDeclaration':
        if (node.moduleReference?.type === 'TSExternalModuleReference') {
          take(stringValue(node.moduleReference.expression), node.moduleReference.expression, false, node.importKind === 'type', null);
        }
        break;
      case 'TSImportType':
        take(importTypeSource(node), node, true, true, null);
        break;
      case 'ImportExpression':
        take(stringValue(node.source), node.source, true, false, destructuredNames(ancestors));
        break;
      case 'CallExpression':
        if (node.callee?.type === 'Identifier' && node.callee.name === 'require' && node.arguments.length > 0) {
          take(stringValue(node.arguments[0]), node.arguments[0], true, false, destructuredNames(ancestors));
        }
        break;
      default:
    }
  });
  return found;
}

/**
 * The names `const { a, b } = await import('x')` / `= require('x')` takes from a module, or null when the module is not
 * destructured into names. `ancestors` is the walk's stack: its tail is the call's parent chain.
 */
function destructuredNames(ancestors) {
  let at = ancestors.length - 1;
  if (ancestors[at]?.type === 'AwaitExpression') at -= 1;
  const declarator = ancestors[at];
  if (declarator?.type !== 'VariableDeclarator' || declarator.id?.type !== 'ObjectPattern') return null;
  // `{ ...rest }` takes every export, so the module is taken whole.
  if (declarator.id.properties.some((p) => p.type !== 'Property')) return null;
  return declarator.id.properties.map((p) => nameOf(p.key)).filter((n) => n !== null);
}
