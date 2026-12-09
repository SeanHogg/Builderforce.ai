import * as path from "node:path";
import { describe, expect, it } from "vitest";
import { composeKit, KIT_PARTS } from "@builderforce/ide-templates/kits";
import { ideSystemPromptBase } from "@seanhogg/builderforce-brain-embedded";
import { fakeWorkspacePort, folderRef } from "@builderforce/composer-commands/testing";
import { ADD_AGENT_TEAM_NEXT_STEP, ADD_AGENT_TEAM_TOOL, addAgentTeamToolDef } from "./addAgentTeamTool";
import { LAUNCH_APP_TOOL } from "./launchAppTool";

const app = folderRef("app");
const at = (relative: string) => path.join(app.path, ...relative.split("/"));
const MANIFEST = ".builderforce/builderforce.json";

/** What `/launch`'s detection answers for a folder; none by default (the editor's detector reads the real disk). */
type Detect = (folderPath: string) => Promise<Record<string, unknown> | undefined>;

function run(port: ReturnType<typeof fakeWorkspacePort>, args: Record<string, unknown> = { team: "growth-workforce" }, detect: Detect = async () => undefined) {
  const tool = addAgentTeamToolDef({ port: () => port, detect });
  return tool.execute(args, app.path).then((text) => JSON.parse(text) as Record<string, any>);
}

describe("workspace_add_agent_team", () => {
  it("regression: the next step names the launch tool, still mentions /launch for the person, and the grant review", () => {
    expect(ADD_AGENT_TEAM_NEXT_STEP).toContain(LAUNCH_APP_TOOL);
    expect(ADD_AGENT_TEAM_NEXT_STEP).toContain("/launch");
    expect(ADD_AGENT_TEAM_NEXT_STEP).toContain("Accept and activate");
    expect(addAgentTeamToolDef({ port: () => fakeWorkspacePort([app]) }).description).toContain(LAUNCH_APP_TOOL);
  });

  it("is advertised: named in the IDE prompt, with the team enum, and marked mutating so it asks for approval", () => {
    const tool = addAgentTeamToolDef({ port: () => fakeWorkspacePort([app]) });
    expect(tool.name).toBe(ADD_AGENT_TEAM_TOOL);
    expect(tool.mutating).toBe(true);
    expect((tool.parameters as any).properties.team.enum).toEqual(["agents", "growth-workforce"]);
    expect((tool.parameters as any).required).toEqual(["team"]);
    expect(tool.description).toMatch(/agent team/);
    expect(tool.description).toContain("/launch");
    expect(ideSystemPromptBase(true)).toContain(ADD_AGENT_TEAM_TOOL);
  });

  it("regression: with no manifest it writes the team's briefs and a minimal manifest named after the folder, never the kit README", async () => {
    const port = fakeWorkspacePort([app]);
    const reply = await run(port);
    const kit = composeKit("growth-workforce");
    expect(reply).toMatchObject({ ok: true, team: "growth-workforce", unchanged: false, next: ADD_AGENT_TEAM_NEXT_STEP });
    expect(reply.agents).toEqual(Object.keys(KIT_PARTS["growth-workforce"]!.manifest.agents!));
    const briefs = Object.keys(kit.files).filter((file) => file.startsWith("agents/"));
    expect([...reply.written].sort()).toEqual([...briefs, MANIFEST].sort());
    expect(port.files.has(at("README.md"))).toBe(false);
    const written = JSON.parse(port.files.get(at(MANIFEST))!);
    expect(written).toMatchObject({ version: 1, name: "app", services: {} });
    expect(Object.keys(written.agents)).toEqual(reply.agents);
  });

  it("regression: a folder with README.md + package.json and no manifest gets the team and keeps its detected services", async () => {
    const port = fakeWorkspacePort([app], { [at("README.md")]: "# my app", [at("package.json")]: "{\"name\":\"my-app\"}" });
    const detected = { version: 1, name: "my-app", services: { web: { type: "node", command: "npm start" } } };
    const reply = await run(port, { team: "agents" }, async () => detected);
    expect(reply).toMatchObject({ ok: true, team: "agents", unchanged: false, agents: ["coordinator", "developer", "tester"] });
    expect(port.files.get(at("README.md"))).toBe("# my app");
    const written = JSON.parse(port.files.get(at(MANIFEST))!);
    expect(written.services).toEqual(detected.services);
    expect(Object.keys(written.agents)).toEqual(["coordinator", "developer", "tester"]);
    expect(port.files.has(at("agents/tester.md"))).toBe(true);
  });

  it("regression: only briefs missing leaves the manifest unwritten", async () => {
    const port = fakeWorkspacePort([app], { [at(MANIFEST)]: composeKit("react-node").manifestText });
    await run(port, { team: "agents" });
    port.files.delete(at("agents/tester.md"));
    const manifestBefore = port.files.get(at(MANIFEST));
    const again = await run(port, { team: "agents" });
    expect(again.written).toEqual(["agents/tester.md"]);
    expect(again.agents).toEqual(["coordinator", "developer", "tester"]);
    expect(port.files.get(at(MANIFEST))).toBe(manifestBefore);
  });

  it("regression: with a manifest it merges the team, keeping the services, and writes the briefs", async () => {
    const base = composeKit("react-node");
    const port = fakeWorkspacePort([app], { [at(MANIFEST)]: base.manifestText });
    const reply = await run(port, { team: "agents" });
    expect(reply).toMatchObject({ ok: true, team: "agents", unchanged: false, agents: ["coordinator", "developer", "tester"] });
    expect(reply.written).toContain("agents/coordinator.md");
    expect(reply.written[reply.written.length - 1]).toBe(MANIFEST);
    const merged = JSON.parse(port.files.get(at(MANIFEST))!);
    expect(merged.services).toEqual(base.manifest.services);
    expect(Object.keys(merged.agents)).toEqual(["coordinator", "developer", "tester"]);
    expect(port.files.has(at("agents/tester.md"))).toBe(true);
  });

  it("regression: adding the same team twice is a no-op", async () => {
    const port = fakeWorkspacePort([app], { [at(MANIFEST)]: composeKit("react-node").manifestText });
    await run(port, { team: "agents" });
    const before = new Map(port.files);
    const again = await run(port, { team: "agents" });
    expect(again).toMatchObject({ ok: true, unchanged: true, written: [] });
    expect(port.files).toEqual(before);
  });

  it("regression: a conflicting agent or file is an error with issues, and nothing is written", async () => {
    const manifest = JSON.stringify({ version: 1, name: "x", services: {}, agents: { coordinator: { role: "other", instructions: "a.md", tools: [], budget: {} } } });
    const port = fakeWorkspacePort([app], { [at(MANIFEST)]: manifest });
    const reply = await run(port, { team: "agents" });
    expect(reply.ok).toBe(false);
    expect(reply.error).toBeTruthy();
    expect(reply.issues).toContainEqual(expect.objectContaining({ code: "agent-conflict", key: "coordinator" }));
    expect([...port.files.keys()]).toEqual([at(MANIFEST)]);
    expect(port.files.get(at(MANIFEST))).toBe(manifest);

    const filePort = fakeWorkspacePort([app], { [at(MANIFEST)]: composeKit("react-node").manifestText, [at("agents/tester.md")]: "mine" });
    const fileReply = await run(filePort, { team: "agents" });
    expect(fileReply.issues).toContainEqual(expect.objectContaining({ code: "path-conflict", key: "agents/tester.md" }));
    expect(filePort.files.size).toBe(2);
  });

  it("refuses every path when one is a symbolic link", async () => {
    const port = fakeWorkspacePort([app]);
    port.refused.add(at("agents/executive.md"));
    const reply = await run(port);
    expect(reply.ok).toBe(false);
    expect(port.files.size).toBe(0);
  });

  it("an unknown team, or an unknown folder, is an error", async () => {
    expect((await run(fakeWorkspacePort([app]), { team: "nope" })).ok).toBe(false);
    expect((await run(fakeWorkspacePort([app]), { team: "agents", folder: "other" })).error).toContain("other");
  });

  it("with several folders open, `folder` picks one", async () => {
    const other = folderRef("lib");
    const port = fakeWorkspacePort([other, app]);
    const ambiguous = JSON.parse(await addAgentTeamToolDef({ port: () => port }).execute({ team: "agents" }, path.join(app.path, "..", "elsewhere")));
    expect(ambiguous.ok).toBe(false);
    expect(ambiguous.error).toContain("folder");
    const reply = await run(port, { team: "agents", folder: "app" });
    expect(reply.ok).toBe(true);
    expect(port.files.has(at("agents/coordinator.md"))).toBe(true);
  });
});
