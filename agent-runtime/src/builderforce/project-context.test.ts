import fsSync from "node:fs";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, it, expect } from "vitest";
import {
  initializeBuilderForceAgentsProject,
  isBuilderForceAgentsProject,
  LEGACY_PROJECT_DIR,
  projectDirPath,
  readProjectFile,
  resolveBuilderForceAgentsDir,
} from "./project-context.js";

// these tests validate that initialization creates the "foundational" files
// including the newly added governance.md template.

describe("project-context initialisation", () => {
  it("creates .builderForceAgents folder and governance file", async () => {
    const tmp = await fs.mkdtemp(path.join(os.tmpdir(), "cc-test-"));
    try {
      const root = tmp;
      expect(await isBuilderForceAgentsProject(root)).toBe(false);

      await initializeBuilderForceAgentsProject(root);
      expect(await isBuilderForceAgentsProject(root)).toBe(true);

      const dir = resolveBuilderForceAgentsDir(root);
      const expected = [dir.contextPath, dir.architecturePath, dir.rulesPath, dir.governancePath];

      for (const file of expected) {
        const stat = await fs.stat(file);
        expect(stat.isFile()).toBe(true);
      }

      const governance = await fs.readFile(dir.governancePath, "utf-8");
      expect(governance).toContain("# Governance Rules");
    } finally {
      await fs.rm(tmp, { recursive: true, force: true });
    }
  });

  // On a case-insensitive FS the two dir names are the same folder, so the fallback cannot be exercised.
  const caseInsensitiveFs = (() => {
    const probe = fsSync.mkdtempSync(path.join(os.tmpdir(), "cc-case-"));
    try {
      fsSync.mkdirSync(path.join(probe, "Ab"));
      return fsSync.existsSync(path.join(probe, "aB"));
    } finally {
      fsSync.rmSync(probe, { recursive: true, force: true });
    }
  })();

  it.skipIf(caseInsensitiveFs)("regression: a file missing under .builderforce is read from legacy .builderForceAgents and copied forward", async () => {
    const tmp = await fs.mkdtemp(path.join(os.tmpdir(), "cc-test-"));
    try {
      await fs.mkdir(path.join(tmp, LEGACY_PROJECT_DIR), { recursive: true });
      await fs.writeFile(path.join(tmp, LEGACY_PROJECT_DIR, "routing-rules.json"), "[1]", "utf-8");

      expect(await readProjectFile(tmp, "routing-rules.json")).toBe("[1]");
      // Copied forward: the current-dir file now exists even without the legacy one.
      expect(await fs.readFile(projectDirPath(tmp, "routing-rules.json"), "utf-8")).toBe("[1]");
      await expect(readProjectFile(tmp, "absent.json")).rejects.toMatchObject({ code: "ENOENT" });
    } finally {
      await fs.rm(tmp, { recursive: true, force: true });
    }
  });
});
