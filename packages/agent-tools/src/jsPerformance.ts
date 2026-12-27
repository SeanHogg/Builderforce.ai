/** Structural estimates only. Assume comparable collection sizes n and standard JS methods.
 * Never execute user code or infer heap bytes or query plans from syntax. */
type Node = {
  type: string; name?: string; loc?: { start: { line: number } };
  id?: Node; key?: Node; callee?: Node; property?: Node; object?: Node; arguments?: Node[];
};
import type { Operation, Finding } from "./sourcePerformance.js";
const scans = new Set(["includes","find","findIndex","indexOf","some","every","filter","reduce","map","flatMap","forEach","slice","shift","unshift","splice"]);
const loops = new Set(["ForStatement","ForInStatement","ForOfStatement","WhileStatement","DoWhileStatement"]);
const functions = new Set(["FunctionDeclaration","FunctionExpression","ArrowFunctionExpression","ObjectMethod","ClassMethod","ClassPrivateMethod"]);
const queries = new Set(["query","execute","findUnique","findMany","findFirst","findOne","$queryRaw","prepareStatement"]);
const limit = 64000;

function growth(power: number, sort = false) {
  return "O(" + (power === 0 ? "1" : power === 1 ? "n" : "n^" + power) + (sort ? " log n" : "") + ")";
}

export async function inspectSource(source: string) {
  if (typeof source !== "string" || source.length > limit) throw new Error("Expected at most 64000 source characters");
  const { parse } = await import("./babelParser.js");
  const ast = () => {
    try { return parse(source, { sourceType: "unambiguous", plugins: ["typescript","jsx"] }); }
    catch { return parse(source, { sourceType: "unambiguous", plugins: ["typescript"] }); }
  };
  const operations: Operation[] = [], findings: Finding[] = [];
  const scopes: { name: string; line: number; power: number; sort: boolean }[] = [];
  function enter(name: string, line: number) {
    const scope = { name: name.slice(0,80), line, power: 0, sort: false };
    scopes.push(scope);
    return scope;
  }
  function visit(node: Node, scope: ReturnType<typeof enter>, depth: number, parent?: Node, callback = false) {
    const line = node.loc?.start.line ?? 1;
    if (functions.has(node.type) && !callback) {
      scope = enter(node.id?.name ?? node.key?.name ?? parent?.id?.name ?? "anonymous", line);
      depth = 0;
    }
    function record(operation: string, power = 0, sort = false, cost = growth(power,sort)) {
      operations.push({ scope: scope.name, line, operation, cost, iterations: depth });
      const total = power + depth;
      if (total > scope.power || (total === scope.power && sort)) Object.assign(scope,{ power: total, sort });
    }
    function risk(rule: string, advice: string) {
      findings.push({ scope: scope.name, line, rule, advice });
    }
    let iterates = false;
    if (loops.has(node.type)) {
      record("loop",1);
      if (depth) risk("nested-loop","Check bounds and whether a keyed join preserves ordering and duplicates.");
    }
    if (node.type === "AwaitExpression" && depth) risk("serial-await","Batch independent work with bounded concurrency. Preserve ordered dependencies.");
    if (["ArrayExpression","ObjectExpression","NewExpression"].includes(node.type)) {
      const build = node.type === "NewExpression" && node.arguments?.length && ["Set","Map"].includes(node.callee?.name ?? "");
      record("allocation",build ? 1 : 0,false,build ? "O(n)" : "one site");
      if (depth) risk("allocation","Check object lifetimes. Hoist invariant allocations only when sharing is safe.");
    }
    if (node.type === "CallExpression" || node.type === "OptionalCallExpression") {
      const method = node.callee?.property?.name ?? node.callee?.name ?? "";
      if (scans.has(method) || method === "sort" || method === "toSorted") {
        record(method,1,!scans.has(method));
        iterates = true;
        if (depth) {
          if (["shift","unshift"].includes(method)) risk("queue","Use a deque or head cursor for repeated front operations. Release consumed entries.");
          else if (["includes","indexOf","find","findIndex","some"].includes(method))
            risk("repeated-scan","For equality searches build a Set or keyed Map once. Budget O(n) space and preserve duplicate semantics. Consider binary search on sorted data.");
          else risk("repeated-traversal","Check for invariant sorting or traversal. Cache only stable results with bounded invalidation.");
        }
        if (["map","filter","slice","flatMap","toSorted"].includes(method)) risk("materialization","Check intermediate array size. Stream or fuse passes when safe.");
      } else if (queries.has(method)) {
        record(method,0,false,"one potential DB call");
        if (depth) risk("query-in-loop","Check N+1 with query counts. Batch keys or join and verify the filter index with EXPLAIN.");
      } else if (["get","set","has","add","push","pop","delete"].includes(method)) {
        record(method,0,false,"O(1) expected for hash collections or amortized array end operations");
        if (depth && ["set","add","push"].includes(method)) risk("growth","Check retained entries, eviction policy and maximum collection size.");
      } else if (method === "addEventListener" || method === "setInterval") {
        risk("lifetime","Verify cleanup when the owner is disposed.");
      } else if (method.endsWith("Sync")) risk("blocking","Check synchronous I/O on the event loop.");
      else if (depth && ["parse","stringify","compile"].includes(method)) risk("recompute","Check repeated inputs before memoizing. Bound the cache and account for invalidation.");
      else if (method === "all" && node.callee?.object?.name === "Promise" && node.arguments?.[0]?.callee?.property?.name === "map")
        risk("fan-out","Bound parallel requests to the service and connection pool capacity.");
    }
    for (const [key,value] of Object.entries(node)) {
      if (["loc","extra","leadingComments","innerComments","trailingComments","comments"].includes(key)) continue;
      const cb = iterates && key === "arguments";
      const repeated = loops.has(node.type) && !["init","right","left"].includes(key);
      for (const child of Array.isArray(value) ? value : [value]) {
        if (child && typeof child === "object" && "type" in child && typeof child.type === "string") visit(child,scope,depth + Number(repeated || (cb && functions.has(child.type))),node,cb);
      }
    }
  }
  try { visit(ast().program as Node,enter("module",1),0); }
  catch { throw new Error("Cannot analyze this JS/TS source within parser limits"); }
  const truncated = scopes.length > 64 || operations.length > 128 || findings.length > 64;
  return { truncated, scopes: scopes.slice(0,64).map(({name,line,power,sort}) => ({name,line,modeledGrowth:growth(power,sort)})),
    operations: operations.slice(0,128), findings: findings.slice(0,64) };
}

