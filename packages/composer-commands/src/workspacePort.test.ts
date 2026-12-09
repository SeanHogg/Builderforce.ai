import { describe, expect, it } from "vitest";
import { chooseFolder, inFolder, launchFollowUp, type ComposerWorkspacePort } from "./workspacePort";
import { writeRefusedMapper, WriteRefusedError, writeRefusedReply } from "./writeContainment";
import { fakeWorkspacePort, folderRef } from "./testing";

describe("inFolder (browser-safe path join)", () => {
  it("joins a POSIX folder with /", () => {
    expect(inFolder({ name: "app", path: "/work/app" }, "web/package.json")).toBe("/work/app/web/package.json");
    expect(inFolder({ name: "app", path: "/work/app/" }, ".builderforce/builderforce.json")).toBe("/work/app/.builderforce/builderforce.json");
  });

  it("keeps a Windows folder's own separator, as path.join would", () => {
    expect(inFolder({ name: "app", path: "C:\\work\\app" }, "web/package.json")).toBe("C:\\work\\app\\web\\package.json");
  });

  it("regression: a path with no segments is the folder itself, and the root keeps its slash", () => {
    expect(inFolder({ name: "app", path: "/work/app" }, "")).toBe("/work/app");
    expect(inFolder({ name: "root", path: "/" }, "a.txt")).toBe("/a.txt");
  });
});

describe("chooseFolder", () => {
  it("returns the only folder without asking, and asks when several are open", async () => {
    const one = fakeWorkspacePort([folderRef("a")]);
    expect(await chooseFolder(one, "pick")).toEqual(folderRef("a"));
    const two = fakeWorkspacePort([folderRef("a"), folderRef("b")]);
    two.picked = folderRef("b");
    expect(await chooseFolder(two, "pick")).toEqual(folderRef("b"));
  });
});

describe("launchFollowUp", () => {
  const text = { launchHint: "hint", launchRemote: (remote: string) => `remote ${remote}` };
  const port = (remote?: string): Pick<ComposerWorkspacePort, "remoteName"> => ({ remoteName: () => remote });

  it("hints /launch with its action on a local host", () => {
    expect(launchFollowUp(port(), text)).toEqual({ line: "hint", actions: [{ label: "/launch", command: "/launch" }] });
  });

  it("says why not in a remote host", () => {
    expect(launchFollowUp(port("wsl"), text)).toEqual({ line: "remote wsl" });
  });

  it("regression: offerLaunch false answers nothing, remote or not", () => {
    expect(launchFollowUp(port(), text, false)).toEqual({});
    expect(launchFollowUp(port("wsl"), text, false)).toEqual({});
  });
});

describe("write refusals", () => {
  const text = { writeRefused: (paths: readonly string[]) => `refused: ${paths.join(", ")}` };

  it("words the refused paths", () => {
    expect(writeRefusedReply(text, [{ file: "/a", reason: "symlink" }, { file: "/b", reason: "outside-folder" }])).toEqual({
      kind: "text", tone: "error", lines: ["refused: /a, /b"],
    });
  });

  it("regression: the ONE mapping every host passes words a WriteRefusedError and leaves other errors alone", () => {
    const mapError = writeRefusedMapper(text);
    expect(mapError(new WriteRefusedError([{ file: "/a", reason: "symlink" }]), "manifest")).toEqual({
      kind: "text", tone: "error", lines: ["refused: /a"],
    });
    expect(mapError(new Error("boom"), "manifest")).toBeUndefined();
    expect(mapError("not an error", "manifest")).toBeUndefined();
  });
});
