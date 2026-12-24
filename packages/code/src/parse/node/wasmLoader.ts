/**
 * Loads the web-tree-sitter runtime and its grammars from disk (Node-only). The runtime and each
 * grammar are initialised once; a failure is retried after `LOAD_RETRY_MS` (`retryingLoad.ts`), so one
 * transient load error never disables tree-sitter for the session. Which grammar a file needs is
 * `grammars.ts`; what to do with the parse tree is `node-tree-sitter.ts`.
 */

import { createRequire } from "node:module";
import * as path from "node:path";
import { retryingLoad } from "./retryingLoad.js";
import { TREE_SITTER_RUNTIME_WASM } from "../grammars.js";

/** The structural slice of web-tree-sitter this package uses (0.22 API). Indices are UTF-16 (JS string) offsets. */
export interface TreeSitterNode {
  readonly type: string;
  readonly text: string;
  readonly startIndex: number;
  readonly endIndex: number;
  readonly startPosition: { row: number };
  readonly endPosition: { row: number; column: number };
  readonly parent: TreeSitterNode | null;
  readonly hasError: boolean;
  readonly children: TreeSitterNode[];
  readonly namedChildren: TreeSitterNode[];
  childForFieldName(field: string): TreeSitterNode | null;
}
export interface TsQuery { captures(node: TreeSitterNode): Array<{ name: string; node: TreeSitterNode }> }
export interface TsLanguage { query(source: string): TsQuery }
export interface TsTree { rootNode: TreeSitterNode; delete(): void }
export interface TsParser { setLanguage(lang: TsLanguage): void; parse(source: string): TsTree; delete(): void }
export interface TsParserCtor {
  new (): TsParser;
  init(opts?: { locateFile?: (name: string, dir: string) => string }): Promise<void>;
  Language: { load(input: string): Promise<TsLanguage> };
}

export interface WasmLocator { runtime: string; grammar: (file: string) => string }

/** The wasm locations: an explicit directory, else this package's installed deps. */
export function wasmLocator(wasmDir?: string): WasmLocator | null {
  if (wasmDir) return { runtime: path.join(wasmDir, TREE_SITTER_RUNTIME_WASM), grammar: (f) => path.join(wasmDir, f) };
  try {
    const req = createRequire(import.meta.url);
    const runtimeDir = path.dirname(req.resolve("web-tree-sitter"));
    const grammarsDir = path.join(path.dirname(req.resolve("tree-sitter-wasms/package.json")), "out");
    return { runtime: path.join(runtimeDir, TREE_SITTER_RUNTIME_WASM), grammar: (f) => path.join(grammarsDir, f) };
  } catch {
    return null;
  }
}

/** The web-tree-sitter runtime, initialised once per runtime wasm; null when it cannot load. */
const runtimes = retryingLoad<TsParserCtor>();
function loadRuntime(runtimeWasm: string): Promise<TsParserCtor | null> {
  return runtimes(runtimeWasm, async () => {
    const mod = (await import("web-tree-sitter")) as unknown as { default?: TsParserCtor } & TsParserCtor;
    const Parser = (mod.default ?? mod) as TsParserCtor;
    await Parser.init({ locateFile: () => runtimeWasm });
    return Parser;
  });
}

/** A grammar, loaded once per wasm path; null when it cannot load (retried like the runtime). */
const grammars = retryingLoad<{ Parser: TsParserCtor; lang: TsLanguage }>();
export function loadGrammar(locator: WasmLocator, wasm: string): Promise<{ Parser: TsParserCtor; lang: TsLanguage } | null> {
  const file = locator.grammar(wasm);
  return grammars(file, async () => {
    const Parser = await loadRuntime(locator.runtime);
    return Parser ? { Parser, lang: await Parser.Language.load(file) } : null;
  });
}
