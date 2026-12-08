import * as path from "node:path";
import { describe, expect, it } from "vitest";
import { classifyKitFiles, UNREADABLE } from "./kitFiles";
import { fakeWorkspacePort, folderRef } from "./testWorkspacePort";

const app = folderRef("app");
const at = (relative: string) => path.join(app.path, ...relative.split("/"));

describe("classifyKitFiles", () => {
  it("sorts the kit's files into to-write, identical and conflicting", async () => {
    const port = fakeWorkspacePort([app], { [at("a.txt")]: "same", [at("b.txt")]: "mine" });
    const classes = await classifyKitFiles(port, app, { "a.txt": "same", "b.txt": "kit", "c.txt": "new" });
    expect(classes.identical).toEqual(["a.txt"]);
    expect(classes.conflicts).toEqual(["b.txt"]);
    expect(classes.todo).toEqual(["b.txt", "c.txt"]);
  });

  it("regression: an identical file is not a conflict and is not rewritten", async () => {
    const port = fakeWorkspacePort([app], { [at("a.txt")]: "same" });
    expect(await classifyKitFiles(port, app, { "a.txt": "same" })).toEqual({ todo: [], identical: ["a.txt"], conflicts: [] });
  });

  it("an entry that cannot be read as text conflicts", async () => {
    const port = fakeWorkspacePort([app], { [at("a.txt")]: "x" });
    port.readText = async () => undefined;
    const classes = await classifyKitFiles(port, app, { "a.txt": UNREADABLE + "no" });
    expect(classes.conflicts).toEqual(["a.txt"]);
  });
});
