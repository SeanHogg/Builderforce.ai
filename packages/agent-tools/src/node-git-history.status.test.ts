import { describe, expect, it } from "vitest";
import { AUTHOR_END as US, COMMIT_MARK as RS, commitFilesParser } from "./node-git-history.js";

const parse = (log: string, prefix = "") => {
  const parser = commitFilesParser(prefix, { status: true });
  parser.push(log);
  return parser.end();
};

describe("commitFilesParser with --name-status", () => {
  it("regression: fills sha, author, subject and added from the one log", () => {
    const log = `${RS}${US}2026-11-09T10:00:00+00:00${US}abc${US}Ann${US}ann@x.test${US}feat: a | b\0\nA\0pkg/new.ts\0M\0pkg/old.ts\0A\0out.ts\0`;
    expect(parse(log, "pkg/")).toEqual([{
      at: "2026-11-09T10:00:00+00:00", paths: ["new.ts", "old.ts"], fileCount: 3,
      sha: "abc", author: { name: "Ann", email: "ann@x.test" }, subject: "feat: a | b", added: ["new.ts"],
    }]);
  });

  it("still reads a header holding only the time", () => {
    expect(parse(`${RS}${US}2026-11-09T10:00:00+00:00\0\nM\0a.ts\0`)).toEqual([{ at: "2026-11-09T10:00:00+00:00", paths: ["a.ts"], fileCount: 1 }]);
  });
});
