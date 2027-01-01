import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { machineLocalEntries } from "@seanhogg/builderforce-memory/workspace";
import {
  ensureBuilderforceGitignore,
  ensureBuilderforceGitignoreSync,
  managedGitignoreBlock,
  mergeGitignore,
} from "./builderforceGitignore";

// The classification is the manifest's (`machineLocalEntries()`), not this module's.
const MACHINE_LOCAL_ENTRIES = machineLocalEntries();

const COMMITTED = [
  "rules.md", "rules/", "hooks.json", "design/", "personas/", "methodology/", "context.yaml", "architecture.md",
  "project-map.md", "README.md", "builderforce.json", "project.json", "delta.json", "partitions.json", "ignore", "notes/",
];

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});
const tmp = (): string => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "bf-gi-"));
  roots.push(root);
  return root;
};

describe("managedGitignoreBlock", () => {
  it("wraps every machine-local entry in the markers", () => {
    const lines = managedGitignoreBlock().split("\n");
    expect(lines[0]).toMatch(/^# BEGIN builderforce-managed — machine-local output/);
    expect(lines.slice(1, 1 + MACHINE_LOCAL_ENTRIES.length)).toEqual([...MACHINE_LOCAL_ENTRIES]);
    expect(lines[2 + MACHINE_LOCAL_ENTRIES.length]).toBe("# END builderforce-managed");
    expect(managedGitignoreBlock().endsWith("\n")).toBe(true);
  });

  it("regression: the temporary file an interrupted write leaves beside a committed one is ignored, also in a workspace whose block is older", () => {
    expect(managedGitignoreBlock().split("\n")[1 + MACHINE_LOCAL_ENTRIES.length]).toBe("*.tmp");
    expect(mergeGitignore("# BEGIN builderforce-managed — old\nlogs/\n# END builderforce-managed\n")).toBe(managedGitignoreBlock());
  });

  it("never lists a committed name", () => {
    const entries = new Set(MACHINE_LOCAL_ENTRIES);
    for (const name of COMMITTED) expect(entries.has(name)).toBe(false);
  });
});

describe("mergeGitignore", () => {
  const block = managedGitignoreBlock();

  it("null and empty give the block", () => {
    expect(mergeGitignore(null)).toBe(block);
    expect(mergeGitignore("")).toBe(block);
    expect(mergeGitignore("\n\n")).toBe(block);
  });

  it("the legacy three lines become the block alone, tolerating CRLF and trailing newlines", () => {
    for (const legacy of ["logs/\ndiagnostics/\ncache/\n", "logs/\ndiagnostics/\ncache/", "logs/\r\ndiagnostics/\r\ncache/\r\n", "logs/\ndiagnostics/\ncache/\n\n"]) {
      expect(mergeGitignore(legacy)).toBe(block);
    }
  });

  it("replaces only the managed block and keeps user lines in place", () => {
    const stale = "# BEGIN builderforce-managed — old\nlogs/\n# END builderforce-managed";
    const existing = `# mine\nsecret.txt\n${stale}\nafter.txt\n`;
    expect(mergeGitignore(existing)).toBe(`# mine\nsecret.txt\n${block}after.txt\n`);
  });

  it("puts the block first, then a blank line, then unmarked user lines unchanged", () => {
    expect(mergeGitignore("secret.txt\n# note\n")).toBe(`${block}\nsecret.txt\n# note\n`);
  });

  it("drops a user line only when it duplicates an entry now in the block", () => {
    expect(mergeGitignore("cache/\nmine/\n*.lock\n")).toBe(`${block}\nmine/\n`);
    expect(mergeGitignore("memory\n")).toBe(`${block}\nmemory\n`);
  });

  it("is idempotent for every shape", () => {
    const shapes = [null, "", "logs/\ndiagnostics/\ncache/\n", "a\nb\n", "a\r\nb\r\n", `x\n${block}y\n`, "# BEGIN builderforce-managed stray\nz\n", "cache/\n"];
    for (const shape of shapes) {
      const once = mergeGitignore(shape);
      expect(mergeGitignore(once)).toBe(once);
    }
  });

  it("an up-to-date file is returned byte-for-byte", () => {
    const current = `${block}\nmine/\n`;
    expect(mergeGitignore(current)).toBe(current);
  });
});

describe("ensureBuilderforceGitignore", () => {
  it("creates the folder and the file, and does not rewrite an up-to-date one", async () => {
    const bf = path.join(tmp(), ".builderforce");
    await ensureBuilderforceGitignore(bf);
    const file = path.join(bf, ".gitignore");
    expect(fs.readFileSync(file, "utf8")).toBe(managedGitignoreBlock());
    const before = fs.statSync(file).mtimeMs;
    fs.utimesSync(file, new Date(1000), new Date(1000));
    await ensureBuilderforceGitignore(bf);
    expect(fs.statSync(file).mtimeMs).toBeLessThan(before);
  });

  it("the sync sibling applies the same merge", () => {
    const bf = path.join(tmp(), ".builderforce");
    fs.mkdirSync(bf, { recursive: true });
    fs.writeFileSync(path.join(bf, ".gitignore"), "mine/\n");
    ensureBuilderforceGitignoreSync(bf);
    expect(fs.readFileSync(path.join(bf, ".gitignore"), "utf8")).toBe(mergeGitignore("mine/\n"));
  });

  it("propagates a read error that is not 'missing'", async () => {
    const bf = path.join(tmp(), ".builderforce");
    fs.mkdirSync(path.join(bf, ".gitignore"), { recursive: true });
    await expect(ensureBuilderforceGitignore(bf)).rejects.toThrow();
  });
});
