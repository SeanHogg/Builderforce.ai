import { afterEach, beforeEach, describe, expect, it } from "vitest";
import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import type { ShellResult } from "@builderforce/agent-tools";
import { commandsDigest, parseHooksFile } from "./hookConfig";
import { createRunHooks } from "./runHooks";
import { loadWorkspaceDirectives, resetWorkspaceDirectivesCache } from "./workspaceDirectives";
import { resetBuilderforceScopesCache } from "../workspace/builderforceScopes";
import type { LocalShellOptions } from "../tools/localShell";

let root: string;

async function put(rel: string, file: "rules.md" | "hooks.json", text: string): Promise<void> {
  const dir = path.join(root, rel, ".builderforce");
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, file), text);
}
const repo = (rel: string) => fs.mkdir(path.join(root, rel, ".git"), { recursive: true });
const hooksJson = (...commands: string[]) =>
  JSON.stringify({ hooks: commands.map((command) => ({ on: "postTool", command })) });

beforeEach(async () => {
  resetWorkspaceDirectivesCache();
  resetBuilderforceScopesCache();
  root = await fs.mkdtemp(path.join(os.tmpdir(), "bf-directives-"));
});
afterEach(async () => {
  await fs.rm(root, { recursive: true, force: true });
});

describe("loadWorkspaceDirectives across scopes", () => {
  it("regression: a single-repo workspace's rules text and digest are byte-identical to the per-root reader", async () => {
    await repo("");
    await put("", "rules.md", "  Be kind.\n");
    await put("", "hooks.json", hooksJson("pnpm lint"));
    const loaded = await loadWorkspaceDirectives(root);
    const expected = parseHooksFile(hooksJson("pnpm lint"));
    expect(loaded.rules).toBe("Be kind.");
    expect(loaded.digest).toBe(commandsDigest(expected.hooks));
    expect(loaded.hooks).toEqual(expected.hooks);
    expect(loaded.hooks[0]!.cwd).toBeUndefined();
    expect(loaded.problems).toEqual([]);
  });

  it("regression: a container now includes a checkout's rules.md, under headings", async () => {
    await repo("api");
    await put("", "rules.md", "Container rule.");
    await put("api", "rules.md", "API rule.");
    const loaded = await loadWorkspaceDirectives(root);
    expect(loaded.rules).toBe(
      "## Workspace rules\n\nContainer rule.\n\n## Rules for api/\n\nThese apply to files under `api/`.\n\nAPI rule.",
    );
  });

  it("skips scopes with no rules", async () => {
    await repo("api");
    await repo("web");
    await put("web", "rules.md", "Web rule.");
    const loaded = await loadWorkspaceDirectives(root);
    expect(loaded.rules).not.toContain("Workspace rules");
    expect(loaded.rules).not.toContain("api/");
    expect(loaded.rules).toContain("## Rules for web/");
  });

  it("gives a checkout's hooks its absolute cwd and scope, and a unique id", async () => {
    await repo("api");
    await put("", "hooks.json", hooksJson("echo root"));
    await put("api", "hooks.json", hooksJson("echo api"));
    const { hooks } = await loadWorkspaceDirectives(root);
    expect(hooks).toHaveLength(2);
    expect(hooks[0]!.cwd).toBeUndefined();
    expect(hooks[1]).toMatchObject({ cwd: path.join(root, "api"), scope: "api", id: "api/postTool#0" });
  });

  it("prefixes a checkout's problems and reports which files contributed", async () => {
    await repo("api");
    await put("", "rules.md", "R");
    await put("api", "hooks.json", "{ not json");
    const loaded = await loadWorkspaceDirectives(root);
    expect(loaded.problems).toHaveLength(1);
    expect(loaded.problems[0]!.startsWith("api/.builderforce/hooks.json: ")).toBe(true);
    expect(loaded.sources).toEqual([
      { rel: "", file: path.join(root, ".builderforce", "rules.md"), hasProblems: false },
      { rel: "api", file: path.join(root, "api", ".builderforce", "hooks.json"), hasProblems: true },
    ]);
  });

  it("regression: a hook moved from the container to a checkout changes the digest", async () => {
    await repo("api");
    await put("", "hooks.json", hooksJson("pnpm test"));
    const before = await loadWorkspaceDirectives(root);
    await fs.rm(path.join(root, ".builderforce", "hooks.json"));
    resetWorkspaceDirectivesCache();
    await put("api", "hooks.json", hooksJson("pnpm test"));
    const after = await loadWorkspaceDirectives(root);
    expect(before.digest).not.toBe("");
    expect(after.digest).not.toBe("");
    expect(after.digest).not.toBe(before.digest);
  });

  it("regression: a checkout hook's command runs with that checkout as cwd", async () => {
    await repo("api");
    await put("", "hooks.json", hooksJson("echo root"));
    await put("api", "hooks.json", hooksJson("echo api"));
    const { hooks } = await loadWorkspaceDirectives(root);
    const calls: Array<{ command: string; options: LocalShellOptions }> = [];
    const run = createRunHooks({
      hooks,
      scope: "run",
      commandsAllowed: true,
      shell: async (command, options): Promise<ShellResult> => {
        calls.push({ command, options });
        return { ok: true, exitCode: 0, stdout: "" };
      },
    });
    await run.afterTool("write_file", {}, { ok: true });
    expect(calls.map((c) => c.command)).toEqual(["echo root", "echo api"]);
    expect("cwd" in calls[0]!.options).toBe(false);
    expect(calls[1]!.options.cwd).toBe(path.join(root, "api"));
  });
});
