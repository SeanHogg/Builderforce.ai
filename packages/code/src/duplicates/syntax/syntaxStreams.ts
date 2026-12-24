/**
 * syntax/syntaxStreams.ts - one tree-sitter unit as the detector's token streams, the same three the JS normalizer
 * (`normalize.ts`) gives: the exact stream (bindings as positional placeholders `$0`, `$1`...), the near stream (placeholders
 * collapsed to `ID`) and the body stream (executable tokens; a string contributes its words). A leaf's role comes from the
 * language row (`languages.ts`), never from the tokens around it. Strings read whole as `STR`, numbers as `NUM`, comments vanish;
 * every other leaf (a keyword, an operator, a literal name) is kept as written. Pure.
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
}

const fieldKey = (n: SyntaxNode): string => `${n.startIndex}:${n.endIndex}:${n.type}`;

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
  const leaf = ({ node, parentType, kept }: Frame): void => {
    const text = node.text;
    if (text === "") return; // a MISSING node the parser inserted
    const inName = node.startIndex >= name.startIndex && node.endIndex <= name.endIndex;
    if (inName && isWord(text)) return binding(text, node.startIndex);
    // A position the row keeps (a macro name, a member after `.`) wins; then a binding by parent or type; then a literal type.
    const keptHere = kept || lang.literalParents?.has(parentType) === true;
    if (!keptHere && isWord(text) && (lang.bindingParents?.has(parentType) || lang.bindings.has(node.type))) return binding(text, node.startIndex);
    const literal = keptHere || lang.literals.has(node.type);
    if (literal && isWord(text)) names.add(text); // a kept `::` or `.` is no identifier
    const word = keptWord(text);
    emit(word, word, node.startIndex);
  };

  const stack: Frame[] = [{ node: unit, parentType: unit.parent?.type ?? "", kept: false }];
  while (stack.length > 0) {
    const frame = stack.pop()!;
    const { node } = frame;
    const type = node.type;
    if (lang.comments.has(type)) continue;
    if (lang.strings.has(type)) { emit("STR", "STR", node.startIndex, node.text); continue; }
    if (lang.numbers.has(type)) { emit("NUM", "NUM", node.startIndex); continue; }
    const children = node.children;
    if (children.length === 0) { leaf(frame); continue; }
    const fields = lang.literalFields?.[type];
    const keptChildren = fields
      ? new Set(fields.map((f) => node.childForFieldName(f)).filter((c): c is SyntaxNode => c !== null).map(fieldKey))
      : undefined;
    for (let i = children.length - 1; i >= 0; i -= 1) {
      const child = children[i]!;
      stack.push({ node: child, parentType: type, kept: frame.kept || keptChildren?.has(fieldKey(child)) === true });
    }
  }
  return { normalized, near, body: bodyStream, bodyTokens, names: [...names].sort() };
}
