import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

vi.mock("vscode", () => ({
  l10n: { t: (message: string) => message },
}));

import { PROJECT_TYPE_TEXT_KEYS, projectTypeText } from "./projectTypeText";

const bundleNames = ["", ".de", ".es", ".fr", ".zh-cn"];

describe("projectTypeText", () => {
  it("regression: the AI project types name the Model Studio, as the web's projectType.ai* keys do", () => {
    expect(projectTypeText("projectType.aiScratch.description")).toBe("Grow a new model that learns from your project, in the Model Studio.");
    expect(projectTypeText("projectType.aiExisting.description")).toBe("Pick a local or your own model, then fine-tune it in the Model Studio.");
    expect(projectTypeText("projectType.aiExisting.finetune")).toBe("Fine-tune in the Model Studio");
  });

  it("regression: the knowledge pack description matches the web's projectType.aiKnowledgePack.description, in every bundle", () => {
    const text = "Turn your code and documents into a dataset your model trains on.";
    expect(projectTypeText("projectType.aiKnowledgePack.description")).toBe(text);
    const web: Record<string, string> = { "": "en", ".de": "de", ".es": "es", ".fr": "fr", ".zh-cn": "zh" };
    for (const name of bundleNames) {
      const bundle = JSON.parse(readFileSync(join(__dirname, "..", "..", "l10n", `bundle.l10n${name}.json`), "utf8")) as Record<string, string>;
      const catalog = JSON.parse(readFileSync(join(__dirname, "..", "..", "..", "..", "frontend", "src", "i18n", "messages", `${web[name]}.json`), "utf8")) as {
        projectType: { aiKnowledgePack: { description: string } };
      };
      expect(bundle[text], `${name || "base"} bundle`).toBe(catalog.projectType.aiKnowledgePack.description);
      expect("Create a knowledge pack from your code, or load one you already have." in bundle).toBe(false);
      // The walkthrough step says the same sentence, followed by its command link.
      const nls = JSON.parse(readFileSync(join(__dirname, "..", "..", `package.nls${name}.json`), "utf8")) as Record<string, string>;
      const walkthrough = nls["walkthrough.aiProject.knowledgePack.description"]!;
      expect(walkthrough.split("\n")[0], `${name || "base"} package.nls`).toBe(catalog.projectType.aiKnowledgePack.description);
      expect(walkthrough).not.toContain("Create a knowledge pack from your code");
    }
  });

  it("resolves every registry key and the optimization walkthrough in each editor locale", () => {
    const extension = join(__dirname, "..", "..");
    const manifest = JSON.parse(readFileSync(join(extension, "package.json"), "utf8"));
    const guide = manifest.contributes.walkthroughs.find((g: { id: string }) => g.id === "builderforce.aiProject");
    const step = guide.steps.find((s: { id: string }) => s.id === "builderforce.aiProject.optimization");
    expect(step.title).toBe("%walkthrough.aiProject.optimization.title%");
    expect(step.description).toBe("%walkthrough.aiProject.optimization.description%");
    expect(readFileSync(join(extension, step.media.image), "utf8")).toContain("<svg");
    for (const name of bundleNames) {
      const bundle = JSON.parse(readFileSync(join(extension, "l10n", `bundle.l10n${name}.json`), "utf8")) as Record<string, string>;
      for (const key of PROJECT_TYPE_TEXT_KEYS) expect(bundle[projectTypeText(key)], `${name} ${key}`).toBeTruthy();
      const nls = JSON.parse(readFileSync(join(extension, `package.nls${name}.json`), "utf8")) as Record<string, string>;
      const label = bundle[projectTypeText("projectType.aiOptimization.label")];
      const description = bundle[projectTypeText("projectType.aiOptimization.description")];
      expect(nls["walkthrough.aiProject.optimization.title"]).toBe(label);
      expect(nls["walkthrough.aiProject.optimization.description"]).toBe(
        `${description}\n[${label}](command:builderforce.newAiProject?%5B%22ai-optimization%22%5D)`,
      );
      expect(nls[step.media.altText.slice(1, -1)]).toBeTruthy();
    }
  });

  it("returns an unknown key unchanged", () => {
    expect(projectTypeText("projectType.nope")).toBe("projectType.nope");
  });

  it("words every key", () => {
    for (const key of PROJECT_TYPE_TEXT_KEYS) expect(projectTypeText(key)).not.toBe(key);
  });

  it("regression: every bundle carries the reworded strings and none keeps the retired wording", () => {
    for (const name of bundleNames) {
      const bundle = JSON.parse(readFileSync(join(__dirname, "..", "..", "l10n", `bundle.l10n${name}.json`), "utf8")) as Record<string, string>;
      for (const key of [
        "Grow a new model that learns from your project, in the Model Studio.",
        "Pick a local or your own model, then fine-tune it in the Model Studio.",
        "Fine-tune in the Model Studio",
        "Model Studio",
        "Teach recordings are not available in this window.",
        "Nothing to save.",
      ]) {
        expect(bundle[key], `${name || "base"} bundle: ${key}`).toBeTruthy();
      }
      for (const stale of [
        "Grow a new BuilderForce model that learns from your project.",
        "Pick a local or your own model, then fine-tune it in the Finetune studio.",
        "Fine-tune in the studio",
        "Training your private model…",
      ]) {
        expect(stale in bundle, `${name || "base"} bundle still has: ${stale}`).toBe(false);
      }
    }
  });
});
