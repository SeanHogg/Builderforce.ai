import { describe, expect, it } from "vitest";
import { mergeChanges, parseNameStatusZ, parseUntrackedZ, sessionRows } from "./sessionChangeSet";

describe("parseNameStatusZ", () => {
  it("reads status/path pairs", () => {
    expect(parseNameStatusZ("M\0src/a.ts\0A\0src/b ü.ts\0D\0old.ts\0T\0link\0")).toEqual([
      { relativePath: "src/a.ts", status: "modified" },
      { relativePath: "src/b ü.ts", status: "added" },
      { relativePath: "old.ts", status: "deleted" },
      { relativePath: "link", status: "typechange" },
    ]);
  });

  it("reads an unknown status letter as modified and an empty output as nothing", () => {
    expect(parseNameStatusZ("X\0a.ts\0")).toEqual([{ relativePath: "a.ts", status: "modified" }]);
    expect(parseNameStatusZ("")).toEqual([]);
  });
});

describe("parseUntrackedZ / mergeChanges", () => {
  it("lists untracked files and merges them with the tracked ones, tracked winning, sorted", () => {
    const untracked = parseUntrackedZ("z.ts\0a.ts\0");
    expect(untracked.map((c) => c.status)).toEqual(["untracked", "untracked"]);
    const merged = mergeChanges([{ relativePath: "a.ts", status: "modified" }], untracked);
    expect(merged).toEqual([{ relativePath: "a.ts", status: "modified" }, { relativePath: "z.ts", status: "untracked" }]);
  });

  it("regression: a path deleted from the index but still on disk (git rm --cached) is present, not deleted", () => {
    const merged = mergeChanges([{ relativePath: "kept.ts", status: "deleted" }, { relativePath: "gone.ts", status: "deleted" }], parseUntrackedZ("kept.ts\0"));
    expect(merged).toEqual([{ relativePath: "gone.ts", status: "deleted" }, { relativePath: "kept.ts", status: "modified" }]);
  });
});

describe("sessionRows", () => {
  const changes = [
    { relativePath: "a.ts", status: "modified" as const },
    { relativePath: "b.ts", status: "untracked" as const },
    { relativePath: "c.ts", status: "added" as const },
    { relativePath: "d.ts", status: "deleted" as const },
  ];
  const fingerprints = new Map([["a.ts", "sha256:aa"], ["b.ts", "sha256:bb"], ["c.ts", "sha256:cc"]]);

  it("attributes by presence at base when every file is the session's", () => {
    expect(sessionRows(changes, fingerprints, () => true).map((r) => [r.path, r.attribution])).toEqual([
      ["a.ts", "run-modified-existing"], ["b.ts", "run-authored"], ["c.ts", "run-authored"], ["d.ts", "run-modified-existing"],
    ]);
  });

  it("marks files outside the session's scope outside-run and carries the after fingerprint", () => {
    const rows = sessionRows(changes, fingerprints, (p) => p === "a.ts");
    expect(rows.map((r) => r.attribution)).toEqual(["run-modified-existing", "outside-run", "outside-run", "outside-run"]);
    expect(rows[0]).toMatchObject({ afterHash: "sha256:aa", status: "modified" });
    expect(rows[3]).not.toHaveProperty("afterHash");
  });
});
