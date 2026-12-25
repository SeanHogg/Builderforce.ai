import { expect, it } from "vitest";
import { analyzePerformance, compareSource } from "./nodeBoundPerformance.test-util.js";
import { supportsPerformancePath } from "./sourcePerformance.js";

const fixtures: Record<string,string> = {
  "rs": "fn f(xs: &[i32]) { for x in xs { db.query(x); let y = x.clone(); } }",
  "py": "def f(xs):\n    for x in xs:\n        db.execute(x)\n        if x in rows: pass",
  "php": "<?php function f($xs) { foreach ($xs as $x) { $db->query($x); in_array($x,$rows); } }",
  "cs": "class C { void F(int[] xs) { foreach (var x in xs) { db.Find(x); rows.ToList(); } } }",
  "java": "class C { void f(int[] xs) { for (int x : xs) { db.executeQuery(x); } } }",
  "go": "package main\nfunc f() { for i := 0; i < 5; i++ { db.Query(i) } }\n",
  "c": "void f(void) { while (1) { malloc(8); } }",
  "cpp": "void f() { for (auto x : xs) { std::find(a,b,x); } }"
};
it.each(Object.entries(fixtures))("routes and compares .%s via the shared engine",async (ext,source) => {
  const path = "src/F." + ext.toUpperCase();
  expect(supportsPerformancePath(path)).toBe(true);
  const result = await analyzePerformance({path,language:"auto",source});
  const rule = ext === "c" ? "allocation" : ext === "cpp" ? "repeated-scan" : "query-in-loop";
  expect(result).toMatchObject({engine:"tree-sitter",status:"review",
    findings:expect.arrayContaining([expect.objectContaining({rule,scope:ext === "cs" ? "F" : "f"})])});
  expect(await compareSource(source,source,path)).toMatchObject({status:"pass",added:[]});
},30000);

it("distinguishes unsupported languages, syntax errors and explicit overrides",async () => {
  expect(await compareSource("a",undefined,"file.xyz")).toMatchObject({status:"unmeasured"});
  expect(await compareSource("def (",undefined,"file.py")).toMatchObject({status:"unmeasured"});
  expect(await compareSource(fixtures.cs!,undefined,"file.xyz",".NET")).toMatchObject({language:"csharp",status:"review"});
  expect(await compareSource("for x in xs:\n    print('db.execute(x)') # db.query()",undefined,"file.py")).toMatchObject({status:"pass"});
});

it("reports potential SQL regressions without exposing literal values or pretending to know the plan",async () => {
  const source = "SELECT * FROM a CROSS JOIN b WHERE LOWER(a.name) LIKE '%secret'";
  const result = await compareSource(source,"SELECT id FROM a","x.sql");
  expect(result.added?.map(f=>f.rule)).toEqual(["wide-projection","cross-join","predicate-function","leading-wildcard"]);
  expect(JSON.stringify(result)).not.toContain("secret");
  expect(await compareSource("SELECT count(*) FROM a WHERE x = 'CROSS JOIN foo' -- LIKE '%secret'",undefined,"a.sql")).toMatchObject({status:"pass"});
  expect(await compareSource("SELECT (",undefined,"x.sql")).toMatchObject({status:"unmeasured"});
});

it("distinguishes PostgreSQL planned scans from actual loops",async () => {
  const plan = [{ Plan:{"Node Type":"Nested Loop",Plans:[{"Node Type":"Seq Scan","Actual Loops":4,"Filter":"private"}]} }];
  const report = await analyzePerformance({plan});
  expect(report).toMatchObject({status:"review",nodes:2,plannedSequentialScans:1,executedNodes:1,
    findings:[{rule:"sequential-scan"},{rule:"repeated-scan"}]});
  expect(JSON.stringify(report)).not.toContain("private");
  await expect(analyzePerformance({plan:[{}]})).rejects.toThrow();
});

it.each([
  ["sarif",{runs:[{results:[{ruleId:"CA1851",locations:[{physicalLocation:{region:{startLine:8}}}]}]}]}],
  ["clippy",[{reason:"compiler-message",message:{code:{code:"clippy::redundant_clone"},spans:[{line_start:8,is_primary:true}]}}]],
  ["ruff",[{code:"PERF401",location:{row:8}}]],
  ["phpstan",{files:{"secret":{messages:[{identifier:"custom.slow",line:8}]}}}],
] as const)("normalizes %s diagnostics without raw artifacts",async (format,report) => {
  const result = await analyzePerformance({diagnostics:{format,report,ruleIds:["custom.slow"]}});
  expect(result).toMatchObject({status:"review",matches:1,findings:[{line:8}]});
  expect(JSON.stringify(result)).not.toContain("secret");
  expect(await analyzePerformance({diagnostics:{format:"ruff",report:[]}})).toMatchObject({status:"unmeasured"});
});
