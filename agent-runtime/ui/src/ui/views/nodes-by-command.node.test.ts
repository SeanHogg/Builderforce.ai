import { describe, expect, it } from "vitest";
import { listNodesSupporting } from "./nodes-by-command.ts";

const nodes = [
  { nodeId: " z1 ", commands: ["system.run"] },
  { nodeId: "a1", displayName: " Mac ", commands: ["system.execApprovals.set"] },
  { nodeId: "b1", displayName: "b1", commands: ["system.run", "system.execApprovals.get"] },
  { nodeId: "", commands: ["system.run"] },
  { nodeId: "c1" },
];

describe("listNodesSupporting", () => {
  it("regression: lists exec nodes by system.run", () => {
    expect(listNodesSupporting(nodes, ["system.run"])).toEqual([
      { id: "b1", label: "b1" },
      { id: "z1", label: "z1" },
    ]);
  });

  it("regression: lists approval nodes by either approvals command", () => {
    expect(
      listNodesSupporting(nodes, ["system.execApprovals.get", "system.execApprovals.set"]),
    ).toEqual([
      { id: "b1", label: "b1" },
      { id: "a1", label: "Mac · a1" },
    ]);
  });
});
