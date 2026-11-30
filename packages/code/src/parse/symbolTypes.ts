/**
 * The symbol vocabulary every parser in `/parse` speaks: what a definition is, what one looks like, and the
 * per-file cap. The regex fallback (`symbols.ts`) and the tree-sitter extractor (`node/node-tree-sitter.ts`)
 * both produce these shapes, so a consumer never learns which parser read a file. Pure types and constants.
 */

/** What a definition is. `heading` is a Markdown section, `table` a SQL object. */
export type SymbolKind =
  | "function"
  | "method"
  | "field"
  | "class"
  | "interface"
  | "type"
  | "enum"
  | "const"
  | "struct"
  | "trait"
  | "module"
  | "table"
  | "heading";

/** The kinds a caller may filter on — every {@link SymbolKind}, as a list for schemas. */
export const SYMBOL_KINDS: readonly SymbolKind[] = [
  "function", "method", "field", "class", "interface", "type", "enum", "const",
  "struct", "trait", "module", "table", "heading",
];

/** One definition found in a file. `line` is 1-based. */
export interface CodeSymbol {
  name: string;
  kind: SymbolKind;
  line: number;
  /** Visible outside its file/module (an `export`, a capitalised Go name, a `pub` item…). */
  exported: boolean;
  /**
   * The type a member belongs to: the class of a JS/TS or Python method, the receiver type of a Go
   * method, the target of a Rust `impl` (or the `trait` an item is declared in). Absent on a
   * top-level definition and in languages whose members are not attributed.
   */
  container?: string;
  /**
   * A CALLBACK OWNER (`callbackOwners.ts`): a `function` that is the inline callback of a top-level statement (a route
   * handler, a listener), named after its call (`routes.post "/me"`). Called by its framework, never by name.
   */
  callback?: true;
}

/** A definition with the line span of its whole body (what the chunker cuts on). */
export interface DefinitionSpan extends CodeSymbol {
  /** Undefined when only the fallback can identify the definition. */
  startLine?: number;
  endLine?: number;
}

/** Definitions returned per file — a generated or data file must not flood a map. */
export const MAX_SYMBOLS_PER_FILE = 400;
