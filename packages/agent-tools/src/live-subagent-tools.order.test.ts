import { expect, it } from "vitest";
import { waitAgentsTool } from "./live-subagent-tools.js";
import type { ToolContext } from "./tool.js";

it("returns identical owner input for opposite completion orders without mutating the host", async () => {
  const collect = async (handles: string[]) => {
    const reports = handles.map(handle => ({
      handle, label: handle, name: handle, state: "done", output: handle, changedFiles: [handle, "shared"],
    }));
    const running = handles.map(handle => "pending-" + handle);
    const live = { wait: async () => ({ reports, running }) };
    const result = await waitAgentsTool.execute({}, { caps: { orchestration: { live } } } as unknown as ToolContext);
    expect(reports.map(r => r.handle)).toEqual(handles);
    expect(running).toEqual(handles.map(handle => "pending-" + handle));
    return result.data;
  };
  const ordered = await collect(["a1", "a2"]);
  expect(ordered).toMatchObject({ changedFiles: ["a1", "shared", "a2"] });
  expect(await collect(["a2", "a1"])).toEqual(ordered);
});
