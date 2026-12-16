import { describe, expect, it } from "vitest";
import type { ToolDef } from "../tools/fileTools";
import { runToolCatalog } from "./runToolCatalog";

const tool = (name: string): ToolDef => ({ name, execute: async () => "" }) as unknown as ToolDef;
const account = { cognitionTools: [tool("recall_facts")], platformTools: [tool("builtin_projects_list")], projectWorkspaceTools: [tool("ticket_branch_review")] };

describe("runToolCatalog", () => {
  it("regression: with no workspace there are no local tools, and the account groups still reach the run", async () => {
    const names = (await runToolCatalog({ root: undefined, projectId: 1, accountTools: async () => account })).map((t) => t.name);
    expect(names).toEqual(expect.arrayContaining(["recall_facts", "builtin_projects_list"]));
    expect(names).not.toContain("list_files");
    // The project's workspace tools need the workspace too.
    expect(names).not.toContain("ticket_branch_review");
  });

  it("regression: signed out over a workspace, the local file tools are offered with no account group", async () => {
    const names = (await runToolCatalog({
      root: process.cwd(),
      projectId: undefined,
      accountTools: async () => ({ cognitionTools: [], platformTools: [], projectWorkspaceTools: [] }),
    })).map((t) => t.name);
    expect(names).toEqual(expect.arrayContaining(["list_files", "read_file", "run_command"]));
    expect(names).not.toContain("recall_facts");
  });
});
