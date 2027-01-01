import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";

vi.mock("vscode", () => ({ l10n: { t: (message: string) => message } }));

import { commandTitles, rowActions } from "./rowActions";
import { rowMark } from "./rowMark";

const manifest = JSON.parse(readFileSync(join(__dirname, "../../../package.json"), "utf8")) as { contributes: { commands: { command: string }[] } };
const ROW_KINDS = [
  "builderforceSession", "builderforceArchivedSession", "builderforceTask", "builderforceClosedTask", "builderforceArchivedTask",
  "bfMeeting", "builderforceDiagnostic", "localWork.project", "localWork.ticket",
];

describe("row actions", () => {
  it("regression: every kind of row keeps its commands, and each one is a declared command", () => {
    const declared = new Set(manifest.contributes.commands.map(({ command }) => command));
    for (const kind of ROW_KINDS) {
      const actions = rowActions(kind);
      expect(actions.length, kind).toBeGreaterThan(0);
      expect(actions.filter((id) => !declared.has(id)), kind).toEqual([]);
    }
  });

  it("offers nothing for an unknown kind, nor for an inherited name", () => {
    for (const kind of [undefined, "something", "constructor", "toString"]) expect(rowActions(kind)).toEqual([]);
  });

  it("names a command as the manifest does, without the product's name in front", () => {
    const title = commandTitles({ contributes: { commands: [
      { command: "a", title: "BuilderForce: Rename Session" }, { command: "b", title: { value: "BuilderForce：刷新" } }, { command: "c", title: "Open" },
    ] } });
    expect(["a", "b", "c", "unknown"].map(title)).toEqual(["Rename Session", "刷新", "Open", "unknown"]);
  });
});

describe("row marks", () => {
  it("words a state icon, passes an avatar through, and drops decoration", () => {
    expect(rowMark({ id: "loading~spin" } as never)).toEqual({ tone: "running", label: "Running" });
    expect(rowMark({ id: "comment-unresolved" } as never)).toMatchObject({ tone: "waiting" });
    expect(rowMark({ scheme: "data", toString: () => "data:image/svg+xml,x" } as never)).toEqual({ tone: "people", label: "", image: "data:image/svg+xml,x" });
    expect(rowMark({ scheme: "file" } as never)).toBeUndefined();
    expect(rowMark({ id: "rocket" } as never)).toBeUndefined();
    expect(rowMark(undefined)).toBeUndefined();
  });
});
