import * as path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { composeKit } from "@builderforce/ide-templates/kits";

// The real kits, spied on so one test can add a file under an ignored folder.
vi.mock("@builderforce/ide-templates/kits", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@builderforce/ide-templates/kits")>();
  return { ...actual, composeKit: vi.fn(actual.composeKit) };
});

vi.mock("vscode", () => ({
  l10n: { t: (message: string, ...args: unknown[]) => message.replace(/\{(\d+)\}/g, (_, index: string) => String(args[Number(index)])) },
}));

import { composerCommandText } from "./labels";
import { starterKitExecutor } from "@builderforce/composer-commands";
import { fakeWorkspacePort, folderRef } from "@builderforce/composer-commands/testing";

const app = folderRef("app");
const kitFiles = Object.keys(composeKit("react-node", ["postgres"]).files);
const at = (relative: string) => path.join(app.path, ...relative.split("/"));
/** A kit's manifest lives in `.builderforce/`, never at the folder root. */
const MANIFEST = ".builderforce/builderforce.json";

function run(port: ReturnType<typeof fakeWorkspacePort>, args: Record<string, string | string[]> = { kit: "react-node", with: ["postgres"] }) {
  return starterKitExecutor({ port, text: composerCommandText() })(args);
}

describe("/starter-kit", () => {
  it("writes every file of the kit into an empty folder without asking", async () => {
    const port = fakeWorkspacePort([app], { [at(".git/HEAD")]: "ref" });
    const reply = await run(port);
    expect(port.asked).toEqual([]);
    for (const file of kitFiles) expect(port.files.has(at(file)), file).toBe(true);
    expect(port.files.has(at(MANIFEST))).toBe(true);
    expect(port.files.has(at("builderforce.json"))).toBe(false);
    expect(reply).toMatchObject({ kind: "text", tone: "info", actions: [{ command: "/launch" }] });
    expect(reply.kind === "text" ? reply.lines[0] : "").toBe(`Wrote the react-node starter kit: ${kitFiles.length} files into app.`);
  });

  it("asks before writing into a folder that is not empty", async () => {
    const port = fakeWorkspacePort([app], { [at("notes.txt")]: "mine" });
    await run(port);
    expect(port.asked).toHaveLength(1);
    expect(port.asked[0]!.approve).toBe("Write files");
    expect(port.files.get(at("notes.txt"))).toBe("mine");
    expect(port.files.has(at(MANIFEST))).toBe(true);
  });

  it("regression: writes without asking into a folder holding only .builderforce (with .git / .vscode)", async () => {
    const port = fakeWorkspacePort([app], {
      [at(".builderforce/symbols.json")]: "{}",
      [at(".git/HEAD")]: "ref",
      [at(".vscode/settings.json")]: "{}",
    });
    const reply = await run(port);
    expect(port.asked).toEqual([]);
    for (const file of kitFiles) expect(port.files.has(at(file)), file).toBe(true);
    expect(reply).toMatchObject({ kind: "text", tone: "info" });
  });

  it("regression: asks before overwriting a kit file inside an ignored folder, though the folder looks empty", async () => {
    // A kit that writes into an ignored folder (no shipped kit does yet): only ignored entries exist,
    // so the folder counts as empty — the existing `.vscode/extensions.json` must still be a named conflict.
    const real = composeKit("react-node", ["postgres"]);
    vi.mocked(composeKit).mockReturnValueOnce({ ...real, files: { ...real.files, ".vscode/extensions.json": "{\"recommendations\":[]}" } });
    const port = fakeWorkspacePort([app], {
      [at(".builderforce/symbols.json")]: "{}",
      [at(".vscode/extensions.json")]: "mine",
    });
    port.approve = false;
    await run(port);
    expect(port.asked).toHaveLength(1);
    expect(port.asked[0]!.approve).toBe("Overwrite and write");
    expect(port.asked[0]!.message).toContain(".vscode/extensions.json");
    expect(port.files.get(at(".vscode/extensions.json"))).toBe("mine");
  });

  it.each(["builderforce.json", "bfwc.app.json"])("names a legacy root %s in the approval and the reply: the kit's manifest supersedes it", async (legacy) => {
    const port = fakeWorkspacePort([app], { [at(legacy)]: "{\"old\":true}" });
    const text = composerCommandText();
    const reply = await run(port);
    const superseded = text.kitSupersedesLegacy(legacy, MANIFEST);
    expect(port.asked).toHaveLength(1);
    expect(port.asked[0]!.message).toBe(`${text.kitNonEmpty("app", kitFiles.length)} ${superseded}`);
    expect(port.files.get(at(legacy))).toBe("{\"old\":true}");
    expect(reply.kind === "text" ? reply.lines : []).toContain(superseded);
  });

  it("says nothing about a legacy manifest when the folder has none", async () => {
    const port = fakeWorkspacePort([app], { [at("notes.txt")]: "mine" });
    await run(port);
    expect(port.asked[0]!.message).toBe(composerCommandText().kitNonEmpty("app", kitFiles.length));
  });

  it("writes nothing when the approval is declined", async () => {
    const port = fakeWorkspacePort([app], { [at("notes.txt")]: "mine" });
    port.approve = false;
    const reply = await run(port);
    expect([...port.files.keys()]).toEqual([at("notes.txt")]);
    expect(reply.kind === "text" ? reply.lines[0] : "").toContain("was not approved");
  });

  it("names the files it would overwrite, and keeps them when declined — an existing .builderforce/builderforce.json included, though .builderforce/ alone looks empty", async () => {
    const port = fakeWorkspacePort([app], { [at(MANIFEST)]: "{\"mine\":true}" });
    port.approve = false;
    await run(port);
    expect(port.asked[0]!.approve).toBe("Overwrite and write");
    expect(port.asked[0]!.message).toContain(MANIFEST);
    expect(port.files.get(at(MANIFEST))).toBe("{\"mine\":true}");
  });

  it("regression: a services-less kit that replaces the app's manifest says so in the approval, and how to keep the services", async () => {
    const port = fakeWorkspacePort([app], { [at(MANIFEST)]: "{\"services\":{\"web\":{}}}" });
    port.approve = false;
    await run(port, { kit: "agents" });
    const text = composerCommandText();
    expect(port.asked).toHaveLength(1);
    expect(port.asked[0]!.message).toContain(text.kitReplacesServices);
    expect(text.kitReplacesServices).toContain("add an agent team");
    expect(port.files.get(at(MANIFEST))).toBe("{\"services\":{\"web\":{}}}");
  });

  it("does not add the services line for a kit that declares services, or when the manifest is not replaced", async () => {
    const withServices = fakeWorkspacePort([app], { [at(MANIFEST)]: "{\"mine\":true}" });
    withServices.approve = false;
    await run(withServices);
    expect(withServices.asked[0]!.message).not.toContain(composerCommandText().kitReplacesServices);
    const noManifest = fakeWorkspacePort([app], { [at("notes.txt")]: "mine" });
    noManifest.approve = false;
    await run(noManifest, { kit: "agents" });
    expect(noManifest.asked[0]!.message).not.toContain(composerCommandText().kitReplacesServices);
  });

  it("writes NOTHING, and names the path, when one kit path is refused (a symbolic link)", async () => {
    const port = fakeWorkspacePort([app]);
    port.refused.add(at(MANIFEST));
    const reply = await run(port);
    expect(port.files.size).toBe(0);
    expect(port.asked).toEqual([]);
    expect(reply).toMatchObject({ kind: "text", tone: "error" });
    expect(reply.kind === "text" ? reply.lines : []).toEqual([composerCommandText().writeRefused([at(MANIFEST)])]);
  });

  it("names the file and every file already written when a write is refused partway", async () => {
    const port = fakeWorkspacePort([app]);
    const third = kitFiles[2]!;
    // Passes the up-front check, then refused at write time (the folder changed in between).
    port.checkWrites = async () => [];
    port.refused.add(at(third));
    const reply = await run(port);
    const text = composerCommandText();
    expect(reply).toMatchObject({ kind: "text", tone: "error" });
    expect(reply.kind === "text" ? reply.lines : []).toEqual([text.kitStopped(third, text.writeRefusedReason, kitFiles.slice(0, 2))]);
    expect([...port.files.keys()].sort()).toEqual(kitFiles.slice(0, 2).map(at).sort());
  });

  it("offers no /launch in a remote extension host, and says why", async () => {
    const port = fakeWorkspacePort([app]);
    port.remote = "wsl";
    const reply = await run(port);
    expect(reply.kind === "text" ? reply.actions : "no reply").toBeUndefined();
    expect(reply.kind === "text" ? reply.lines : []).toContain(composerCommandText().launchRemote("wsl"));
    expect(reply.kind === "text" ? reply.lines : []).not.toContain(composerCommandText().launchHint);
  });

  it("writes nothing when the kit has issues", async () => {
    const port = fakeWorkspacePort([app]);
    const reply = await run(port, { kit: "no-such-kit" });
    expect(port.files.size).toBe(0);
    expect(reply).toMatchObject({ kind: "text", tone: "error" });
    // Worded from the issue's code + params through l10n (the mocked `t` returns the English key filled in).
    expect(reply.kind === "text" ? reply.lines.slice(1) : []).toEqual(composeKit("no-such-kit").issues.map((issue) => issue.message));
  });

  it("asks which folder when several are open, and does nothing when none is picked", async () => {
    const port = fakeWorkspacePort([app, folderRef("other")]);
    const reply = await run(port);
    expect(port.files.size).toBe(0);
    expect(reply.kind === "text" ? reply.lines[0] : "").toContain("No folder was chosen");
    port.picked = app;
    await run(port);
    expect(port.files.has(at(MANIFEST))).toBe(true);
  });
});

describe("/starter-kit — idempotent and retryable (F6)", () => {
  const kit = composeKit("react-node", ["postgres"]);
  const installed = () => Object.fromEntries(Object.entries(kit.files).map(([file, content]) => [at(file), content]));

  it("regression: files identical to the kit's are not a conflict — no question, only the missing ones written", async () => {
    const [first, ...rest] = kitFiles;
    const port = fakeWorkspacePort([app], { [at(first!)]: kit.files[first!]! });
    const reply = await run(port);
    expect(port.asked).toEqual([]);
    for (const file of rest) expect(port.files.get(at(file)), file).toBe(kit.files[file]);
    expect(reply.kind === "text" ? reply.lines[0] : "").toBe(`Wrote the react-node starter kit: ${rest.length} files into app.`);
  });

  it("regression: a repeat install writes nothing and says it is already installed", async () => {
    const port = fakeWorkspacePort([app], installed());
    const writes: string[] = [];
    const write = port.writeText;
    port.writeText = async (file, text) => { writes.push(file); await write(file, text); };
    const reply = await run(port);
    expect(writes).toEqual([]);
    expect(port.asked).toEqual([]);
    expect(reply).toMatchObject({ kind: "text", tone: "info" });
    expect(reply.kind === "text" ? reply.lines : []).toEqual([composerCommandText().kitAlreadyInstalled("react-node", "app")]);
    expect(reply.kind === "text" ? reply.lines[0] : "").toContain("already installed");
  });

  it("regression: a file that differs is still a conflict, named in the question, while the identical ones are not", async () => {
    const [same, different] = kitFiles;
    const port = fakeWorkspacePort([app], { [at(same!)]: kit.files[same!]!, [at(different!)]: "mine" });
    port.approve = false;
    await run(port);
    expect(port.asked[0]!.message).toContain(different!);
    expect(port.asked[0]!.message).not.toContain(`${same!},`);
    expect(port.files.get(at(different!))).toBe("mine");
  });

  it("regression: a partial failure offers the same command again, and running it completes the rest without a question", async () => {
    const port = fakeWorkspacePort([app]);
    const third = kitFiles[2]!;
    const check = port.checkWrites;
    port.checkWrites = async () => [];
    port.refused.add(at(third));
    const stopped = await run(port);
    expect(stopped).toMatchObject({ kind: "text", tone: "error", actions: [{ label: composerCommandText().kitRetry, command: "/starter-kit react-node --with postgres" }] });

    port.checkWrites = check;
    port.refused.clear();
    const retried = await run(port);
    expect(port.asked).toEqual([]);
    for (const file of kitFiles) expect(port.files.get(at(file)), file).toBe(kit.files[file]);
    expect(retried.kind === "text" ? retried.lines[0] : "").toBe(`Wrote the react-node starter kit: ${kitFiles.length - 2} files into app.`);
  });

  it("regression: the retry action carries no --with when the kit has no extras", async () => {
    const port = fakeWorkspacePort([app]);
    port.checkWrites = async () => [];
    const files = Object.keys(composeKit("react-node").files);
    port.refused.add(at(files[1]!));
    const reply = await run(port, { kit: "react-node" });
    expect(reply).toMatchObject({ actions: [{ command: "/starter-kit react-node" }] });
  });

  it("writes a standalone agent kit with no frontend", async () => {
    const port = fakeWorkspacePort([app]);
    const reply = await run(port, { kit: "growth-workforce" });
    expect(reply).toMatchObject({ kind: "text", tone: "info" });
    expect(port.files.has(at(MANIFEST))).toBe(true);
    expect(port.files.has(at("agents/executive.md"))).toBe(true);
    expect([...port.files.keys()].some((file) => file.startsWith(at("web")))).toBe(false);
  });
});
