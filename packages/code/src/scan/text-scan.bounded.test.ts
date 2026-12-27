import { expect, it } from "vitest";
import { scanFiles, type ScanFs } from "./text-scan.js";

function file(content: string): ScanFs {
  return {
    async *list() { yield { path: "a.ts", kind: "file" }; },
    async read() { return { status: "ok", content, truncated: false }; },
  };
}

it("keeps anchors, trailing blank lines and smart case local to each line", async () => {
  const fs = file("before\r\nTarget\nTARGET\n");
  expect((await scanFiles(fs, "^Target$", "")).matches).toEqual([{ path: "a.ts", line: 2, text: "Target" }]);
  expect((await scanFiles(fs, "^$", "a.ts")).matches).toEqual([{ path: "a.ts", line: 4, text: "" }]);
  expect((await scanFiles(fs, "target", "")).total).toBe(2);
  expect((await scanFiles(fs, "target", "", { caseSensitive: true })).total).toBe(0);
});

it("passes the remaining budget to custom matchers and bounds excess hits", async () => {
  const remaining: number[] = [];
  const result = await scanFiles(file("first\nsecond\nthird"), "different", "", {
    maxMatches: 3,
    lineMatcher(path, text, line, limit) {
      remaining.push(limit);
      return [{ path, text, line }, { path, text, line }];
    },
  });
  expect(remaining).toEqual([3, 1]);
  expect(result).toMatchObject({ total: 3, truncated: true });
  expect(result.matches?.map(hit => hit.line)).toEqual([1, 1, 2]);
});
