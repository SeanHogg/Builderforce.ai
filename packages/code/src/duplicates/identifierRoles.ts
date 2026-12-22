/**
 * identifierRoles.ts - the PORT between a parser and the duplicate detector: what role each identifier of a file plays,
 * read from the parser's AST (oxc's ESTree), never guessed from the tokens around it. Runtime-neutral: this module imports
 * no parser; a host binds `parse` (native oxc in Node, oxc's wasm build in a Worker or browser) and hands the result in.
 *
 * Roles, by the identifier's START offset:
 *   literal  a name that is part of the API surface and is kept as written: a member after `.`, an object / type-literal /
 *            interface / enum key (a shorthand property too: `{ count }` and `const { count } = row` keep `count`), a JSX tag
 *            or attribute name, a label, a `case` constant, the right side of a qualified type name.
 *   binding  every other identifier: a local, a parameter, a declaration name (function, class, variable, class-body member,
 *            parameter property), a type name, and any reference to them (a global such as `console` or an imported name
 *            included). These become positional placeholders.
 * An identifier in neither set (a JSX text word, a reserved word) is not an identifier the AST names: the normalizer keeps it.
 *
 * `masked` are the ranges whose text is blanked to one `""` token (string literals, regex literals, template QUASIS; a
 * template's expressions stay unmasked) and `comments` the ranges that vanish. Pure.
 */

/** What a parse must give back: the AST and the comments and errors oxc reports beside it (oxc-parser's `ParseResult`). */
export interface OxcParseResult {
  program: unknown;
  comments: ReadonlyArray<{ start: number; end: number }>;
  errors: ReadonlyArray<{ message: string }>;
}

/** The host's parser binding: `path` picks the language (`.ts`, `.tsx`, `.js`...). */
export type ParseProgram = (path: string, source: string) => OxcParseResult | Promise<OxcParseResult>;

export interface IdentifierRoles {
  /** Start offsets of identifiers kept by name. */
  literal: Set<number>;
  /** Function start and executable body start, in source order. */
  bodies?: Array<[number, number, number]>;
  /** Imported symbols denote dependencies, even when imported under an alias. */
  imports?: Map<string, string>;
  literalEnds?: Map<number, number>;
  /** Start offsets of identifiers that become placeholders. */
  binding: Set<number>;
  /** Sorted, disjoint `[start, end)` ranges of strings, regexes and template quasis. */
  masked: Array<[number, number]>;
  /** Sorted, disjoint `[start, end)` comment ranges. */
  comments: Array<[number, number]>;
}

interface AstNode {
  type: string;
  start: number;
  end: number;
  [key: string]: unknown;
}

const isNode = (value: unknown): value is AstNode =>
  typeof value === "object" && value !== null && typeof (value as AstNode).type === "string";

/**
 * The words oxc really emits as an Identifier node although they name syntax, not a variable: `const` (`as const`), `import` and
 * `new` (`import.meta`, `new.target`), `this` (a `this` parameter) and `undefined`. Such a node is no binding.
 */
const NOT_A_NAME: ReadonlySet<string> = new Set(["const", "import", "new", "this", "undefined"]);

/** Is the identifier at `parent[key]` a name kept as written (see the module comment)? */
function isLiteralPosition(parent: AstNode | undefined, key: string): boolean {
  if (parent === undefined) return false;
  const computed = parent.computed === true;
  switch (parent.type) {
    case "MemberExpression": return key === "property" && !computed;
    case "Property":
    case "TSPropertySignature":
    case "TSMethodSignature": return key === "key" && !computed;
    case "TSEnumMember": return key === "id" && !computed;
    case "TSQualifiedName": return key === "right";
    // `constructor` is the language's name for a class's constructor, not a name the author chose: renaming the class keeps it.
    case "MethodDefinition": return key === "key" && !computed && parent.kind === "constructor";
    case "MetaProperty": return key === "property";
    case "LabeledStatement":
    case "BreakStatement":
    case "ContinueStatement": return key === "label";
    default: return false;
  }
}

/** A string or regex literal: its text is masked. */
const isMaskedLiteral = (node: AstNode): boolean =>
  node.type === "Literal" && (typeof node.value === "string" || node.regex !== undefined);

/** The leftmost identifier of `start` following `field` while the node is a `link` (`A.b.c` → `A`; `A.B` as a type name → `A`). */
function leftmostIdentifier(start: unknown, link: string, field: string): AstNode | undefined {
  let node = start;
  while (isNode(node) && node.type === link) node = node[field];
  return isNode(node) && node.type === "Identifier" ? node : undefined;
}

/**
 * The identifier a node keeps as written because the AST names it after a dot of something that is not a local: the leftmost name of
 * a `case` test (`case A:` and `case A.b:` both name `A`) and of an `import('x').A.B` qualifier (every name there is a member of `x`).
 */
function keptLeftmost(node: AstNode): AstNode | undefined {
  if (node.type === "SwitchCase") return leftmostIdentifier(node.test, "MemberExpression", "object");
  if (node.type === "TSImportType") return leftmostIdentifier(node.qualifier, "TSQualifiedName", "left");
  return undefined;
}

/**
 * Template quasis, computed from the literal and its expressions so `.js` and `.ts` agree (a `.js` TemplateElement range excludes
 * its delimiters, a `.ts` one includes them): quasi i runs from the previous expression's end (the literal's start for the first) to the
 * next expression's start (the literal's end for the last), so the backticks, `${` and `}` produce no tokens of their own.
 */
function quasiRanges(template: AstNode): Array<[number, number]> {
  const expressions = (template.expressions ?? template.types) as AstNode[] | undefined;
  if (!Array.isArray(template.quasis) || !Array.isArray(expressions)) return [];
  const last = expressions.length;
  return template.quasis.map((_, i): [number, number] => [
    i === 0 ? template.start : expressions[i - 1]!.end,
    i === last ? template.end : expressions[i]!.start,
  ]);
}

const byStart = (a: readonly [number, number], b: readonly [number, number]): number => a[0] - b[0];

/**
 * The roles of every identifier of one parsed file, and the ranges to blank. `source` bounds the ranges. One walk of the AST;
 * a child is classified from its parent and the field it sits in, so a local named `type`, `get` or `set` is a binding.
 */
export function identifierRoles(result: OxcParseResult, source: string): IdentifierRoles {
  const roles: IdentifierRoles = { literal: new Set(), binding: new Set(), masked: [], comments: [] };
  const bodies: Array<[number, number, number]> = [];
  const imports = new Map<string, string>();
  const clamp = (start: number, end: number): [number, number] => [Math.max(0, start), Math.min(source.length, end)];
  for (const comment of result.comments) roles.comments.push(clamp(comment.start, comment.end));

  const stack: Array<{ node: AstNode; parent: AstNode | undefined; key: string }> = [];
  if (isNode(result.program)) stack.push({ node: result.program, parent: undefined, key: "" });
  while (stack.length > 0) {
    const { node, parent, key } = stack.pop()!;
    if ((node.type === "FunctionDeclaration" || node.type === "FunctionExpression" || node.type === "ArrowFunctionExpression") && isNode(node.body)) {
      bodies.push([node.start, node.body.start, node.body.end]);
    }
    if (node.type === "ImportSpecifier" && isNode(node.local) && isNode(node.imported)) {
      imports.set(String(node.local.name), String(node.imported.name));
    }
    if (node.type === "JSXIdentifier") roles.literal.add(node.start);
    else if (node.type === "Identifier" || node.type === "PrivateIdentifier") {
      if (isLiteralPosition(parent, key)) roles.literal.add(node.start);
      else if (!(typeof node.name === "string" && NOT_A_NAME.has(node.name))) roles.binding.add(node.start);
    } else if (node.type === "TemplateLiteral" || node.type === "TSTemplateLiteralType") {
      for (const [start, end] of quasiRanges(node)) roles.masked.push(clamp(start, end));
    } else if (isMaskedLiteral(node)) roles.masked.push(clamp(node.start, node.end));
    else {
      const kept = keptLeftmost(node);
      if (kept !== undefined) roles.literal.add(kept.start);
    }
    for (const field of Object.keys(node)) {
      if (field === "type" || field === "start" || field === "end") continue;
      const child = node[field];
      if (Array.isArray(child)) {
        for (const item of child) if (isNode(item)) stack.push({ node: item, parent: node, key: field });
      } else if (isNode(child)) stack.push({ node: child, parent: node, key: field });
    }
  }
  // A shorthand property's key and value are the SAME identifier: the literal reading wins, so it is never a placeholder.
  for (const start of roles.literal) roles.binding.delete(start);
  roles.masked.sort(byStart);
  roles.comments.sort(byStart);
  roles.bodies = bodies.sort((a, b) => a[0] - b[0]);
  roles.imports = imports;
  roles.literalEnds = new Map(roles.masked);
  return roles;
}
