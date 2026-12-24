/**
 * syntax/syntaxUnits.ts - the duplicable definitions of a tree-sitter tree, read through the file's language row: each unit's
 * node, name, body, arity and kind, and whether it is a test unit (a marked unit, or anything inside a marked container such as
 * `#[cfg(test)] mod tests`). Pure: it reads a tree, never parses.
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

function nameNodeOf(node: SyntaxNode, rule: UnitRule): SyntaxNode | null {
  let n: SyntaxNode | null = node;
  for (const key of rule.name ?? ["name"]) {
    n = part(n, key);
    if (!n) return null;
  }
  if (rule.nameRepeat) {
    // A wrapper with no such field (C++ `reference_declarator` of `T& get()`, a parenthesized one) holds the next declarator as its one named child.
    const step = (d: SyntaxNode): SyntaxNode | null =>
      part(d, rule.nameRepeat!) ?? d.namedChildren.find((c) => c.type.endsWith("_declarator")) ?? null;
    for (let next = step(n); next; next = step(n)) n = next;
    // `ns::Box::total` names `total`.
    for (let inner = n.childForFieldName("name"); inner && n.namedChildren.length > 0; inner = n.childForFieldName("name")) n = inner;
  }
  return n;
}

/**
 * The unit's header: the text of its contiguous preceding `attributes` siblings (comments in between are walked over, and read
 * only when the row lists them: a PHP `@test` docblock is a marker, a Rust `/// see #[test]` doc line is not), then its own text up
 * to `until` (its name).
 */
function headerOf(node: SyntaxNode, until: number, source: string, lang: SyntaxLanguage): string {
  const attributes = lang.test?.attributes;
  const parts: string[] = [];
  const siblings = node.parent?.children ?? [];
  const at = siblings.findIndex((s) => sameNode(s, node));
  for (let i = at - 1; i >= 0; i -= 1) {
    const sibling = siblings[i]!;
    if (attributes?.has(sibling.type)) parts.unshift(sibling.text);
    else if (!lang.comments.has(sibling.type)) break;
  }
  parts.push(source.slice(node.startIndex, Math.max(until, node.startIndex)));
  return parts.join("\n");
}

function isTestUnit(lang: SyntaxLanguage, node: SyntaxNode, name: SyntaxNode | null, source: string): boolean {
  const rule = lang.test;
  if (!rule) return false;
  return rule.marker !== undefined && rule.marker.test(headerOf(node, name?.startIndex ?? node.startIndex, source, lang));
}

function arityOf(node: SyntaxNode, rule: UnitRule, body: SyntaxNode | null, lang: SyntaxLanguage): number | undefined {
  if (rule.kind === "class") return undefined;
  if (rule.paramItem) return node.namedChildren.filter((c) => c.type === rule.paramItem).length;
  const key = rule.params ?? "parameters";
  const params = part(node, key) ?? deepPart(node, key, body);
  if (!params) return undefined;
  return params.namedChildren.filter((c) => !lang.comments.has(c.type) && !lang.test?.attributes?.has(c.type)).length;
}

/** The units of a parsed file, in source order. */
export function syntaxUnits(root: SyntaxNode, lang: SyntaxLanguage, source: string): SyntaxUnit[] {
  const out: SyntaxUnit[] = [];
  const visit = (node: SyntaxNode, enclosing: string | undefined, inTest: boolean): void => {
    if (out.length >= MAX_UNITS) return;
    const rule = lang.units[node.type];
    let test = inTest;
    let next = enclosing;
    if (rule) {
      next = node.type;
      const nameNode = nameNodeOf(node, rule);
      if (nameNode) {
        test = inTest || isTestUnit(lang, node, nameNode, source);
        const body = part(node, rule.body ?? "body");
        const kind: UnitKind = rule.kind !== "class" && enclosing !== undefined && rule.methodIn?.includes(enclosing) ? "method" : rule.kind;
        const arity = arityOf(node, rule, body, lang);
        out.push({ node, nameNode, body, kind, ...(arity !== undefined ? { arity } : {}), test });
      }
    } else if (!inTest && lang.test?.containers?.has(node.type)) {
      test = isTestUnit(lang, node, node.childForFieldName("name"), source);
    }
    for (const child of node.namedChildren) visit(child, next, test);
  };
  visit(root, undefined, false);
  return out;
}
