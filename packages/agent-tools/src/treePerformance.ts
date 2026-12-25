import type { SourceReport } from "./sourcePerformance.js";

/** The slice of a tree-sitter node these checks read. `@builderforce/code`'s nodes satisfy it. */
export interface SourceTreeNode {
  readonly type: string;
  readonly text: string;
  readonly startIndex: number;
  readonly startPosition: { row: number };
  readonly hasError: boolean;
  readonly children: SourceTreeNode[];
  readonly namedChildren: SourceTreeNode[];
  childForFieldName(field: string): SourceTreeNode | null;
}
/**
 * The host's tree parser. Loading a grammar needs Node, so this package never imports one: a Node host passes
 * `duplicateSyntaxPort()` (`@builderforce/code/parse/node`). Undefined when the path has no grammar or it cannot load.
 */
export type SourceTreeParse = <T>(path: string, source: string, read: (root: SourceTreeNode) => T) => Promise<T | undefined>;
type Node = SourceTreeNode;

const scopes = new Set(["function_item","function_definition","method_definition","function_declaration","method_declaration","constructor_declaration"]);
const loops = new Set(["for_statement","for_expression","foreach_statement","for_range_loop","enhanced_for_statement","while_statement","while_expression","loop_expression","do_statement","list_comprehension","set_comprehension","dictionary_comprehension","generator_expression"]);
const calls = new Set(["call","call_expression","invocation_expression","method_invocation","function_call_expression","member_call_expression","scoped_call_expression"]);
const queries = new Set(["query","queryrow","querycontext","execute","executequery","executenonquery","fetchone","fetchall","findbyid","findasync","firstordefaultasync","mysqli_query","pg_query","sqlite3_step"]);
const scans = new Set(["in_array","array_search","indexof","index","contains","any","in","linear_search","strstr","memchr"]);
const sorts = new Set(["sort","sorted","sort_by","sort_unstable","qsort","orderby"]);
const allocation = new Set(["malloc","calloc","realloc","make","collect","tolist","toarray","to_vec","list","array_merge","copy"]);
const wrappers = new Set(["identifier","name","field_identifier","generic_function","template_function","function_declarator","attribute","member_access_expression","field_expression","selector_expression","qualified_identifier"]);
function identifier(node: Node | null): string {
  for (let i=0; i<8 && node && wrappers.has(node.type); i++) {
    if (["identifier","name","field_identifier"].includes(node.type)) return node.text.slice(0,80);
    const child: Node | null = node.childForFieldName("name") ?? node.childForFieldName("field") ??
      node.childForFieldName("attribute") ?? node.childForFieldName("function") ?? node.childForFieldName("declarator");
    node = child;
  }
  return "";
}
function inspect(root: Node, ext: string): SourceReport | undefined {
  if (root.hasError) return undefined;
  const report: SourceReport = { truncated:false, scopes:[], operations:[], findings:[] };
  let visited = 0;
  function enter(name: string,line: number) {
    const row = {name,line,modeledGrowth:"unmeasured"};
    report.scopes.push(row);
    return { row, power:0, sort:false };
  }
  function walk(n: Node, scope: ReturnType<typeof enter>, depth: number, nesting: number) {
    if (report.truncated) return;
    if (++visited > 24000 || nesting > 192 || report.operations.length >= 128 || report.findings.length >= 64 || report.scopes.length >= 64) {
      report.truncated = true;
      return;
    }
    const line = n.startPosition.row + 1;
    if (scopes.has(n.type)) {
      scope = enter(identifier(n.childForFieldName("name") ?? n.childForFieldName("declarator")) || "anonymous",line);
      depth = 0;
    }
    const location = {scope:scope.row.name,line};
    function risk(rule: string, advice: string) { report.findings.push({...location,rule,advice}); }
    function record(operation: string,cost: string,linear = false,sort = false) {
      report.operations.push({...location,operation,cost,iterations:depth});
      const power = depth + Number(linear);
      if (power > scope.power || (power === scope.power && sort)) {
        scope.power = power;
        scope.sort = sort;
        scope.row.modeledGrowth = "O(n" + (power > 1 ? "^"+power : "") + (sort ? " log n" : "") + ")";
      }
    }
    const loop = loops.has(n.type);
    if (loop) {
      record("loop","O(n)",true);
      if (depth) risk("nested-loop","Check bounds and consider a keyed join if order and duplicate semantics permit.");
    }
    if (depth && ["await","await_expression"].includes(n.type)) risk("serial-await","Check dependencies before batching independent work with bounded concurrency.");
    if (depth && n.type === "go_statement") risk("fan-out","Limit goroutines and ensure cancellation and ownership of channel closure.");
    if (depth && ["new_expression","object_creation_expression","array_creation_expression"].includes(n.type))
      risk("allocation","Check object lifetime and allocation pressure inside the loop.");
    const membership = ext === "py" && n.type === "comparison_operator" && n.children.some(c => c.type === "in" || c.type === "not in");
    if (calls.has(n.type) || membership) {
      const method = membership ? "in" : identifier(n.childForFieldName("name") ?? n.childForFieldName("function")).toLowerCase();
      if (queries.has(method) || (ext === "cs" && method === "find")) {
        record(method,"one possible DB call");
        if (depth) risk("query-in-loop","Confirm N+1 with query counts. Batch independent keys and inspect the query plan.");
      } else if (scans.has(method) || (ext === "cpp" && method === "find")) {
        record(method,"O(n) for sequential collections",true);
        if (depth) risk("repeated-scan","Check receiver type. For linear membership use a hash index with O(n) space or binary search on sorted input.");
      } else if (sorts.has(method)) {
        record(method,"O(n log n) comparison sort",true,true);
        if (depth) risk("repeated-traversal","Hoist sorting if inputs are stable.");
      } else if (depth && (method === "array_shift" || method === "pop_front_array")) {
        record(method,"O(n)",true);
        risk("queue","Use a deque for repeated removals from the front.");
      } else if (allocation.has(method) || (ext === "rs" && method === "clone")) {
        record(method,"possible allocation or copy");
        if (depth) risk(method === "clone" ? "clone" : "allocation",method === "clone" ?
          "Check Clone cost. Borrow when ownership permits." : "Check repeated allocation or materialization. Consider bounded reuse or streaming.");
      } else if (ext === "cs" && ["wait","getresult"].includes(method)) {
        risk("blocking","Check synchronous waits on tasks and use await when appropriate.");
      } else if (depth && ["lock","acquire"].includes(method)) risk("contention","Check lock duration and contention across iterations.");
    }
    const body = loop ? n.childForFieldName("body") : null;
    for (const child of n.namedChildren) {
      const repeated = loop && (!body || child.startIndex === body.startIndex || child.type === "condition_clause");
      walk(child,scope,depth + Number(repeated),nesting+1);
      if (report.truncated) break;
    }
  }
  walk(root,enter("module",1),0,0);
  return report;
}

export async function analyzeTree(ext: string, source: string, parse: SourceTreeParse) {
  const text = ext === "php" && !source.includes("<?") ? "<?php " + source : source;
  return parse("input."+ext,text,root => inspect(root,ext));
}
