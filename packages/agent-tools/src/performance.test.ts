import { expect, it } from "vitest";
import { analyzePerformance, measurePerformance } from "./performance.js";

it("checks runtime measurements without accepting executable fixtures", async () => {
  const small = { bytes: 80, steps: 10 };
  const runtime = { startup: { name: "cold", modules: 3, limit: 2 },
    queries: [{ name: "lookup", small, large: { bytes: 81, steps: 11 } }] };
  expect(await analyzePerformance({ runtime })).toMatchObject({ status: "fail", total: 3 });
  expect(await analyzePerformance({ runtime: { queries: [{ name: "same", small, large: small }] } }))
    .toMatchObject({ status: "pass", total: 0 });
  await expect(analyzePerformance({ runtime: {} })).rejects.toThrow();
  await expect(analyzePerformance({ runtime: { ...runtime, fixture: "file" } })).rejects.toThrow();
});

it("checks the registry deterministically without using elapsed time", () => {
  const result = measurePerformance({});
  expect(result).toEqual(measurePerformance({}));
  expect(result).toMatchObject({ status: "pass", probes: [
    { samples: [1, 1, 1].map(operations => ({ operations })) },
    { samples: [100, 1000, 10000].map(operations => ({ operations })) },
  ] });
});

it.each(["constant", "log", "linear", "nLogN"])("accepts %s and detects nested work", growth => {
  const limits = { operations: { growth } };
  const sizes = [1024, 4, 32];
  const samples = sizes.map(size => ({ size, operations: ({
    constant: 2, log: Math.log2(size), linear: size, nLogN: size * Math.log2(size),
  })[growth] }));
  expect(measurePerformance({ samples, limits }).status).toBe("pass");
  expect(measurePerformance({ samples: sizes.map(size => ({ size, operations: size ** 2 })), limits }).status).toBe("fail");
});

it("requires evidence, preserves zero and gives breaches priority", () => {
  const limits = { dbQueries: { max: 0 }, peakBytes: { max: 2048 }, latencyMs: { max: 1.2 } };
  expect(measurePerformance({ limits, samples: [{ size: 4, dbQueries: 0, latencyMs: 1.2 }] }).status).toBe("unmeasured");
  expect(measurePerformance({ limits, samples: [{ size: 4, dbQueries: 1 }] }).status).toBe("fail");
  expect(measurePerformance({ limits: { tokens: { growth: "linear" } }, samples: [{ size: 4, tokens: 3 }] }).status).toBe("unmeasured");
});

it("refuses invalid, excessive, ambiguous and duplicate inputs", () => {
  const limits = { operations: { max: 2 } };
  for (const samples of [[], [{ size: 1 }], [{ size: 8 }, { size: 8 }], [{ size: 2, operations: NaN }],
    [{ size: 3, unexpected: 2 }], Array.from({ length: 33 }, (_, i) => ({ size: i + 2 }))]) {
    expect(() => measurePerformance({ samples, limits })).toThrow();
  }
  expect(() => measurePerformance({ current: true, samples: [], limits })).toThrow();
  expect(() => measurePerformance({ current: true, limits: { tokens: { growth: "log" } } })).toThrow();
});

it("models operations by scope, excluding comments and string literals", async () => {
  const source = `async function load(ids: string[]) {
    const note = "db.query()"; // xs.includes(x)
    for (const id of ids) {
      await db.findUnique(id);
      cache.set(id, JSON.parse(payload));
      rows.push({id});
    }
    function sort() { rows.sort(); }
  }`;
  const result = await analyzePerformance({ source });
  expect(result).toMatchObject({ status: "review", scopes: [{}, {name: "load", modeledGrowth:"O(n)"}, {name:"sort",modeledGrowth:"O(n log n)"}] });
  if ("findings" in result) {
    const rules = result.findings.map(f => f.rule);
    expect(rules).toEqual(expect.arrayContaining(["serial-await","growth","query-in-loop","recompute","allocation"]));
    expect(rules).not.toContain("repeated-scan");
    expect(rules.filter(r => r === "query-in-loop")).toHaveLength(1);
  }
  await expect(analyzePerformance({ source: "function (" })).rejects.toThrow();
  await expect(analyzePerformance({ source: " ".repeat(64001) })).rejects.toThrow();
});

it("counts high-water bytes, repeated queries, cache and concurrency without emitting query keys", async () => {
  const events = [["allocate",10],["allocate",7],["free",10],["query","private"],["query","private"],["write","save"],
    ["scan"],["start"],["start"],["hit"],["miss"],["op"],["end"],["end"]];
  const report = await analyzePerformance({ events, limits: { dbQueries:{max:2},peakBytes:{max:17} } });
  expect(report).toMatchObject({ status:"fail", measured:{ operations:1,peakBytes:17,allocatedBytes:17,retainedBytes:7,
    dbQueries:3,dbWrites:1,repeatedQueries:1,fullScans:1,cacheHits:1,cacheMisses:1,peakConcurrency:2 } });
  expect(JSON.stringify(report)).not.toContain("private");
  for (const bad of [[["free",1]],[["start"]],[["end"]],[["query"]]]) {
    await expect(analyzePerformance({events:bad,limits:{}})).rejects.toThrow();
  }
});

it("checks matched workload sizes with missing evidence and explicit budgets", async () => {
  const baseline = [{size:10,dbQueries:10,peakBytes:100}];
  const compare = (peakBytes?: number) => analyzePerformance({ baseline, samples:[{size:10,dbQueries:1,...(peakBytes ? {peakBytes} : {})}] });
  expect(await compare()).toMatchObject({status:"unmeasured"});
  expect(await compare(110)).toMatchObject({status:"fail"});
  expect(await compare(90)).toMatchObject({status:"pass"});
  await expect(analyzePerformance({baseline,samples:[{size:20}]})).rejects.toThrow();
});

it("counts fixed miss workloads including index construction", async () => {
  expect(await analyzePerformance({membership:true})).toMatchObject({
    scan:[256,4096,65536].map(operations => ({operations})),
    binary:[64,384,2048].map(operations => ({operations})),
    indexed:[32,128,512].map(operations => ({operations})),
  });
});

it("catches growth hidden by startup costs using the tightest prior sample", () => {
  const samples = [10000,100,1000].map(size => ({size,operations:1000000 + size**2}));
  expect(measurePerformance({samples,limits:{operations:{growth:"linear"}}})).toMatchObject({
    status:"fail", checks:[{breaches:[{baseSize:1000,size:10000,value:101000000}]}],
  });
});

it("requires a 10x range and positive earlier values while retaining hard ceilings", () => {
  const check = (sizes:number[], counts:number[], max = 1000) => measurePerformance({
    samples:sizes.map((size,i) => ({size,operations:counts[i]})), limits:{operations:{growth:"constant",max}},
  }).status;
  expect(check([10,20,99],[1,1,1])).toBe("unmeasured");
  expect(check([10,20,100],[0,1,1])).toBe("unmeasured");
  expect(check([10,20,100],[1,0,1])).toBe("unmeasured");
  expect(check([10,20,100],[0,1,2],1)).toBe("fail");
  expect(check([10,20,100],[100,100,116])).toBe("pass");
  expect(check([10,20,100],[100,100,117])).toBe("fail");
  expect(check([10,20,100],[100,100,0])).toBe("pass");
});
