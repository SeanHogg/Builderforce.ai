import path from "node:path";
import { pathToFileURL } from "node:url";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { logCaughtError, resolvePackageRoot } = vi.hoisted(() => ({
  logCaughtError: vi.fn(),
  resolvePackageRoot: vi.fn(),
}));

vi.mock("../../logger.js", () => ({ logCaughtError }));
vi.mock("../../infra/builderforce-root.js", () => ({
  resolveBuilderForceAgentsPackageRootSync: resolvePackageRoot,
}));

import { resolveBundledSkillsDir } from "./bundled-dir.js";

describe("resolveBundledSkillsDir failure reporting", () => {
  beforeEach(() => {
    logCaughtError.mockReset();
    resolvePackageRoot.mockReset();
    delete process.env.BUILDERFORCE_AGENTS_BUNDLED_SKILLS_DIR;
  });

  it("regression: a failed package-root lookup is reported (warn) and the resolver still returns undefined", () => {
    const failure = new Error("package.json unreadable");
    resolvePackageRoot.mockImplementation(() => {
      throw failure;
    });
    const nowhere = path.join(path.parse(process.cwd()).root, "no-such-bundled-skills-root");

    const resolved = resolveBundledSkillsDir({
      execPath: path.join(nowhere, "bin", "builderforce"),
      moduleUrl: pathToFileURL(path.join(nowhere, "dist", "index.js")).href,
      argv1: path.join(nowhere, "dist", "index.js"),
      cwd: nowhere,
    });

    expect(resolved).toBeUndefined();
    expect(logCaughtError).toHaveBeenCalledWith(
      "agents/skills",
      failure,
      "warn",
      "resolve bundled skills dir",
    );
  });
});
