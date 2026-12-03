import { appendFileSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { fileSignature } from "./fileSignature";

let dir = "";
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), "bf-sig-")); });
afterEach(() => { rmSync(dir, { recursive: true, force: true }); });

describe("fileSignature", () => {
  it("is undefined when the database file is absent", () => {
    expect(fileSignature(join(dir, "index.sqlite"))).toBeUndefined();
  });

  it("is stable while nothing is written, and moves when the database or its WAL changes", () => {
    const db = join(dir, "index.sqlite");
    writeFileSync(db, "abc");
    utimesSync(db, new Date(1_000_000), new Date(1_000_000));
    const before = fileSignature(db);
    expect(fileSignature(db)).toBe(before);
    // A commit appends to the WAL first (the main file is untouched until a checkpoint).
    writeFileSync(`${db}-wal`, "w");
    const withWal = fileSignature(db);
    expect(withWal).not.toBe(before);
    appendFileSync(`${db}-wal`, "more");
    expect(fileSignature(db)).not.toBe(withWal);
  });
});
