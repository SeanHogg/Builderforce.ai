import { readFileSync } from "node:fs";
import { join } from "node:path";
import { firstRunSteps, projectTypeById } from "@builderforce/ide-templates/project-types";
import { describe, expect, it, vi } from "vitest";
import { projectTypeText } from "./projectTypeText";

vi.mock("vscode", () => ({ l10n: { t: (message: string) => message } }));

const extension = join(__dirname, "..", "..");
const locales = { en: "", de: ".de", es: ".es", fr: ".fr", zh: ".zh-cn" };

describe("Model Studio optimization starter", () => {
  const type = projectTypeById("ai-optimization")!;

  it("opens the optimize tab directly in BuilderForce Desktop and on the web", () => {
    expect(firstRunSteps(type)).toEqual([
      { kind: "command", command: "builderforce.openModelStudio", args: { tab: "optimize" } },
    ]);
    expect(type.canvasStarter).toMatchObject({
      kind: "modelStudio", href: "/create/new?starter=ai-optimization", tab: "optimize",
    });
  });

  it.each(Object.entries(locales))("aligns both training choices and the walkthrough in %s", (locale, suffix) => {
    const path = join(extension, "..", "..", "frontend", "src", "i18n", "messages", `${locale}.json`);
    const catalog = JSON.parse(readFileSync(path, "utf8"));
    const { label, description } = catalog.projectType.aiOptimization;
    const { browser, notebook } = catalog.modelStudio.container;
    expect([browser, notebook]).toEqual(["BuilderForce Runtime", "Notebook"]);
    expect(description).toContain(browser);
    expect(description).toContain(notebook);
    const bundle = JSON.parse(readFileSync(join(extension, "l10n", `bundle.l10n${suffix}.json`), "utf8"));
    expect(bundle[projectTypeText(type.labelKey)]).toBe(label);
    expect(bundle[projectTypeText(type.descriptionKey)]).toBe(description);
    const nls = JSON.parse(readFileSync(join(extension, `package.nls${suffix}.json`), "utf8"));
    expect(nls["walkthrough.aiProject.optimization.title"]).toBe(label);
    expect(nls["walkthrough.aiProject.optimization.description"]).toBe(
      `${description}\n[${label}](command:builderforce.newAiProject?%5B%22ai-optimization%22%5D)`,
    );
  });
});
