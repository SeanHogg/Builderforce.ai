import { expect, it, vi } from "vitest";
import { runToolCatalog, type AccountToolGroups, type RunToolCatalogInput } from "./runToolCatalog";

const desktop = vi.hoisted(() => vi.fn(async () => [{ name: "workspace" }]));
vi.mock("../context/desktopContext", () => ({ desktopBackedTools: desktop }));
vi.mock("../localResearch/researchPort", () => ({ withLocalResearch: async (tools: unknown) => tools }));
vi.mock("../tools/fileTools", () => ({ TOOL_DEFS: [] }));
vi.mock("../tools/addAgentTeamTool", () => ({ addAgentTeamToolDef: () => ({}) }));
vi.mock("../tools/launchAppTool", () => ({ launchAppToolDef: () => ({}) }));
vi.mock("../subagent/subagentTool", () => ({ subagentToolDef: () => ({}) }));
vi.mock("../subagent/subagentFanOutTool", () => ({ subagentFanOutToolDef: () => ({}) }));
vi.mock("../subagent/subagentControlTools", () => ({ subagentControlToolDefs: () => [{ name: "control" }] }));
vi.mock("../subagent/subagentCommandGuard", () => ({ withChildCommandGuard: (tools: unknown) => tools }));

it("starts workspace and flow reads while account tools are pending and preserves group order", async () => {
  let release!: (groups: AccountToolGroups) => void;
  const pending = new Promise<AccountToolGroups>(resolve => { release = resolve; });
  const agentFlow = vi.fn(async () => undefined);
  const catalog = runToolCatalog({
    root: "/workspace", projectId: 1, children: { canSpawn: false } as NonNullable<RunToolCatalogInput["children"]>,
    agentFlow, accountTools: () => pending,
  });
  await Promise.resolve();
  expect(desktop).toHaveBeenCalledOnce();
  expect(agentFlow).toHaveBeenCalledOnce();
  release({
    projectWorkspaceTools: [{ name: "project" }],
    cognitionTools: [{ name: "memory" }],
    platformTools: [{ name: "platform" }],
  } as AccountToolGroups);
  expect((await catalog).map(tool => tool.name)).toEqual(["workspace", "project", "memory", "platform", "control"]);
});
