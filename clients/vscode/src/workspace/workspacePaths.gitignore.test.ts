import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { managedGitignoreBlock } from "./builderforceGitignore";
import { ensureWorkspaceDirs, workspacePaths } from "./workspacePaths";

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});

function seeded(content: string): { paths: ReturnType<typeof workspacePaths>; file: string } {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "bf-wsgi-"));
  roots.push(root);
  const paths = workspacePaths(root);
  fs.mkdirSync(paths.root, { recursive: true });
  const file = path.join(paths.root, ".gitignore");
  fs.writeFileSync(file, content, "utf8");
  return { paths, file };
}

describe("ensureWorkspaceDirs gitignore policy", () => {
  it("regression: upgrades the legacy 3-line .gitignore to the managed block (previously left as is)", () => {
    const { paths, file } = seeded("logs/\ndiagnostics/\ncache/\n");
    ensureWorkspaceDirs(paths);
    expect(fs.readFileSync(file, "utf8")).toBe(managedGitignoreBlock());
  });

  it("regression: keeps custom user lines when it applies the managed block", () => {
    const { paths, file } = seeded("my-secret.txt\n# keep me\n");
    ensureWorkspaceDirs(paths);
    const text = fs.readFileSync(file, "utf8");
    expect(text.startsWith(managedGitignoreBlock())).toBe(true);
    expect(text).toContain("my-secret.txt\n# keep me\n");
  });
});
