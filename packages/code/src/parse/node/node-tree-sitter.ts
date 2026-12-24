/**
 * The tree-sitter symbol extractor — real parse trees (web-tree-sitter, WASM) for the
 * languages whose grammars load: TS/TSX/JS, Python, PHP, C#, Go, Rust, Java, Ruby, Kotlin, Swift. Everything
 * else, and any language whose runtime, grammar or query fails to load, is read by the
 * line-regex extractor (`../symbols.ts`) — so the index never loses a file to a missing wasm.
 *
 * Why: the regex extractor is line-anchored by design (it must run in the Worker with no
 * dependencies), so a method whose parameter list wraps, a decorated class, or an export
 * spread over lines is invisible to it. A parse tree has none of those blind spots.
 *
 * Node-only (it loads wasm from disk). The grammar table is `grammars.ts`, the wasm loading is
 * `wasmLoader.ts`; the wasm files are found in `wasmDir` (the VS Code bundle copies them to
 * `out/tree-sitter`) or, without one, resolved from this package's installs (`treeSitterFiles.ts`).
 */

import { retryingLoad } from "./retryingLoad.js";
import { CAPTURE_KINDS, grammarOf, isExported, KIND_PRIORITY, treeSitterLanguageOf, type Grammar } from "../grammars.js";
import { loadGrammar, wasmLocator, type TreeSitterNode, type TsParser, type TsQuery, type TsTree } from "./wasmLoader.js";
import { extractSymbols } from "../symbols.js";
import { MAX_SYMBOLS_PER_FILE, type CodeSymbol, type DefinitionSpan, type SymbolKind } from "../symbolTypes.js";

export interface TreeSitterExtractorOptions {
  /** Directory holding `web-tree-sitter.wasm` and the `tree-sitter-<lang>.wasm` grammars. */
  wasmDir?: string;
  /** Larger files are read by the regex extractor — a parse is not worth a generated bundle. */
  maxParseBytes?: number;
}

/**
 * What the JS/TS query does not capture, read from the regex extractor and unioned into a
 * parsed file's symbols: a `namespace` / `declare module` and the declarations exported
 * inside it (an indented `export`, never under `program`), an abstract method SIGNATURE
 * (no body), and an `export var`.
 */
function queryBlindSpot(symbol: CodeSymbol, lineText: string): boolean {
  if (symbol.kind === "module") return true;
  if (symbol.kind === "method") return /\babstract\b/.test(lineText);
  return /^\s+export\b/.test(lineText) || /^\s*export\s+(?:declare\s+)?var\b/.test(lineText);
}

/**
 * Parses one JS/TS file with its grammar and hands the `program` node to `read`; the tree and
 * parser are freed afterwards. Undefined when the file is not JS/TS or the grammar cannot load.
 */
export async function parseJsTs<T>(relPath: string, content: string, read: (root: TreeSitterNode) => T, opts: Pick<TreeSitterExtractorOptions, "wasmDir"> = {}): Promise<T | undefined> {
  if (grammarOf(relPath)?.family !== "js") return undefined;
  return parseSource(relPath, content, (root) => read(root), opts);
}

/**
 * Parses one file with its grammar, any supported language (PRD 41 §B3 fact extraction), and hands the root node and
 * the language ({@link treeSitterLanguageOf}) to `read`; the tree and parser are freed afterwards. Undefined when the
 * path has no grammar or it cannot load.
 */
export async function parseSource<T>(
  relPath: string, content: string, read: (root: TreeSitterNode, language: string) => T, opts: Pick<TreeSitterExtractorOptions, "wasmDir"> = {},
): Promise<T | undefined> {
  const grammar = grammarOf(relPath);
  const language = treeSitterLanguageOf(relPath);
  const locator = wasmLocator(opts.wasmDir);
  if (!grammar || !language || !locator) return undefined;
  const loaded = await loadGrammar(locator, grammar.wasm);
  if (!loaded) return undefined;
  const parser = new loaded.Parser();
  let tree: TsTree | null = null;
  try {
    parser.setLanguage(loaded.lang);
    tree = parser.parse(content);
    return tree ? read(tree.rootNode, language) : undefined;
  } finally {
    tree?.delete();
    parser.delete();
  }
}

/**
 * A SymbolExtractor-shaped tree-sitter extractor. Lazy: nothing loads until the
 * first file of a supported language; each grammar loads once, and a failure is
 * remembered for `LOAD_RETRY_MS` — a missing wasm costs one attempt per window, the
 * regex extractor reads meanwhile — then retried.
 */
export function treeSitterSymbolExtractor(opts: TreeSitterExtractorOptions = {}): {
  readonly id: string;
  extract(relPath: string, content: string): Promise<CodeSymbol[]>;
  extractSpans(relPath: string, content: string): Promise<DefinitionSpan[]>;
} {
  const maxParseBytes = opts.maxParseBytes ?? 400_000;
  // One parser per grammar, reused: parsing is synchronous, so concurrent extracts never
  // share it mid-parse, and a parser per file would leak wasm memory.
  const languages = retryingLoad<{ parser: TsParser; query: TsQuery }>();
  const locator = wasmLocator(opts.wasmDir);

  const language = (g: Grammar): Promise<{ parser: TsParser; query: TsQuery } | null> =>
    languages(`${g.wasm}
${g.query}`, async () => {
      if (!locator) return null;
      const grammar = await loadGrammar(locator, g.wasm);
      if (!grammar) return null;
      const parser = new grammar.Parser();
      parser.setLanguage(grammar.lang);
      return { parser, query: grammar.query(g.query) };
    });

  async function extractSpans(relPath: string, content: string): Promise<DefinitionSpan[]> {
    const grammar = grammarOf(relPath);
    if (!grammar || content.length > maxParseBytes) return extractSymbols(relPath, content);
    const loaded = await language(grammar);
    if (!loaded) return extractSymbols(relPath, content);
    let tree: TsTree | null = null;
    try {
      tree = loaded.parser.parse(content);
      if (!tree) return extractSymbols(relPath, content);
      const lines = content.split(/\r?\n/);
      const byNode = new Map<string, DefinitionSpan>();
      for (const { name: kind, node } of loaded.query.captures(tree.rootNode)) {
        if (!CAPTURE_KINDS.has(kind as SymbolKind)) continue;
        const line = node.startPosition.row + 1;
        const name = node.text;
        const key = `${line}:${name}`;
        const prior = byNode.get(key);
        if (prior && (KIND_PRIORITY[kind as SymbolKind] ?? 2) <= (KIND_PRIORITY[prior.kind] ?? 2)) continue;
        const lineText = lines[line - 1] ?? "";
        const span = definitionNode(node);
        const startLine = span.startPosition.row + 1;
        const endLine = Math.max(startLine, span.endPosition.row + (span.endPosition.column > 0 ? 1 : 0));
        byNode.set(key, { name, kind: kind as SymbolKind, line, startLine, endLine, exported: isExported(grammar.family, name, lineText) });
      }
      if (grammar.family === "js") {
        for (const symbol of extractSymbols(relPath, content)) {
          const key = `${symbol.line}:${symbol.name}`;
          if (!byNode.has(key) && queryBlindSpot(symbol, lines[symbol.line - 1] ?? "")) byNode.set(key, symbol);
        }
      }
      return [...byNode.values()].sort((a, b) => a.line - b.line).slice(0, MAX_SYMBOLS_PER_FILE);
    } catch {
      return extractSymbols(relPath, content);
    } finally {
      tree?.delete();
    }
  }
  return {
    id: "tree-sitter-1",
    extractSpans,
    async extract(relPath, content) {
      return (await extractSpans(relPath, content)).map(({ startLine: _start, endLine: _end, ...symbol }) => symbol);
    },
  };
}

function definitionNode(name: TreeSitterNode): TreeSitterNode {
  let node = name.parent ?? name;
  // Include an exported variable's declaration and the decorators or exports wrapping it.
  while (node.parent && (
    node.type === "variable_declarator" ||
    node.parent.type === "export_statement" ||
    node.parent.type === "decorated_definition"
  )) node = node.parent;
  return node;
}
