import { expect, it } from "vitest";
import { editFileTool } from "./core-tools.js";
import type { CapabilityProvider } from "./capabilities.js";

async function edit(old_string: string, new_string: string, replaced = 1) {
  const caps: CapabilityProvider = {
    capabilities: new Set(["repo.write"]),
    repoWrite: {
      writeFile: async () => { throw new Error("unexpected write"); },
      deleteFile: async () => { throw new Error("unexpected delete"); },
      editFile: async () => ({ ok: true, change: "modified", replaced }),
    },
  };
  return (await editFileTool.execute({ path: "a", old_string, new_string }, { caps, workspaceRoot: "/" })).data;
}

it("shows one applied snippet replacement without a repository read", async () => {
  expect((await edit("old", "new")).snippetDiff).toBe("-old\n+new");
  expect((await edit("old", "")).snippetDiff).toBe("-old");
});

it("omits ambiguous, unchanged and oversized snippet diffs", async () => {
  for (const result of [await edit("a", "b", 0), await edit("a", "b", 2), await edit("a", "a"),
    await edit("x\ny", "b"), await edit("x", "b".repeat(512))]) {
    expect(result).not.toHaveProperty("snippetDiff");
  }
});
