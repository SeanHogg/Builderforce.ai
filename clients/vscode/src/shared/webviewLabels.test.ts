import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import * as vscode from "vscode";
import { authLabels } from "../auth/authLabels";
import { connectionsLabels } from "../auth/connectionsLabels";
import { connectionsPlaceLabels } from "../auth/connectionsPlaceLabels";
import { brainChatLabels } from "../brain/brainChatLabels";
import { chatSurfaceLabels } from "../chat/chatSurfaceLabels";
import { chatTicketsLabels } from "../chat/chatTicketsLabels";
import { buildEvermindLabels } from "../panels/evermindLabels";
import { buildProject360Labels } from "../panels/project360Labels";
import { buildProjectPageLabels } from "../panels/projectPageLabels";
import { prefetchLabels } from "../prefetch/prefetchLabels";
import { interruptedRunsLabels } from "../run/interruptedRunsLabels";
import { subagentLabels } from "../subagent/subagentLabels";
import { workStatusLabels } from "../workspace/workStatusLabels";
import { webviewLabels } from "./webviewLabels";

vi.mock("vscode", () => ({ l10n: { t: vi.fn((message: string) => message) } }));

describe("webviewLabels", () => {
  it("regression: translates on demand with the caller's placeholders and preserves literal brand names", () => {
    const translate = vi.mocked(vscode.l10n.t);
    translate.mockClear();
    const make = webviewLabels({ title: ["File {0}", "{name}"] }, { brand: "BuilderForce" });
    expect(translate).not.toHaveBeenCalled();
    const first = make();
    expect(translate).toHaveBeenCalledWith("File {0}", "{name}");
    expect(translate).not.toHaveBeenCalledWith("BuilderForce");
    first.brand = "edited";
    expect(make().brand).toBe("BuilderForce");
  });

  it("regression: every registered surface message resolves in every shipped locale", () => {
    const translate = vi.mocked(vscode.l10n.t);
    translate.mockClear();
    for (const labels of [
      authLabels, connectionsLabels, connectionsPlaceLabels, brainChatLabels, chatSurfaceLabels, chatTicketsLabels,
      buildEvermindLabels, buildProject360Labels, buildProjectPageLabels, prefetchLabels,
      interruptedRunsLabels, subagentLabels, workStatusLabels,
    ]) labels();
    const messages = new Set(translate.mock.calls.map(([message]) => String(message)));
    expect(messages.size).toBeGreaterThan(0);
    const dir = join(__dirname, "../../l10n");
    const catalogs = readdirSync(dir).filter((name) => /^bundle\.l10n(?:\.[^.]+)?\.json$/.test(name));
    expect(catalogs).toContain("bundle.l10n.json");
    for (const file of catalogs) {
      const translations = JSON.parse(readFileSync(join(dir, file), "utf8")) as Record<string, string>;
      expect([...messages].filter((message) => !translations[message]?.trim()), file).toEqual([]);
    }
  });
});
