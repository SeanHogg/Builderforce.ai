import { describe, expect, it, vi } from "vitest";
import { fakeWorkspacePort, folderRef } from "./testing";
import { starterKitExecutor, type StarterKitText } from "./starterKit";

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
  launchHint: "run /launch",
  launchRemote: (remote) => `remote ${remote}`,
};

const app = folderRef("app");

async function run(offerLaunch?: boolean, remote?: string) {
  const port = fakeWorkspacePort([app]);
  if (remote) port.remote = remote;
  const executor = starterKitExecutor({ port, text, ...(offerLaunch === undefined ? {} : { offerLaunch }) });
  const reply = await executor({ kit: "react-node" });
  if (reply.kind !== "text") throw new Error("expected a text reply");
  return { reply, port };
}

describe("starterKitExecutor: the /launch follow-up", () => {
  it("offers the /launch hint and its follow-up button by default (VS Code)", async () => {
    const { reply } = await run();
    expect(reply.tone).toBe("info");
    expect(reply.lines).toContain("run /launch");
    expect(reply.actions).toEqual([{ label: "/launch", command: "/launch" }]);
  });

  it("regression: a host with no /launch (offerLaunch: false) ends the reply with neither the hint nor the button", async () => {
    const { reply, port } = await run(false);
    expect(reply.lines).not.toContain("run /launch");
    expect(reply.actions).toBeUndefined();
    // The kit itself was still written.
    expect(port.files.size).toBeGreaterThan(0);
  });

  it("in a remote host says why /launch cannot run, with no button", async () => {
    const { reply } = await run(true, "ssh-remote");
    expect(reply.lines).toContain("remote ssh-remote");
    expect(reply.actions).toBeUndefined();
  });
});

describe("starterKitExecutor: onWritten", () => {
  it("adds the host's lines after a kit was written, before the /launch follow-up", async () => {
    const port = fakeWorkspacePort([app]);
    const onWritten = vi.fn(async () => ["restarted the run"]);
    const reply = await starterKitExecutor({ port, text, onWritten })({ kit: "react-node" });
    if (reply.kind !== "text") throw new Error("expected a text reply");
    expect(onWritten).toHaveBeenCalledTimes(1);
    expect(reply.lines.slice(-2)).toEqual(["restarted the run", "run /launch"]);
  });

  it("is not called when nothing was written (the kit is already installed)", async () => {
    const port = fakeWorkspacePort([app]);
    await starterKitExecutor({ port, text })({ kit: "react-node" });
    const onWritten = vi.fn(async () => ["x"]);
    await starterKitExecutor({ port, text, onWritten })({ kit: "react-node" });
    expect(onWritten).not.toHaveBeenCalled();
  });
});
