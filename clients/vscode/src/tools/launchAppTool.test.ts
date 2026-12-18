import * as path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { fakeWorkspacePort, folderRef } from "@builderforce/composer-commands/testing";
import type { ComposerOutcome } from "@seanhogg/builderforce-brain-embedded/composerCommands";
import { GRANT_REVIEW_STEPS, LAUNCH_APP_TOOL, launchAppToolDef } from "./launchAppTool";

const app = folderRef("app");
const at = (relative: string) => path.join(app.path, ...relative.split("/"));
const MANIFEST = ".builderforce/builderforce.json";
const WITH_AGENTS = JSON.stringify({ version: 1, name: "app", services: {}, agents: { executive: {}, research: {} } });
const opened: ComposerOutcome = { handled: true, reply: { kind: "text", tone: "info", lines: ["Launched app."], link: "https://localhost:4000/#token=secret" } };

function setup(files: Record<string, string> = {}, opts: { launched?: boolean; outcome?: ComposerOutcome } = {}) {
  const port = fakeWorkspacePort([app], files);
  const runComposerLine = vi.fn(async (_line: string) => opts.outcome ?? opened);
  const launched = vi.fn(async (_target: string) => opts.launched ?? false);
  const tool = launchAppToolDef({ port: () => port, runComposerLine, launched });
  const run = async (args: Record<string, unknown> = {}) => JSON.parse(await tool.execute(args, app.path)) as Record<string, any>;
  return { tool, run, runComposerLine, launched };
}

describe("workspace_launch_app", () => {
  it("is mutating, so it asks for the person's approval like workspace_add_agent_team", () => {
    const { tool } = setup();
    expect(tool.name).toBe(LAUNCH_APP_TOOL);
    expect(tool.mutating).toBe(true);
    expect(tool.description).toContain("/launch");
  });

  it("regression: runs /launch for the workspace folder once, and says a person must accept the grants", async () => {
    const { run, runComposerLine } = setup({ [at(MANIFEST)]: WITH_AGENTS });
    const reply = await run();
    expect(runComposerLine).toHaveBeenCalledTimes(1);
    expect(runComposerLine).toHaveBeenCalledWith(`/launch "${app.path}"`, undefined);
    expect(reply).toMatchObject({ ok: true, launched: true, folder: "app", agents: ["executive", "research"], next: GRANT_REVIEW_STEPS });
    expect(reply.next).toContain("Accept and activate");
    expect(reply.next).toContain("Start the workforce");
    expect(reply.next).toContain("nothing runs until then");
    // The launch token never reaches the model.
    expect(JSON.stringify(reply)).not.toContain("secret");
  });

  it("regression: a launcher already running is said, and /launch is not run again", async () => {
    const { run, runComposerLine } = setup({ [at(MANIFEST)]: WITH_AGENTS }, { launched: true });
    const reply = await run();
    expect(runComposerLine).not.toHaveBeenCalled();
    expect(reply).toMatchObject({ ok: true, launched: false, alreadyRunning: true });
    expect(reply.next).toContain("already running");
  });

  it("a manifest with no agents says there is no Agent World", async () => {
    const { run } = setup({ [at(MANIFEST)]: JSON.stringify({ version: 1, name: "app", services: {} }) });
    const reply = await run();
    expect(reply).toMatchObject({ ok: true, launched: true, agents: [] });
    expect(reply.next).toContain("workspace_add_agent_team");
  });

  it("a launch that did not start is an error carrying the launcher's reply", async () => {
    const { run } = setup({}, { outcome: { handled: true, reply: { kind: "text", tone: "info", lines: ["Nothing to launch."] } } });
    expect(await run()).toMatchObject({ ok: false, reply: ["Nothing to launch."] });
  });

  it("launches a folder inside the workspace folder, and refuses one outside it", async () => {
    const { run, runComposerLine } = setup();
    await run({ path: "apps/web" });
    expect(runComposerLine).toHaveBeenCalledWith(`/launch "${at("apps/web")}"`, undefined);
    const outside = await run({ path: "../elsewhere" });
    expect(outside.ok).toBe(false);
    expect(runComposerLine).toHaveBeenCalledTimes(1);
  });
});
