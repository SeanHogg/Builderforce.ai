import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";

vi.mock("vscode", () => ({ l10n: { t: (s: string) => s } }));

import { skillsLabels } from "./skillsViewLabels";

const root = path.resolve(__dirname, "..", "..");
const read = (...parts: string[]): string => readFileSync(path.join(root, ...parts), "utf8");
const skillsDir = path.join(root, "webview", "src", "skills");
const screens = readdirSync(skillsDir).filter((f) => /\.tsx?$/.test(f) && !f.endsWith(".test.ts"));
const source = screens.map((f) => readFileSync(path.join(skillsDir, f), "utf8")).join("\n");

describe("Skills page (the one bundled webview)", () => {
  // regression: the Skills view built its own <!DOCTYPE> shell and shipped its own inline stylesheet
  // instead of the ONE shell that loads the ONE stylesheet.
  it("regression: the page is part of the World's bundle, with no shell or stylesheet of its own", () => {
    const provider = read("src", "experience", "skillsPlace.ts");
    expect(provider).not.toMatch(/<!DOCTYPE|<style|<script|SKILLS_CSS/i);
    // The World draws the page, and the World's document is the one shared shell.
    expect(read("webview", "src", "visualization", "KnowledgePlace.tsx")).toContain("<SkillsScreen />");
    const world = read("src", "panels", "visualizationPanel.ts");
    expect(world).toContain("extends WebviewPanelBase<");
    expect(world).not.toMatch(/renderHtml\(|<!DOCTYPE/i);
    expect(read("src", "panels", "webviewShared.ts")).toContain("return renderWebviewHtml(webview, this.ctx");
    expect(readdirSync(path.join(root, "src", "experience")).filter((f) => /^skills(Client|ViewHtml|ViewStyles)/.test(f))).toEqual([]);
  });

  it("regression: the page's styles live in the shared sheet, scoped under .bf-skills and themed only by editor variables", () => {
    const sheet = read("webview", "src", "index.css");
    const start = sheet.indexOf("The Skills sidebar view");
    expect(start).toBeGreaterThan(-1);
    const block = sheet.slice(start);
    expect(block).toMatch(/var\(--vscode-/);
    expect(block).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/);
    for (const line of block.split("\n").filter((l) => /^[.][\w-]/.test(l))) expect(line.startsWith(".bf-skills")).toBe(true);
  });

  it("never builds markup from data", () => {
    expect(source).not.toMatch(/dangerouslySetInnerHTML|innerHTML|outerHTML|insertAdjacentHTML|document\.write/);
  });

  it("only reads labels the host sends", () => {
    const labels = skillsLabels();
    const used = new Set<string>();
    for (const m of source.matchAll(/\bL\.([A-Za-z]+)/g)) used.add(m[1]!);
    for (const m of source.matchAll(/fmt\(L, '([A-Za-z]+)'/g)) used.add(m[1]!);
    const missing = [...used].filter((k) => !(k in labels));
    expect(missing).toEqual([]);
    expect(used.size).toBeGreaterThan(30);
  });

  it("has a label for every run status and step outcome the page words dynamically", () => {
    const labels = skillsLabels();
    for (const s of ["Running", "Succeeded", "Failed", "Stopped", "Denied"]) expect(labels[`status${s}`]).toBeTruthy();
    for (const o of ["Ok", "Fallback", "Failed", "Approved", "Denied"]) expect(labels[`outcome${o}`]).toBeTruthy();
    for (const k of ["stepClick", "stepType", "stepKeys", "routineEvery", "routineDaily"]) expect(labels[k]).toBeTruthy();
  });
});
