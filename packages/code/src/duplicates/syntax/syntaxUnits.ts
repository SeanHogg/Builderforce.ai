/**
 * syntax/syntaxUnits.ts - the duplicable definitions of a tree-sitter tree, read through the file's language row: each unit's
 * node, name, body, arity and kind, and whether it is a test unit (a marked unit, or anything inside a marked container such as
 * `#[cfg(test)] mod tests`). A unit the parser could not read cleanly (its own node holds an error, or it sits inside an `ERROR`
 * node) is left out and counted, so a file with one bad construct keeps every clean unit. Pure: it reads a tree, never parses.
 */

import type { UnitKind } from "../types.js";
import type { SyntaxLanguage, SyntaxNode, UnitRule } from "./types.js";

export interface SyntaxUnit {
  node: SyntaxNode;
  nameNode: SyntaxNode;
  body: SyntaxNode | null;
  kind: UnitKind;
  arity?: number;
  test: boolean;
  /** The name as written where the row qualifies it (`Box::total`), whitespace dropped. */
  qualifiedName?: string;
}

/** What a tree holds: its clean units in source order, how many unit nodes an error left out, and its body-less test modules. */
export interface SyntaxUnits {
  units: SyntaxUnit[];
  skipped: number;
  /**
   * Outermost `ERROR` nodes inside no unit that hold lost code `skipped` does not count: no skipped unit at all, or named code
   * outside the skipped units they hold. A unit-typed node whose name cannot be read is no unit: an error inside it is a region.
   */
  errorRegions: number;
  /** Rust: modules declared test-only without a body (`#[cfg(test)] mod test_blocks;`), by name. */
  testModules: string[];
}

/** More definitions than this in one file is generated or data code (the JS front end's cap). */
const MAX_UNITS = 5000;

/** A part of `node` by key: the field of that name, else the first direct child of that type. */
export function part(node: SyntaxNode, key: string): SyntaxNode | null {
  return node.childForFieldName(key) ?? node.namedChildren.find((c) => c.type === key) ?? null;
}

const sameNode = (a: SyntaxNode, b: SyntaxNode): boolean => a.startIndex === b.startIndex && a.endIndex === b.endIndex && a.type === b.type;

/** The first descendant of type `type` outside `avoid` (a C parameter list sits inside the declarator, never the body). */
function deepPart(node: SyntaxNode, type: string, avoid: SyntaxNode | null): SyntaxNode | null {
  for (const child of node.namedChildren) {
    if (avoid && sameNode(child, avoid)) continue;
    if (child.type === type) return child;
    const found = deepPart(child, type, avoid);
    if (found) return found;
  }
  return null;
}

interface UnitName { node: SyntaxNode; qualified?: SyntaxNode }

function nameNodeOf(node: SyntaxNode, rule: UnitRule): UnitName | null {
  let n: SyntaxNode | null = node;
  let qualified: SyntaxNode | undefined;
  const note = (d: SyntaxNode): void => { if (qualified === undefined && rule.qualifiedBy !== undefined && d.type === rule.qualifiedBy) qualified = d; };
  for (const key of rule.name ?? ["name"]) {
    n = part(n, key);
    if (!n) return null;
    note(n);
  }
  if (rule.nameRepeat) {
    // A wrapper with no such field (C++ `reference_declarator` of `T& get()`, a parenthesized one) holds the next declarator as its one named child.
    const step = (d: SyntaxNode): SyntaxNode | null =>
      part(d, rule.nameRepeat!) ?? d.namedChildren.find((c) => c.type.endsWith("_declarator")) ?? null;
    for (let next = step(n); next; next = step(n)) { n = next; note(n); }
    // `ns::Box::total` names `total`.
    for (let inner = n.childForFieldName("name"); inner && n.namedChildren.length > 0; inner = n.childForFieldName("name")) { n = inner; note(n); }
  }
  return { node: n, ...(qualified ? { qualified } : {}) };
}

/**
 * The unit's header: the text of its contiguous preceding `attributes` siblings (comments in between are walked over, and read
 * only when the row lists them: a PHP `@test` docblock is a marker, a Rust `/// see #[test]` doc line is not), then its own text up
 * to `until` (its name). `siblings` are the parent's children and `at` the node's index among them (the visit knows both).
 */
function headerOf(node: SyntaxNode, until: number, source: string, lang: SyntaxLanguage, siblings: readonly SyntaxNode[], at: number): string {
  const attributes = lang.test?.attributes;
  const parts: string[] = [];
  for (let i = at - 1; i >= 0; i -= 1) {
    const sibling = siblings[i]!;
    if (attributes?.has(sibling.type)) parts.unshift(sibling.text);
    else if (!lang.comments.has(sibling.type)) break;
  }
  parts.push(source.slice(node.startIndex, Math.max(until, node.startIndex)));
  return parts.join("\n");
}

function arityOf(node: SyntaxNode, rule: UnitRule, body: SyntaxNode | null, lang: SyntaxLanguage): number | undefined {
  if (rule.kind === "class") return undefined;
  if (rule.paramItem) return node.namedChildren.filter((c) => c.type === rule.paramItem).length;
  const key = rule.params ?? "parameters";
  const params = part(node, key) ?? deepPart(node, key, body);
  if (!params) return undefined;
  const items = params.namedChildren.filter((c) => !lang.comments.has(c.type) && !lang.test?.attributes?.has(c.type));
  // `int f(void)`: one parameter that says "none".
  if (items.length === 1 && rule.emptyParams?.includes(items[0]!.text.trim())) return 0;
  return items.length;
}

/** The named children of `node` with each one's index among ALL its children (the header reads anonymous siblings too). */
function namedWithIndex(children: readonly SyntaxNode[], named: readonly SyntaxNode[]): Array<[SyntaxNode, number]> {
  const out: Array<[SyntaxNode, number]> = [];
  let j = 0;
  for (let i = 0; i < children.length && j < named.length; i += 1) {
    if (sameNode(children[i]!, named[j]!)) { out.push([children[i]!, i]); j += 1; }
  }
  return out;
}

interface Scope { enclosing: string | undefined; inTest: boolean; inError: boolean; inUnit: boolean; siblings: readonly SyntaxNode[]; at: number }

/** The units of a parsed file, in source order, with the unit nodes and the unit-free error regions an error left out counted. */
export function syntaxUnits(root: SyntaxNode, lang: SyntaxLanguage, source: string): SyntaxUnits {
  const units: SyntaxUnit[] = [];
  const testModules: string[] = [];
  let skipped = 0;
  let errorRegions = 0;
  // Named leaves inside an error region but outside every unit: code the region lost that no skipped unit stands for.
  let lostLeaves = 0;
  const marked = (node: SyntaxNode, name: SyntaxNode | null, scope: Scope): boolean =>
    lang.test?.marker !== undefined && lang.test.marker.test(headerOf(node, name?.startIndex ?? node.startIndex, source, lang, scope.siblings, scope.at));
  const visit = (node: SyntaxNode, scope: Scope): void => {
    if (units.length >= MAX_UNITS) return;
    const rule = lang.units[node.type];
    let test = scope.inTest;
    let next = scope.enclosing;
    let named: UnitName | null = null;
    if (rule) {
      next = node.type;
      named = nameNodeOf(node, rule);
      if (named && (scope.inError || node.hasError)) skipped += 1;
      else if (named) {
        test = scope.inTest || marked(node, named.node, scope);
        const body = part(node, rule.body ?? "body");
        const method = rule.kind !== "class" && (named.qualified !== undefined || (scope.enclosing !== undefined && rule.methodIn?.includes(scope.enclosing)));
        const arity = arityOf(node, rule, body, lang);
        units.push({
          node, nameNode: named.node, body, kind: method ? "method" : rule.kind, ...(arity !== undefined ? { arity } : {}), test,
          ...(named.qualified ? { qualifiedName: named.qualified.text.replace(/\s+/g, "") } : {}),
        });
      }
    } else if (!scope.inTest && lang.test?.containers?.has(node.type)) {
      const name = node.childForFieldName("name");
      test = marked(node, name, scope);
      // A body-less test module (`#[cfg(test)] mod test_blocks;`) lives in its own file: grouping reads that file as a test.
      if (test && name && node.childForFieldName("body") === null && !scope.inError && !node.hasError) testModules.push(name.text);
    }
    const children = node.children;
    const inError = scope.inError || node.type === "ERROR";
    // Only a unit with a name is counted (kept or skipped): an error inside an unnamed one is lost code of its region.
    const inUnit = scope.inUnit || named !== null;
    if (scope.inError && !inUnit && node.type !== "ERROR" && node.namedChildren.length === 0 && !lang.comments.has(node.type)) lostLeaves += 1;
    // An outermost ERROR outside every unit: a region of lost code unless the units skipped inside it stand for all of it.
    const region = node.type === "ERROR" && !scope.inError && !scope.inUnit;
    const skippedBefore = skipped;
    const lostBefore = lostLeaves;
    for (const [child, at] of namedWithIndex(children, node.namedChildren)) {
      visit(child, { enclosing: next, inTest: test, inError, inUnit, siblings: children, at });
    }
    if (region && (skipped === skippedBefore || lostLeaves > lostBefore)) errorRegions += 1;
  };
  visit(root, { enclosing: undefined, inTest: false, inError: false, inUnit: false, siblings: [], at: -1 });
  return { units, skipped, errorRegions, testModules };
}
