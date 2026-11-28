import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { BuilderForceAgentsConfig } from "../config/config.js";
import { clearInternalHooks } from "./internal-hooks.js";
import { loadInternalHooks } from "./loader.js";

const configFor = (module: string): BuilderForceAgentsConfig => ({
  hooks: { internal: { enabled: true, handlers: [{ event: "command:new", module }] } },
});

describe("loadInternalHooks: legacy handler module containment", () => {
  let base: string;
  let workspace: string;
  let originalBundledDir: string | undefined;

  beforeEach(async () => {
    clearInternalHooks();
    originalBundledDir = process.env.BUILDERFORCE_AGENTS_BUNDLED_HOOKS_DIR;
    process.env.BUILDERFORCE_AGENTS_BUNDLED_HOOKS_DIR = "/nonexistent/bundled/hooks";
    base = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), "builderforce-hooks-contain-")));
    workspace = path.join(base, "b");
    await fs.mkdir(workspace, { recursive: true });
    const handler = "export default async function() {}";
    await fs.writeFile(path.join(workspace, "inside.js"), handler, "utf-8");
    await fs.writeFile(path.join(base, "outside.js"), handler, "utf-8");
    await fs.mkdir(path.join(base, "bc"), { recursive: true });
    await fs.writeFile(path.join(base, "bc", "sibling.js"), handler, "utf-8");
  });

  afterEach(async () => {
    clearInternalHooks();
    if (originalBundledDir === undefined) delete process.env.BUILDERFORCE_AGENTS_BUNDLED_HOOKS_DIR;
    else process.env.BUILDERFORCE_AGENTS_BUNDLED_HOOKS_DIR = originalBundledDir;
    await fs.rm(base, { recursive: true, force: true });
  });

  it("regression: a module inside the workspace loads", async () => {
    expect(await loadInternalHooks(configFor("inside.js"), workspace)).toBe(1);
  });

  it("regression: the workspace itself is not a module", async () => {
    expect(await loadInternalHooks(configFor("."), workspace)).toBe(0);
  });

  it("regression: a ../ escape is refused", async () => {
    expect(await loadInternalHooks(configFor("../outside.js"), workspace)).toBe(0);
  });

  it("regression: a prefix-sibling (b vs bc) is refused", async () => {
    expect(await loadInternalHooks(configFor("../bc/sibling.js"), workspace)).toBe(0);
  });
});
