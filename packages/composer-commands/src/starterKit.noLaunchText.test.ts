import { describe, expect, it } from "vitest";
import { fakeWorkspacePort, folderRef } from "./testing";
import { starterKitExecutor, type StarterKitText } from "./starterKit";
import { launchFollowUp } from "./workspacePort";

// A host with no `/launch` (the web) words neither launch sentence: the type must allow it with no cast.
const text: StarterKitText = {
  kitIssues: "issues",
  kitIssue: (issue) => String(issue.code),
  pickFolder: "pick",
  noFolderChosen: "none",
  writeRefused: (paths) => `refused ${paths.join(",")}`,
  writeRefusedReason: "refused",
  kitStopped: (file) => `stopped ${file}`,
  kitNonEmpty: () => "non-empty",
  kitConflicts: () => "conflicts",
  kitWrite: "write",
  kitOverwrite: "overwrite",
  kitDeclined: () => "declined",
  kitWritten: (kit, count) => `wrote ${kit} (${count})`,
  kitAlreadyInstalled: () => "already",
  kitRetry: "retry",
  kitSupersedesLegacy: () => "supersedes",
  kitReplacesServices: "replaces",
  services: (names) => `services: ${names.join(",")}`,
  resources: (names) => `resources: ${names.join(",")}`,
};

describe("starterKitExecutor with a host that words no /launch", () => {
  it("regression: ends the reply with neither a hint nor a button, even when launch is offered by default", async () => {
    const port = fakeWorkspacePort([folderRef("app")]);
    const reply = await starterKitExecutor({ port, text })({ kit: "react-node" });
    if (reply.kind !== "text") throw new Error("expected a text reply");
    expect(reply.tone).toBe("info");
    expect(reply.lines.some((line) => line.includes("/launch"))).toBe(false);
    expect(reply.actions).toBeUndefined();
    expect(port.files.size).toBeGreaterThan(0);
  });
});

describe("launchFollowUp with no launch text", () => {
  const port = (remote?: string) => ({ remoteName: () => remote });

  it("regression: answers nothing locally or remotely when the host worded no /launch", () => {
    expect(launchFollowUp(port(), {})).toEqual({});
    expect(launchFollowUp(port("wsl"), {})).toEqual({});
  });
});
