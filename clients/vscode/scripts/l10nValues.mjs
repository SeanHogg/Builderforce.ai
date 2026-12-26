/**
 * What an expression can be, statically: every string (and object, array, function) it may evaluate to, followed through
 * constants, imports, object tables, loops, callbacks and the callers of a function. Whatever it cannot follow is an
 * `unknown` value, never nothing, so `check-l10n.mjs` can count the calls it could not read.
 */
import { stringValue } from "../../../scripts/lib/oxcParse.mjs";
import { isFunction } from "./l10nModules.mjs";

/**
 * @typedef {{ type: "string", value: string } | { type: "node", node: any, mod: any, env: any }
 *   | { type: "list", items: Value[] } | { type: "tuple", items: Value[][] } | { type: "namespace", file: string }
 *   | { type: "l10n" } | { type: "translate" } | { type: "unknown" }} Value
 * `node` is an object, array or function literal with the environment it closes over; `list` is an array known only by
 * what its elements can be.
 */

const UNKNOWN = Object.freeze({ type: "unknown" });
const L10N = Object.freeze({ type: "l10n" });
const TRANSLATE = Object.freeze({ type: "translate" });

/** Steps one question may take before the rest of it is `unknown`: a cap on runaway recursion, far above real tables. */
const STEP_BUDGET = 50_000;
const MAX_DEPTH = 80;
/** Combinations a concatenation may produce before it is `unknown`. */
const MAX_PRODUCT = 200;

/** Array methods whose callback's first parameter is an element. */
const ELEMENT_CALLBACKS = new Set(["map", "flatMap", "forEach", "find", "findLast", "filter", "some", "every"]);
/** Array methods that give back the same elements. */
const SAME_ELEMENTS = new Set(["filter", "slice", "reverse", "toReversed", "sort", "toSorted", "values"]);
/** Array methods that give back one element. */
const ONE_ELEMENT = new Set(["find", "findLast", "at", "pop", "shift"]);
const WRAPPERS = new Set(["TSAsExpression", "TSSatisfiesExpression", "TSNonNullExpression", "TSTypeAssertion", "ParenthesizedExpression", "ChainExpression", "AwaitExpression"]);

export const unwrap = (node) => {
  let inner = node;
  while (inner && WRAPPERS.has(inner.type)) inner = inner.expression ?? inner.argument;
  return inner;
};

/** The values a function's body can return: its expression, or every `return` that is its own. */
function returnedNodes(fn) {
  if (fn.body?.type !== "BlockStatement") return fn.body ? [fn.body] : [];
  const found = [];
  const visit = (node) => {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) { node.forEach(visit); return; }
    if (typeof node.type !== "string" || isFunction(node)) return;
    if (node.type === "ReturnStatement") { if (node.argument) found.push(node.argument); return; }
    for (const [key, child] of Object.entries(node)) if (key !== "parent") visit(child);
  };
  visit(fn.body.body);
  return found;
}

/** @param {ReturnType<typeof import("./l10nModules.mjs").createModules>} modules */
export function createEvaluator(modules) {
  const cache = new Map();
  const active = new Set();
  const forwarders = new Map();
  let steps = 0;
  let depth = 0;

  /** Every value `node` can have. `env` binds the parameters of the calls being followed (null: any caller). */
  function evaluate(node, mod, env = null) {
    if (depth === 0) steps = 0;
    const expression = unwrap(node);
    if (!expression) return [UNKNOWN];
    if (env === null && cache.has(expression)) return cache.get(expression);
    steps += 1;
    if (steps > STEP_BUDGET || depth > MAX_DEPTH || (env === null && active.has(expression))) return [UNKNOWN];
    depth += 1;
    if (env === null) active.add(expression);
    try {
      const values = distinct(compute(expression, mod, env));
      if (env === null) cache.set(expression, values);
      return values;
    } finally {
      depth -= 1;
      if (env === null) active.delete(expression);
    }
  }

  function compute(node, mod, env) {
    const text = stringValue(node);
    if (text !== null) return [{ type: "string", value: text }];
    switch (node.type) {
      case "ObjectExpression": case "ArrayExpression": case "ArrowFunctionExpression": case "FunctionExpression":
        return [{ type: "node", node, mod, env }];
      case "Identifier": return node.name === "undefined" ? [] : narrowed(node, mod, identifier(node, mod, env));
      case "MemberExpression": return memberExpression(node, mod, env);
      case "ConditionalExpression": return [...evaluate(node.consequent, mod, env), ...evaluate(node.alternate, mod, env)];
      case "LogicalExpression":
        return node.operator === "&&" ? evaluate(node.right, mod, env) : [...evaluate(node.left, mod, env), ...evaluate(node.right, mod, env)];
      case "TemplateLiteral":
        return joined(node.quasis.flatMap((q, i) => [
          [{ type: "string", value: q.value.cooked }], ...(i < node.expressions.length ? [evaluate(node.expressions[i], mod, env)] : []),
        ]));
      case "BinaryExpression": return node.operator === "+" ? joined([evaluate(node.left, mod, env), evaluate(node.right, mod, env)]) : [UNKNOWN];
      case "CallExpression": return callResult(node, mod, env);
      case "ImportExpression": return moduleNamespace(stringValue(node.source), mod);
      default: return [UNKNOWN];
    }
  }

  /** Strings one after another, in every combination. */
  function joined(parts) {
    let texts = [""];
    for (const values of parts) {
      if (values.length === 0 || values.some((v) => v.type !== "string") || texts.length * values.length > MAX_PRODUCT) return [UNKNOWN];
      texts = texts.flatMap((head) => values.map((v) => head + v.value));
    }
    return texts.map((value) => ({ type: "string", value }));
  }

  function moduleNamespace(specifier, mod) {
    const file = specifier && modules.resolveImport(specifier, mod.file);
    return [file ? { type: "namespace", file } : UNKNOWN];
  }

  function exported(file, name) {
    const target = modules.findExport(file, name);
    if (!target) return [UNKNOWN];
    if (target.node) return isFunction(target.node) ? [{ type: "node", node: target.node, mod: target.mod, env: null }] : evaluate(target.node, target.mod);
    const binding = target.mod.lookup(target.name, 0);
    return binding ? bound(binding, target.mod, null) : [UNKNOWN];
  }

  function identifier(node, mod, env) {
    const binding = mod.lookup(node.name, node.start);
    return binding ? bound(binding, mod, env) : [UNKNOWN];
  }

  function bound(binding, mod, env) {
    const { source } = binding;
    let values;
    switch (source.kind) {
      case "init": values = evaluate(source.node, mod, env); break;
      case "elements": values = elements(evaluate(source.node, mod, env)); break;
      case "function": values = [{ type: "node", node: source.node, mod, env }]; break;
      case "param": values = argument(source, mod, env); break;
      case "unset": values = []; break;
      case "import":
        if (source.specifier === "vscode") values = [source.imported === "l10n" ? L10N : UNKNOWN];
        else if (source.imported === null) values = moduleNamespace(source.specifier, mod);
        else values = exported(modules.resolveImport(source.specifier, mod.file), source.imported);
        break;
      default: values = [UNKNOWN];
    }
    for (const step of binding.steps) {
      values = step.rest ? [UNKNOWN] : step.index !== undefined ? values.flatMap((v) => itemAt(v, step.index)) : member(values, step.key);
    }
    for (const node of binding.assigned) values = [...values, ...(node.operator === "=" ? evaluate(node.right, mod, env) : [UNKNOWN])];
    return [...values, ...binding.fallback.flatMap((node) => evaluate(node, mod, env))];
  }

  /** What a parameter receives: from the call being followed, the array its callback walks, or every caller. */
  function argument({ fn, index, rest }, mod, env) {
    for (let frame = env; frame; frame = frame.parent) if (frame.fn === fn) return frame.args(index, rest);
    const parent = mod.parentOf(fn);
    if (parent?.type === "CallExpression" && parent.arguments.includes(fn)) {
      const callee = unwrap(parent.callee);
      const walks = callee.type === "MemberExpression" && ELEMENT_CALLBACKS.has(callee.property.name);
      return walks && index === 0 && !rest ? elements(evaluate(callee.object, mod, env)) : [UNKNOWN];
    }
    const name = fn.type === "FunctionDeclaration" ? fn.id?.name : parent?.type === "VariableDeclarator" ? parent.id.name : undefined;
    const sites = name ? modules.callsNamed(name).filter((site) => evaluate(site.node.callee, site.mod).some((v) => v.node === fn)) : [];
    return sites.length === 0 ? [UNKNOWN] : sites.flatMap((site) => passed(site.node, site.mod, null)(index, rest));
  }

  /** `(index, rest) => values`: the arguments one call passes. An argument it leaves out has no value. */
  function passed(call, mod, env) {
    return (index, rest) => {
      const spread = call.arguments.findIndex((a) => a.type === "SpreadElement");
      if (spread !== -1 && (rest || spread <= index)) return [UNKNOWN];
      if (rest) return [{ type: "list", items: call.arguments.slice(index).flatMap((a) => evaluate(a, mod, env)) }];
      return call.arguments[index] ? evaluate(call.arguments[index], mod, env) : [];
    };
  }

  /** Inside `typeof x === "string" ? … : …`, `x` is only its strings (or only the rest). */
  function narrowed(node, mod, values) {
    for (let child = node, parent = mod.parentOf(node); parent && !isFunction(parent); child = parent, parent = mod.parentOf(parent)) {
      if (parent.type !== "ConditionalExpression" || parent.test === child) continue;
      const { test } = parent;
      const asksString = test.type === "BinaryExpression" && test.operator === "===" && test.left.type === "UnaryExpression"
        && test.left.operator === "typeof" && test.left.argument.name === node.name && stringValue(test.right) === "string";
      if (asksString) return values.filter((v) => v.type === "unknown" || (v.type === "string") === (parent.consequent === child));
    }
    return values;
  }

  function memberExpression(node, mod, env) {
    const key = node.computed ? null : node.property.name;
    const objects = evaluate(node.object, mod, env);
    if (!node.computed) return member(objects, key);
    if (node.property.type === "Literal" && typeof node.property.value === "number") return objects.flatMap((v) => itemAt(v, node.property.value));
    const keys = evaluate(node.property, mod, env);
    const known = keys.length > 0 && keys.every((k) => k.type === "string");
    return known ? keys.flatMap((k) => member(objects, k.value)) : objects.flatMap(everyItem);
  }

  /** `value.key` for each value; a null key (computed, unknown) is every property. A missing property has no value. */
  function member(values, key) {
    return values.flatMap((value) => {
      if (key === "l10n") return [L10N]; // whatever holds it: `vscode`, or an injected stand-in
      if (key === null) return everyItem(value);
      if (value.type === "l10n") return [key === "t" ? TRANSLATE : UNKNOWN];
      if (value.type === "namespace") return exported(value.file, key);
      if (value.type !== "node" || value.node.type !== "ObjectExpression") return [UNKNOWN];
      return property(value, key);
    });
  }

  function property({ node, mod, env }, key) {
    for (const entry of node.properties.toReversed()) {
      if (entry.type === "SpreadElement") {
        const spread = member(evaluate(entry.argument, mod, env), key);
        if (spread.length > 0) return spread;
      } else if (entry.computed) {
        return [...evaluate(entry.value, mod, env), UNKNOWN];
      } else if ((entry.key.name ?? String(entry.key.value)) === key) return evaluate(entry.value, mod, env);
    }
    return [];
  }

  /** Every property value of an object, or every element of an array. */
  function everyItem(value) {
    if (value.type !== "node" || value.node.type !== "ObjectExpression") return elements([value]);
    return value.node.properties.flatMap((entry) => (entry.type === "SpreadElement"
      ? evaluate(entry.argument, value.mod, value.env).flatMap(everyItem)
      : evaluate(entry.value, value.mod, value.env)));
  }

  function elements(values) {
    return values.flatMap((value) => {
      if (value.type === "list") return value.items;
      if (value.type === "tuple") return value.items.flat();
      if (value.type !== "node" || value.node.type !== "ArrayExpression") return [UNKNOWN];
      return value.node.elements.flatMap((element) => (element?.type === "SpreadElement"
        ? elements(evaluate(element.argument, value.mod, value.env))
        : element ? evaluate(element, value.mod, value.env) : []));
    });
  }

  function itemAt(value, index) {
    if (value.type === "tuple") return value.items[index] ?? [];
    const plain = value.type === "node" && value.node.type === "ArrayExpression" && !value.node.elements.some((e) => e?.type === "SpreadElement");
    if (!plain) return elements([value]);
    return value.node.elements[index] ? evaluate(value.node.elements[index], value.mod, value.env) : [];
  }

  function entriesOf(value) {
    if (value.type !== "node" || value.node.type !== "ObjectExpression") return [UNKNOWN];
    return value.node.properties.flatMap((entry) => {
      if (entry.type === "SpreadElement") return evaluate(entry.argument, value.mod, value.env).flatMap(entriesOf);
      const key = entry.computed ? [UNKNOWN] : [{ type: "string", value: entry.key.name ?? String(entry.key.value) }];
      return [{ type: "tuple", items: [key, evaluate(entry.value, value.mod, value.env)] }];
    });
  }

  function callResult(node, mod, env) {
    const callee = unwrap(node.callee);
    const [first] = node.arguments;
    if (callee.type === "MemberExpression" && !callee.computed) {
      const method = callee.property.name;
      if (callee.object.type === "Identifier" && callee.object.name === "Object" && first) {
        if (method === "freeze") return evaluate(first, mod, env);
        if (method === "values") return [{ type: "list", items: evaluate(first, mod, env).flatMap(everyItem) }];
        if (method === "entries") return [{ type: "list", items: evaluate(first, mod, env).flatMap(entriesOf) }];
        return [UNKNOWN];
      }
      if (ONE_ELEMENT.has(method)) return elements(evaluate(callee.object, mod, env));
      if (SAME_ELEMENTS.has(method)) return [{ type: "list", items: elements(evaluate(callee.object, mod, env)) }];
      if (method === "map" && first) {
        const items = elements(evaluate(callee.object, mod, env));
        const args = (index, rest) => (index === 0 && !rest ? items : [UNKNOWN]);
        return [{ type: "list", items: evaluate(first, mod, env).flatMap((fn) => returned(fn, args)) }];
      }
    }
    return evaluate(callee, mod, env).flatMap((fn) => returned(fn, passed(node, mod, env)));
  }

  function returned(value, args) {
    if (value.type !== "node" || !isFunction(value.node) || value.node.generator) return [UNKNOWN];
    const frame = { fn: value.node, args, parent: value.env };
    return returnedNodes(value.node).flatMap((node) => evaluate(node, value.mod, frame));
  }

  /** Whether calling `value` localizes its first argument: `l10n.t` itself, or a function that only passes it on. */
  function translates(value) {
    if (value.type === "translate") return true;
    if (value.type !== "node" || !isFunction(value.node)) return false;
    if (!forwarders.has(value.node)) {
      forwarders.set(value.node, false); // a function that reaches itself forwards nothing
      forwarders.set(value.node, forwardedCall(value) !== null);
    }
    return forwarders.get(value.node);
  }

  /** The `l10n.t(message, …)` a function returns when `message` is its own first parameter, or null. */
  function forwardedCall({ node: fn, mod, env }) {
    const [result, more] = returnedNodes(fn);
    const call = unwrap(result);
    if (more || call?.type !== "CallExpression" || call.arguments[0]?.type !== "Identifier") return null;
    const message = mod.lookup(call.arguments[0].name, call.start);
    if (message?.source.fn !== fn || message.source.index !== 0 || message.source.rest || message.steps.length > 0) return null;
    return evaluate(call.callee, mod, env).some(translates) ? call : null;
  }

  return { evaluate, translates, forwardedCall, member, elements };
}

/** Strings by text, uncalled literals by their node, everything else by identity (`UNKNOWN` and the l10n values are one object each). */
const keyOf = (value) => (value.type === "string" ? value.value : value.type === "node" && value.env === null ? value.node : value);

/** The same values once each. */
function distinct(values) {
  const seen = new Map();
  for (const value of values) if (!seen.has(keyOf(value))) seen.set(keyOf(value), value);
  return [...seen.values()];
}
