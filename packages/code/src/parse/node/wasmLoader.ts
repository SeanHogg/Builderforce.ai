/**
 * Loads the web-tree-sitter runtime and its grammars from disk (Node-only). The runtime and each
 * grammar are initialised once; a failure is retried after `LOAD_RETRY_MS` (`retryingLoad.ts`), so one
 * transient load error never disables tree-sitter for the session. Which grammar a file needs is
 * `grammars.ts`; what to do with the parse tree is `node-tree-sitter.ts`.
 */

import * as path from "node:path";
import { fileURLToPath } from "node:url";
import { retryingLoad } from "./retryingLoad.js";
import { installedTreeSitterFiles } from "./treeSitterFiles.js";
import { TREE_SITTER_RUNTIME_WASM } from "../grammars.js";

/** The structural slice of web-tree-sitter this package uses (≥0.25 API). Indices are UTF-16 (JS string) offsets. */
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
/** A loaded grammar: opaque here, handed to `setLanguage` and the `Query` constructor. */
export interface TsLanguage { readonly abiVersion: number }
export interface TsTree { rootNode: TreeSitterNode; delete(): void }
/** `parse` is null only without a language (never here: a parser is used after `setLanguage`). */
export interface TsParser { setLanguage(lang: TsLanguage): void; parse(source: string): TsTree | null; delete(): void }
export interface TsParserCtor {
  new (): TsParser;
  init(opts?: { locateFile?: (name: string, dir: string) => string }): Promise<void>;
}
/** The web-tree-sitter module: ≥0.25 exports `Parser`, `Language` and `Query` as named classes. */
interface TsModule {
  Parser: TsParserCtor;
  Language: { load(input: string): Promise<TsLanguage> };
  Query: new (lang: TsLanguage, source: string) => TsQuery;
}
/** One grammar: the parser class, the language and its query compiler. */
export interface LoadedGrammar { Parser: TsParserCtor; lang: TsLanguage; query(source: string): TsQuery }

export interface WasmLocator { runtime: string; grammar: (file: string) => string }

/** The wasm locations: an explicit directory, else this package's installed deps. */
export function wasmLocator(wasmDir?: string): WasmLocator | null {
  if (wasmDir) return { runtime: path.join(wasmDir, TREE_SITTER_RUNTIME_WASM), grammar: (f) => path.join(wasmDir, f) };
  try {
    // This module is src/parse/node/wasmLoader.ts: packages/code is three directories up.
    return installedTreeSitterFiles(path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../.."));
  } catch {
    return null;
  }
}

/** The web-tree-sitter runtime, initialised once per runtime wasm; null when it cannot load. */
const runtimes = retryingLoad<TsModule>();
function loadRuntime(runtimeWasm: string): Promise<TsModule | null> {
  return runtimes(runtimeWasm, async () => {
    const mod = (await import("web-tree-sitter")) as unknown as TsModule;
    await mod.Parser.init({ locateFile: () => runtimeWasm });
    return mod;
  });
}

/** A grammar, loaded once per wasm path; null when it cannot load (retried like the runtime). */
const grammars = retryingLoad<LoadedGrammar>();
export function loadGrammar(locator: WasmLocator, wasm: string): Promise<LoadedGrammar | null> {
  const file = locator.grammar(wasm);
  return grammars(file, async () => {
    const runtime = await loadRuntime(locator.runtime);
    if (!runtime) return null;
    const lang = await runtime.Language.load(file);
    return { Parser: runtime.Parser, lang, query: (source) => new runtime.Query(lang, source) };
  });
}
