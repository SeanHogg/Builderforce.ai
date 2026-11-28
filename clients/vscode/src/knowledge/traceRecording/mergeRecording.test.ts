import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { MAX_TOTAL_STEPS, MAX_TRACE_FILE_BYTES, MAX_TRACE_FILES } from "@builderforce/agent-tools/knowledge";
import { mergeRecording, pruneRecordings, stalePrefixes, type MergeFs } from "./mergeRecording";
import { OWNER_FILE, recordingFiles, STALE_AFTER_MS, type Liveness } from "./recordingFiles";

const T = join("/repo", ".builderforce", "traces");
const norm = (p: string): string => p.replace(/\\/g, "/").replace(/^[A-Za-z]:/, "");

/** A fake disk: path -> text, folders implied by the files under them. */
function disk(initial: Record<string, string> = {}) {
  const files = new Map(Object.entries(initial).map(([p, t]) => [norm(p), t]));
  const fs: MergeFs = {
    async readDir(path) {
      const prefix = `${norm(path).replace(/\/$/, "")}/`;
      const seen = new Map<string, boolean>();
      for (const file of files.keys()) {
        if (!file.startsWith(prefix)) continue;
        const [name = "", ...more] = file.slice(prefix.length).split("/");
        seen.set(name, seen.get(name) === true || more.length > 0);
      }
      return [...seen].map(([name, dir]) => ({ name, dir }));
    },
    async readText(path) { return files.get(norm(path)) ?? null; },
    async writeText(path, text) { files.set(norm(path), text); },
    async remove(path) { const p = norm(path); for (const k of [...files.keys()]) if (k === p || k.startsWith(`${p}/`)) files.delete(k); },
  };
  return { fs, files, has: (p: string) => files.has(norm(p)), get: (p: string) => files.get(norm(p)) };
}

const line = (run: string, at: string): string => JSON.stringify({ run, at, file: "a.ts" });
const part = (run: string, at: string, n = 2): string => `${Array.from({ length: n }, (_, i) => line(run, `${at}${i}`)).join("\n")}\n`;
const PREFIX = "20261128T102030456Z";

describe("mergeRecording", () => {
  it("concatenates whole per-process runs in order of each one's first `at`, writes one file, and deletes the parts", async () => {
    const d = disk({
      [join(T, ".parts", PREFIX, "p-2.jsonl")]: part("p-2", "2026-11-28T10:00:05.0"),
      [join(T, ".parts", PREFIX, "p-1.jsonl")]: part("p-1", "2026-11-28T10:00:01.0"),
      [join(T, ".parts", PREFIX, "empty.jsonl")]: "",
    });
    const result = await mergeRecording(d.fs, T, PREFIX);
    expect(result).toEqual({ runs: 2, lines: 4, droppedRuns: 0 });
    const merged = (d.get(join(T, `${PREFIX}.jsonl`)) ?? "").trim().split("\n").map((l) => (JSON.parse(l) as { run: string }).run);
    expect(merged).toEqual(["p-1", "p-1", "p-2", "p-2"]);
    expect([...d.files.keys()].some((k) => k.includes("/.parts/"))).toBe(false);
  });

  it("stops before the merged file would pass the step limit, keeping whole runs only", async () => {
    const big = Array.from({ length: MAX_TOTAL_STEPS - 1 }, () => line("p-1", "2026-11-28T10:00:01.000Z")).join("\n");
    const d = disk({
      [join(T, ".parts", PREFIX, "p-1.jsonl")]: `${big}\n`,
      [join(T, ".parts", PREFIX, "p-2.jsonl")]: part("p-2", "2026-11-28T10:00:09.0"),
      [join(T, ".parts", PREFIX, "p-3.jsonl")]: part("p-3", "2026-11-28T10:00:10.0", 1),
    });
    const result = await mergeRecording(d.fs, T, PREFIX);
    expect(result.runs).toBe(1);
    expect(result.droppedRuns).toBe(2);
    expect((d.get(join(T, `${PREFIX}.jsonl`)) ?? "")).not.toContain("p-2");
  });

  it("stops before the merged file would pass the size limit", async () => {
    const fat = JSON.stringify({ run: "p-1", at: "2026-11-28T10:00:01Z", file: "a.ts", ret: "x".repeat(1024 * 1024 + 100) });
    const d = disk({
      [join(T, ".parts", PREFIX, "p-1.jsonl")]: `${fat}\n`,
      [join(T, ".parts", PREFIX, "p-2.jsonl")]: `${fat.replace("p-1", "p-2").replace("01Z", "02Z")}\n`,
    });
    const result = await mergeRecording(d.fs, T, PREFIX);
    expect(result).toMatchObject({ runs: 1, droppedRuns: 1 });
    expect(Buffer.byteLength(d.get(join(T, `${PREFIX}.jsonl`)) ?? "")).toBeLessThanOrEqual(MAX_TRACE_FILE_BYTES);
  });

  it("writes nothing when the run left nothing, and still deletes the parts folder", async () => {
    const d = disk({ [join(T, ".parts", PREFIX, "p-1.jsonl")]: "" });
    expect(await mergeRecording(d.fs, T, PREFIX)).toEqual({ runs: 0, lines: 0, droppedRuns: 0 });
    expect(d.has(join(T, `${PREFIX}.jsonl`))).toBe(false);
    expect(d.files.size).toBe(0);
  });
});

describe("pruneRecordings", () => {
  it("keeps the newest recording files and deletes older ones, touching only files named as the host names them", async () => {
    const names = Array.from({ length: MAX_TRACE_FILES + 3 }, (_, i) => `202611${String(i + 1).padStart(2, "0")}T100000000Z.jsonl`);
    const d = disk({ ...Object.fromEntries(names.map((n) => [join(T, n), "{}\n"])), [join(T, "mine.jsonl")]: "{}\n", [join(T, ".gitignore")]: "*\n" });
    const removed = await pruneRecordings(d.fs, T);
    expect(removed).toEqual(names.slice(0, 3).reverse());
    expect(d.has(join(T, "mine.jsonl"))).toBe(true);
    expect(d.has(join(T, ".gitignore"))).toBe(true);
    expect(d.has(join(T, names[3]!))).toBe(true);
  });
});

/** No other process is alive and every folder is old. */
const gone: Liveness = { pid: 100, alive: () => false, newestMs: async () => 0, now: () => STALE_AFTER_MS * 10 };

describe("recordingFiles: live runs are never taken", () => {
  const parts = (id: string) => join(T, ".parts", id, "p-1.jsonl");
  const owned = (id: string, pid: number) => ({ [join(T, ".parts", id, OWNER_FILE)]: JSON.stringify({ pid }), [parts(id)]: part("p-1", "2026-11-01T00:00:0") });

  it("leaves a folder whose owner process is alive, however old", async () => {
    const d = disk(owned("20261101T000000000Z", 4242));
    await recordingFiles(d.fs, () => undefined, { ...gone, alive: (pid) => pid === 4242 }).prepare("/repo");
    expect(d.has(parts("20261101T000000000Z"))).toBe(true);
    expect(d.has(join(T, "20261101T000000000Z.jsonl"))).toBe(false);
  });

  it("leaves a folder written to in the last two minutes, even with a dead owner", async () => {
    const d = disk(owned("20261101T000000000Z", 4242));
    await recordingFiles(d.fs, () => undefined, { ...gone, newestMs: async () => STALE_AFTER_MS * 10 - 1000 }).prepare("/repo");
    expect(d.has(parts("20261101T000000000Z"))).toBe(true);
  });

  it("recovers a folder whose owner is dead and that is old, and one with no owner file that is old", async () => {
    const d = disk({ ...owned("20261101T000000000Z", 4242), [parts("20261102T000000000Z")]: part("p-1", "2026-11-02T00:00:0") });
    await recordingFiles(d.fs, () => undefined, gone).prepare("/repo");
    expect(d.has(join(T, "20261101T000000000Z.jsonl"))).toBe(true);
    expect(d.has(join(T, "20261102T000000000Z.jsonl"))).toBe(true);
  });

  it("claim writes this process's pid as the folder's owner, and the owner file is not merged as a part", async () => {
    const d = disk();
    const files = recordingFiles(d.fs, () => undefined, gone);
    await files.claim("/repo", PREFIX);
    expect(JSON.parse(d.get(join(T, ".parts", PREFIX, OWNER_FILE)) ?? "{}")).toEqual({ pid: 100 });
    expect((await files.finish("/repo", PREFIX)).runs).toBe(0);
  });
});

describe("recordingFiles", () => {
  it("prepare writes the privacy .gitignore and recovers stale parts: merged when they have lines, deleted when empty", async () => {
    const d = disk({
      [join(T, ".parts", "20261101T000000000Z", "p-1.jsonl")]: part("p-1", "2026-11-01T00:00:0"),
      [join(T, ".parts", "20261102T000000000Z", "p-1.jsonl")]: "",
    });
    const reported: unknown[] = [];
    await recordingFiles(d.fs, (_w, e) => reported.push(e), gone).prepare("/repo");
    expect(d.get(join(T, ".gitignore"))).toBe("*\n");
    expect(d.has(join(T, "20261101T000000000Z.jsonl"))).toBe(true);
    expect(d.has(join(T, "20261102T000000000Z.jsonl"))).toBe(false);
    expect(await stalePrefixes(d.fs, T)).toEqual([]);
    expect(reported).toEqual([]);
  });

  it("reports a stale folder that cannot be recovered and goes on", async () => {
    const d = disk({ [join(T, ".parts", "20261101T000000000Z", "p-1.jsonl")]: part("p-1", "2026-11-01T00:00:0") });
    const boom = new Error("EACCES");
    const failing: MergeFs = { ...d.fs, writeText: async (path, text) => { if (!norm(path).endsWith(".gitignore")) throw boom; await d.fs.writeText(path, text); } };
    const reported: unknown[] = [];
    await recordingFiles(failing, (_w, e) => reported.push(e), gone).prepare("/repo");
    expect(reported).toEqual([boom]);
  });

  it("finish merges the run's parts then prunes", async () => {
    const d = disk({ [join(T, ".parts", PREFIX, "p-1.jsonl")]: part("p-1", "2026-11-28T10:00:0") });
    expect((await recordingFiles(d.fs, () => undefined, gone).finish("/repo", PREFIX)).runs).toBe(1);
    expect(d.has(join(T, `${PREFIX}.jsonl`))).toBe(true);
  });
});
