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
        "Grow a new Evermind model that learns from your project.",
        "Pick a local or your own model, then fine-tune it in the Finetune studio.",
        "Fine-tune in the studio",
        "Training your private model…",
      ]) {
        expect(stale in bundle, `${name || "base"} bundle still has: ${stale}`).toBe(false);
      }
    }
  });
});
