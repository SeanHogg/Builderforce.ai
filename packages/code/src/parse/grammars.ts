/**
 * The grammar registry, as DATA: which tree-sitter grammar reads which file extension, the
 * definition query each grammar runs, and the visibility rule of its language family. No I/O and
 * no wasm loading here — the loader (`node/wasmLoader.ts`) and the extractor (`node/node-tree-sitter.ts`)
 * read this table, and so do the runtime-neutral duplicate detector (`/duplicates`) and the bundlers
 * that copy the wasm files (`TREE_SITTER_GRAMMAR_WASMS`). Runtime-neutral: no `node:` import, so a
 * Worker or browser host may read it (`node/index.ts` re-exports it for the Node subpath).
 * Adding a language is one query plus one row in {@link GRAMMAR_BY_EXT}; nothing else lists grammars.
 */

import type { SymbolKind } from "./symbolTypes.js";

/**
 * The grammar package versions every tree-sitter reading is built from. Constants (a bundled host cannot read `package.json`
 * at run time); `grammars.test.ts` (and agent-tools' `node-file-facts.test.ts`) hold them to the installed packages, so a
 * dependency bump that forgets them fails. `tree-sitter-wasms` ships EVERY grammar in one package, so its version is every
 * language's grammar version.
 */
export const TREE_SITTER_WASMS_VERSION = "0.1.13";
export const WEB_TREE_SITTER_VERSION = "0.22.6";
/** Both versions as one tag: a cache of anything read from a tree-sitter parse keys on it. */
export const TREE_SITTER_GRAMMAR_VERSION = `tree-sitter-wasms@${TREE_SITTER_WASMS_VERSION}+web-tree-sitter@${WEB_TREE_SITTER_VERSION}`;

export type Family = "js" | "python" | "go" | "rust" | "oo" | "c";

export interface Grammar { wasm: string; family: Family; query: string }

const JS_COMMON = `
(program (function_declaration name: (identifier) @function))
(program (export_statement (function_declaration name: (identifier) @function)))
(program (generator_function_declaration name: (identifier) @function))
(program (export_statement (generator_function_declaration name: (identifier) @function)))
(program (class_declaration name: (_) @class))
(program (export_statement (class_declaration name: (_) @class)))
(program (lexical_declaration (variable_declarator name: (identifier) @const)))
(program (export_statement (lexical_declaration (variable_declarator name: (identifier) @const))))
(program (variable_declaration (variable_declarator name: (identifier) @const)))
(class_body (method_definition name: (_) @method))
`;
const TS_EXTRA = `
(program (abstract_class_declaration name: (_) @class))
(program (export_statement (abstract_class_declaration name: (_) @class)))
(program (interface_declaration name: (_) @interface))
(program (export_statement (interface_declaration name: (_) @interface)))
(program (type_alias_declaration name: (_) @type))
(program (export_statement (type_alias_declaration name: (_) @type)))
(program (enum_declaration name: (_) @enum))
(program (export_statement (enum_declaration name: (_) @enum)))
`;
const PYTHON = `
(module (function_definition name: (identifier) @function))
(module (decorated_definition definition: (function_definition name: (identifier) @function)))
(module (class_definition name: (identifier) @class))
(module (decorated_definition definition: (class_definition name: (identifier) @class)))
(class_definition body: (block (function_definition name: (identifier) @method)))
(class_definition body: (block (decorated_definition definition: (function_definition name: (identifier) @method))))
`;
const GO = `
(function_declaration name: (identifier) @function)
(method_declaration name: (field_identifier) @method)
(type_spec name: (type_identifier) @struct type: (struct_type))
(type_spec name: (type_identifier) @interface type: (interface_type))
(type_spec name: (type_identifier) @type)
`;
const RUST = `
(function_item name: (identifier) @function)
(impl_item body: (declaration_list (function_item name: (identifier) @method)))
(trait_item body: (declaration_list (function_item name: (identifier) @method)))
(struct_item name: (type_identifier) @struct)
(enum_item name: (type_identifier) @enum)
(trait_item name: (type_identifier) @trait)
(mod_item name: (identifier) @module)
(type_item name: (type_identifier) @type)
`;
const JAVA = `
(class_declaration name: (identifier) @class)
(interface_declaration name: (identifier) @interface)
(enum_declaration name: (identifier) @enum)
(method_declaration name: (identifier) @method)
`;
const CSHARP = `
(class_declaration name: (identifier) @class)
(interface_declaration name: (identifier) @interface)
(enum_declaration name: (identifier) @enum)
(struct_declaration name: (identifier) @struct)
(method_declaration name: (identifier) @method)
`;
const PHP = `
(function_definition name: (name) @function)
(class_declaration name: (name) @class)
(interface_declaration name: (name) @interface)
(trait_declaration name: (name) @trait)
(method_declaration name: (name) @method)
`;
const RUBY = `
(program (method name: (_) @function))
(program (class name: (_) @class))
(program (module name: (_) @module))
(module body: (body_statement (class name: (_) @class)))
(module body: (body_statement (module name: (_) @module)))
(module body: (body_statement [(method name: (_) @method) (singleton_method name: (_) @method)]))
(class body: (body_statement [(method name: (_) @method) (singleton_method name: (_) @method)]))
`;
// The Kotlin grammar has no field names: a definition's name is its first direct identifier child.
const KOTLIN = `
(source_file (function_declaration (simple_identifier) @function))
(source_file (class_declaration (type_identifier) @class))
(source_file (object_declaration (type_identifier) @class))
(source_file (type_alias . (type_identifier) @type))
(class_body (function_declaration (simple_identifier) @method))
(class_body (class_declaration (type_identifier) @class))
`;
const SWIFT = `
(source_file (function_declaration name: (_) @function))
(source_file (class_declaration name: (type_identifier) @class))
(source_file (protocol_declaration name: (type_identifier) @interface))
(source_file (typealias_declaration . (type_identifier) @type))
(class_body (function_declaration name: (_) @method))
(enum_class_body (function_declaration name: (_) @method))
(protocol_body (protocol_function_declaration name: (_) @method))
`;
// C and C++: a function's name sits inside its declarator (a pointer-returning one a level deeper); a type needs a body.
const C_COMMON = `
(function_definition declarator: (function_declarator declarator: (identifier) @function))
(function_definition declarator: (pointer_declarator declarator: (function_declarator declarator: (identifier) @function)))
(struct_specifier name: (type_identifier) @struct body: (_))
(enum_specifier name: (type_identifier) @enum body: (_))
`;
const C = C_COMMON + `
(type_definition declarator: (type_identifier) @type)
`;
const CPP = C_COMMON + `
(function_definition declarator: (function_declarator declarator: (qualified_identifier name: (identifier) @method)))
(function_definition declarator: (function_declarator declarator: (field_identifier) @method))
(function_definition declarator: (reference_declarator (function_declarator declarator: (identifier) @function)))
(function_definition declarator: (reference_declarator (function_declarator declarator: (qualified_identifier name: (identifier) @method))))
(function_definition declarator: (reference_declarator (function_declarator declarator: (field_identifier) @method)))
(class_specifier name: (type_identifier) @class body: (_))
(namespace_definition name: (namespace_identifier) @module)
`;

const TYPESCRIPT: Grammar = { wasm: "tree-sitter-typescript.wasm", family: "js", query: JS_COMMON + TS_EXTRA };
const JAVASCRIPT: Grammar = { wasm: "tree-sitter-javascript.wasm", family: "js", query: JS_COMMON };
const KOTLIN_GRAMMAR: Grammar = { wasm: "tree-sitter-kotlin.wasm", family: "oo", query: KOTLIN };
const CPP_GRAMMAR: Grammar = { wasm: "tree-sitter-cpp.wasm", family: "c", query: CPP };

export const GRAMMAR_BY_EXT: Readonly<Record<string, Grammar>> = {
  ts: TYPESCRIPT, mts: TYPESCRIPT, cts: TYPESCRIPT,
  tsx: { wasm: "tree-sitter-tsx.wasm", family: "js", query: JS_COMMON + TS_EXTRA },
  js: JAVASCRIPT, jsx: JAVASCRIPT, mjs: JAVASCRIPT, cjs: JAVASCRIPT,
  py: { wasm: "tree-sitter-python.wasm", family: "python", query: PYTHON },
  go: { wasm: "tree-sitter-go.wasm", family: "go", query: GO },
  rs: { wasm: "tree-sitter-rust.wasm", family: "rust", query: RUST },
  java: { wasm: "tree-sitter-java.wasm", family: "oo", query: JAVA },
  cs: { wasm: "tree-sitter-c_sharp.wasm", family: "oo", query: CSHARP },
  php: { wasm: "tree-sitter-php.wasm", family: "oo", query: PHP },
  rb: { wasm: "tree-sitter-ruby.wasm", family: "oo", query: RUBY },
  kt: KOTLIN_GRAMMAR, kts: KOTLIN_GRAMMAR,
  swift: { wasm: "tree-sitter-swift.wasm", family: "oo", query: SWIFT },
  // C and C++ rows: a DECISION, not a side effect of the duplicate detector. These rows turn on tree-sitter symbol extraction
  // for C/C++ in EVERY host that reads this table (the code index, the repo map, the duplicate detector). File facts stay off
  // for them: agent-tools' FILE_FACTS_LANGUAGES lists only JS/TS and Python. Pinned by `node/cGrammars.decision.test.ts` (symbols on)
  // and agent-tools' `node-file-facts.cFamily.test.ts` (facts off).
  c: { wasm: "tree-sitter-c.wasm", family: "c", query: C },
  // A `.h` header is read as C++: the C++ grammar parses a C header too, the C grammar rejects a class.
  cpp: CPP_GRAMMAR, cc: CPP_GRAMMAR, cxx: CPP_GRAMMAR, hpp: CPP_GRAMMAR, hh: CPP_GRAMMAR, hxx: CPP_GRAMMAR, h: CPP_GRAMMAR,
};

/** Every grammar wasm this extractor can use — the list a bundler copies. */
export const TREE_SITTER_GRAMMAR_WASMS: readonly string[] = [...new Set(Object.values(GRAMMAR_BY_EXT).map((g) => g.wasm))];
/** The web-tree-sitter runtime's own wasm. */
export const TREE_SITTER_RUNTIME_WASM = "tree-sitter.wasm";

/** The capture names a query may use — one per {@link SymbolKind} the grammars produce. */
export const CAPTURE_KINDS: ReadonlySet<SymbolKind> = new Set<SymbolKind>(["function", "method", "class", "interface", "type", "enum", "const", "struct", "trait", "module"]);
/** When one node is captured by two patterns, the more specific kind wins. */
export const KIND_PRIORITY: Partial<Record<SymbolKind, number>> = { type: 0, function: 1 };

/** The lower-cased extension of a path (posix or windows separators), without the dot. */
export function extOf(rel: string): string {
  const base = rel.replace(/\\/g, "/").split("/").pop() ?? "";
  const dot = base.lastIndexOf(".");
  return dot > 0 ? base.slice(dot + 1).toLowerCase() : "";
}

/** The grammar that reads a path, undefined for a language without one. */
export function grammarOf(relPath: string): Grammar | undefined {
  return GRAMMAR_BY_EXT[extOf(relPath)];
}

/** The tree-sitter language of a path's grammar (`typescript`, `tsx`, `javascript`, `python`, `c_sharp`, …), named by its wasm; undefined without one. */
export function treeSitterLanguageOf(relPath: string): string | undefined {
  return grammarOf(relPath)?.wasm.replace(/^tree-sitter-/, "").replace(/\.wasm$/, "");
}

/** Visibility from the definition's own line, by the family's convention. */
export function isExported(family: Family, name: string, line: string): boolean {
  switch (family) {
    case "js": return /^\s*export\b/.test(line);
    case "python": return !name.startsWith("_");
    case "go": return /^[A-Z]/.test(name);
    case "rust": return /\bpub\b/.test(line);
    case "oo": return !/\bprivate\b/.test(line);
    case "c": return !/\bstatic\b/.test(line);
  }
}
