import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

vi.mock("vscode", () => ({
  l10n: { t: (message: string, ...args: unknown[]) => message.replace(/\{(\d+)\}/g, (_m, i: string) => String(args[Number(i)] ?? "")) },
}));

import { inferenceModeLabels } from "./inferenceModeLabels";

const SENTENCE = "The base model {0} this adapter was trained on is not on this device, and it cannot be downloaded here. Install it, then try again.";
const WEB = { "": "en", ".de": "de", ".es": "es", ".fr": "fr", ".zh-cn": "zh" } as const;

describe("inferenceModeLabels — the chat error banner's adapter base labels", () => {
  it("regression: the VSIX passes adapterBaseMissingNoDownload with brain-ui's {model} token, never leaving it to the English default", () => {
    const labels = inferenceModeLabels();
    expect(labels["app.adapterBaseMissingNoDownload"]).toBe("The base model {model} this adapter was trained on is not on this device, and it cannot be downloaded here. Install it, then try again.");
    // The downloadable case keeps its own sentence.
    expect(labels["app.adapterBaseMissing"]).toContain("Download it to continue.");
  });

  it("regression: all inference mode labels match the web in every language", () => {
    const labels = Object.entries(inferenceModeLabels()).filter(([key]) => key.startsWith("app.inferenceMode"));
    expect(labels).toHaveLength(10);
    for (const [name, lang] of Object.entries(WEB)) {
      const bundle = JSON.parse(readFileSync(join(__dirname, "..", "..", "l10n", `bundle.l10n${name}.json`), "utf8"));
      const web = JSON.parse(readFileSync(join(__dirname, "..", "..", "..", "..", "frontend", "src", "i18n", "messages", `${lang}.json`), "utf8"));
      for (const [key, sentence] of labels) expect(bundle[sentence], lang + " " + key).toBe(web.chatInput[key.slice(4)]);
    }
  });

  it("regression: the sentence is one l10n string, worded as the web's chatError.adapterBaseMissingNoDownload in every bundle", () => {
    for (const [name, lang] of Object.entries(WEB)) {
      const bundle = JSON.parse(readFileSync(join(__dirname, "..", "..", "l10n", `bundle.l10n${name}.json`), "utf8")) as Record<string, string>;
      const web = readFileSync(join(__dirname, "..", "..", "..", "..", "frontend", "src", "i18n", "messages", `${lang}.json`), "utf8");
      const webText = /"adapterBaseMissingNoDownload":\s*"([^"]+)"/.exec(web)![1]!;
      expect(bundle[SENTENCE], `${name || "base"} bundle`).toBe(webText.replace("{model}", "{0}"));
      expect("{0} is not installed, and it cannot be downloaded here. Install it, then try again." in bundle).toBe(false);
    }
  });
});
