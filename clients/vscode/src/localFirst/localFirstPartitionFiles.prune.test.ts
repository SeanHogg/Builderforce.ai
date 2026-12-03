import nodeFs from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import nodePath from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { SET_ASIDE_RETENTION_MS, pruneSetAsidePartitions, setAsideUnreferencedPartitions } from "./localFirstPartitionFiles";
import { PARTITIONS_DIR, partitionRelativePath } from "./localFirstPartitionNames";

const directories: string[] = [];
afterEach(async () => {
  await Promise.all(directories.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

async function withPartitions(names: string[]): Promise<string> {
  const root = await mkdtemp(nodePath.join(tmpdir(), "bf-prune-"));
  directories.push(root);
  nodeFs.mkdirSync(nodePath.join(root, PARTITIONS_DIR));
  for (const name of names) nodeFs.writeFileSync(nodePath.join(root, PARTITIONS_DIR, name), "x");
  return root;
}
const listing = (root: string): string[] => nodeFs.readdirSync(nodePath.join(root, PARTITIONS_DIR)).sort();

describe("set-aside partition files", () => {
  const NOW = 1_800_000_000_000;

  it("regression: files set aside more than 7 days ago are pruned, newer ones and live journals are kept", async () => {
    const old = `usage.c1.g1.journal.orphaned-${NOW - SET_ASIDE_RETENTION_MS - 1}`;
    const recent = `usage.c2.g1.journal.orphaned-${NOW - SET_ASIDE_RETENTION_MS + 60_000}`;
    const root = await withPartitions([old, recent, "usage.c3.g1.journal"]);
    const errors: unknown[] = [];
    expect(await pruneSetAsidePartitions(root, (error) => errors.push(error), NOW)).toBe(1);
    expect(listing(root)).toEqual([recent, "usage.c3.g1.journal"].sort());
    expect(errors).toEqual([]);
  });

  it("pruning a store with no partitions directory is not an error", async () => {
    const root = await mkdtemp(nodePath.join(tmpdir(), "bf-prune-"));
    directories.push(root);
    expect(await pruneSetAsidePartitions(root, () => { throw new Error("must not report"); }, NOW)).toBe(0);
  });

  it("regression: only the files the filter names are set aside; a file of another partition is left alone", async () => {
    const root = await withPartitions(["usage.c1.g1.journal", "usage.c2.g1.journal"]);
    const aside = await setAsideUnreferencedPartitions(root, new Set<string>(), (file) => file.includes("usage.c1."));
    expect(aside).toHaveLength(1);
    expect(listing(root).filter((name) => name.endsWith(".journal"))).toEqual(["usage.c2.g1.journal"]);
    expect(listing(root).some((name) => name.startsWith("usage.c1.g1.journal.orphaned-"))).toBe(true);
    // A file a pointer names is never set aside.
    expect(await setAsideUnreferencedPartitions(root, new Set([partitionRelativePath("usage.c2.g1.journal")]))).toEqual([]);
  });
});
