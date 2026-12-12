import { readFileSync } from "node:fs";
import * as path from "node:path";
import { describe, expect, it, vi } from "vitest";

vi.mock("vscode", () => ({
  l10n: { t: (s: string, ...args: unknown[]) => s.replace(/\{(\d+)\}/g, (_, i) => String(args[Number(i)])) },
}));
import { lintFailureText, type LintFailure } from "@builderforce/composer-commands";
import { projectLabel } from "./scanLintMessage";
import { scanText } from "./scanLabels";

/** The failure sentence for a project, as `/scan` words it (the shared `lintFailureText` over the editor's wording). */
const lintFailureMessage = (failure: LintFailure, workspace: string, project: string): string =>
  lintFailureText(scanText(), failure, projectLabel(workspace, project));

const workspace = path.join(path.sep, "ws");

describe("lintFailureMessage", () => {
  it("regression: every failure kind names the project folder relative to the workspace", () => {
    const project = path.join(workspace, "frontend");
    for (const failure of [{ kind: "missing" }, { kind: "timeout", seconds: 300 }, { kind: "failed", detail: "boom" }, { kind: "json" }] as const) {
      expect(lintFailureMessage(failure, workspace, project)).toContain("frontend");
    }
    expect(lintFailureMessage({ kind: "timeout", seconds: 300 }, workspace, project)).toBe("ESLint did not finish within 300 s in frontend.");
    expect(lintFailureMessage({ kind: "failed", detail: "exit code 2" }, workspace, project)).toBe("ESLint failed in frontend: exit code 2");
  });
  it("names the workspace root by its folder name", () => {
    expect(projectLabel(workspace, workspace)).toBe("ws");
    expect(projectLabel(path.sep, path.sep)).toBe(".");
    expect(lintFailureMessage({ kind: "missing" }, workspace, workspace)).toBe("ESLint is not installed for ws.");
  });
  it.each(["", ".de", ".es", ".fr", ".zh-cn"])("resolves its messages in %s", locale => {
    const source = readFileSync(new URL("./scanLintMessage.ts", import.meta.url), "utf8");
    const catalog = JSON.parse(readFileSync(new URL(`../../l10n/bundle.l10n${locale}.json`, import.meta.url), "utf8"));
    for (const match of source.matchAll(/l10n\.t\("([^"]+)"/g)) expect(catalog[match[1]!]).toBeTruthy();
  });
});
