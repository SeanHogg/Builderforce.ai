/**
 * syntax/syntaxStreams.ts - one tree-sitter unit as the detector's token streams, the same three the JS normalizer
 * (`normalize.ts`) gives: the exact stream (bindings as positional placeholders `$0`, `$1`...), the near stream (placeholders
 * collapsed to `ID`) and the body stream (executable tokens; a string contributes its words). A leaf's role comes from the
 * language row (`languages.ts`), never from the tokens around it. Strings read whole as `STR`, numbers as `NUM`, comments vanish;
 * every other leaf (a keyword, an operator, a literal name) is kept as written.
 *
 * A bare callee (`vdupq_n_f32(w)`, `print(x)`) is the operation, so it is kept as written too (the row's `callees` /
 * `calleeFirstChildOf`), unless the unit binds that same name itself (a parameter, a local closure `let f = |x| …; f(1)`, the
 * unit's own name in a recursive call): then it is a placeholder like every other use of that binding. Pure.
 */

import { keptWord } from "../normalize.js";
import { isWord } from "../tokens.js";
import type { TokenStreams } from "../normalize.js";
import type { SyntaxLanguage, SyntaxNode } from "./types.js";

export interface SyntaxStreams extends TokenStreams {
  /** The distinct identifier names (bindings and literal names), sorted: the identifier bag. */
  names: string[];
}

interface Frame {
  node: SyntaxNode;
  parentType: string;
  /** Inside a field or parent the row keeps as written. */
  kept: boolean;
  /** The bare callee of a call the row names. */
  callee: boolean;
}

/** One token-producing node in stream order: a string, a number, or a leaf with its role read from the row. */
type Item =
  | { kind: "str" | "num"; node: SyntaxNode }
  | { kind: "binding"; node: SyntaxNode; callee: boolean }
  | { kind: "literal"; node: SyntaxNode; name: boolean };

const fieldKey = (n: SyntaxNode): string => `${n.startIndex}:${n.endIndex}:${n.type}`;

/** The keys of the fields of `node` named in `fields`. */
const fieldKeys = (node: SyntaxNode, fields: readonly string[] | undefined): Set<string> | undefined =>
  fields ? new Set(fields.map((f) => node.childForFieldName(f)).filter((c): c is SyntaxNode => c !== null).map(fieldKey)) : undefined;

/** The keys of `node`'s children named by `fields`, plus `edge` (its first or last child) when the row names one. */
function childKeys(node: SyntaxNode, fields: readonly string[] | undefined, edge: SyntaxNode | undefined): Set<string> | undefined {
  const keys = fieldKeys(node, fields);
  return edge ? new Set([...(keys ?? []), fieldKey(edge)]) : keys;
}

/** The key of `node`'s callee child, when the row names its call type. */
const calleeKeys = (node: SyntaxNode, lang: SyntaxLanguage): Set<string> | undefined =>
  childKeys(node, lang.callees?.[node.type], lang.calleeFirstChildOf?.has(node.type) ? node.children[0] : undefined);

/** The keys of the children of `node` kept as written: the row's fields, and the last child where the row names the type. */
const keptKeys = (node: SyntaxNode, lang: SyntaxLanguage): Set<string> | undefined =>
  childKeys(node, lang.literalFields?.[node.type], lang.literalLastChildOf?.has(node.type) ? node.children[node.children.length - 1] : undefined);

/** A leaf's role: a binding (the unit's name, a local, a parameter) or a literal (a keyword, an operator, a kept name). */
function leafItem({ node, parentType, kept, callee }: Frame, name: SyntaxNode, lang: SyntaxLanguage): Item | undefined {
  const text = node.text;
  if (text === "") return undefined; // a MISSING node the parser inserted
  const inName = node.startIndex >= name.startIndex && node.endIndex <= name.endIndex;
  if (inName && isWord(text)) return { kind: "binding", node, callee: false };
  // A position the row keeps (a macro name, a member after `.`) wins; then a binding by parent or type; then a literal type.
  const keptHere = kept || lang.literalParents?.has(parentType) === true;
  if (!keptHere && isWord(text) && (lang.bindingParents?.has(parentType) || lang.bindings.has(node.type))) return { kind: "binding", node, callee };
  const literal = keptHere || lang.literals.has(node.type);
  return { kind: "literal", node, name: literal && isWord(text) }; // a kept `::` or `.` is no identifier
}

/** The unit's token-producing nodes in source order. */
function itemsOf(unit: SyntaxNode, name: SyntaxNode, lang: SyntaxLanguage): Item[] {
  const items: Item[] = [];
  const stack: Frame[] = [{ node: unit, parentType: unit.parent?.type ?? "", kept: false, callee: false }];
  while (stack.length > 0) {
    const frame = stack.pop()!;
    const { node } = frame;
    const type = node.type;
    if (lang.comments.has(type)) continue;
    if (lang.strings.has(type)) { items.push({ kind: "str", node }); continue; }
    if (lang.numbers.has(type)) { items.push({ kind: "num", node }); continue; }
    const children = node.children;
    if (children.length === 0) {
      const item = leafItem(frame, name, lang);
      if (item) items.push(item);
      continue;
    }
    const keptChildren = keptKeys(node, lang);
    const callees = calleeKeys(node, lang);
    for (let i = children.length - 1; i >= 0; i -= 1) {
      const child = children[i]!;
      const key = callees || keptChildren ? fieldKey(child) : "";
      stack.push({
        node: child,
        parentType: type,
        kept: frame.kept || keptChildren?.has(key) === true,
        callee: child.children.length === 0 && callees?.has(key) === true,
      });
    }
  }
  return items;
}

/** The streams of `unit`; `name` is its name node (always a placeholder, so a renamed copy matches) and `body` its executable part. */
export function syntaxStreams(unit: SyntaxNode, name: SyntaxNode, body: SyntaxNode | null, lang: SyntaxLanguage): SyntaxStreams {
  const placeholders = new Map<string, string>();
  const normalized: string[] = [];
  const near: string[] = [];
  const bodyStream: string[] = [];
  const names = new Set<string>();
  const bodyStart = body?.startIndex ?? unit.startIndex;
  let bodyTokens = 0;

  const emit = (exact: string, nearToken: string, start: number, literal?: string): void => {
    normalized.push(exact);
    near.push(nearToken);
    if (start < bodyStart) return;
    bodyTokens += 1;
    if (literal === undefined) { bodyStream.push(nearToken); return; }
    // The words of a string are its operation (a query, a command), exactly as the JS body stream reads a template.
    for (const word of literal.match(/[\p{L}\d_]+/gu) ?? ["STR"]) bodyStream.push("literal:" + word);
  };
  const binding = (text: string, start: number): void => {
    let p = placeholders.get(text);
    if (p === undefined) { p = `$${placeholders.size}`; placeholders.set(text, p); }
    names.add(text);
    emit(p, "ID", start);
  };
  const kept = (text: string, start: number): void => {
    const word = keptWord(text);
    emit(word, word, start);
  };

  const items = itemsOf(unit, name, lang);
  // The names the unit binds itself: every binding leaf outside a callee position (its name, a parameter, a local).
  const bound = new Set(items.filter((it) => it.kind === "binding" && !it.callee).map((it) => it.node.text));
  for (const item of items) {
    const { node } = item;
    if (item.kind === "str") emit("STR", "STR", node.startIndex, node.text);
    else if (item.kind === "num") emit("NUM", "NUM", node.startIndex);
    else if (item.kind === "binding" && (!item.callee || bound.has(node.text))) binding(node.text, node.startIndex);
    else {
      // A kept name or a free callee joins the identifier bag; a keyword or an operator does not.
      if (item.kind === "binding" || (item.kind === "literal" && item.name)) names.add(node.text);
      kept(node.text, node.startIndex);
    }
  }
  return { normalized, near, body: bodyStream, bodyTokens, names: [...names].sort() };
}
