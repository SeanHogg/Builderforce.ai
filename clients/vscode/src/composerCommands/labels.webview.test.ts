import { describe, expect, it, vi } from "vitest";

vi.mock("vscode", () => ({
  l10n: { t: (message: string, ...args: unknown[]) => message.replace(/\{(\d+)\}/g, (_, index: string) => String(args[Number(index)])) },
}));

import { composerCommandWebviewLabels } from "./labels";

describe("composerCommandWebviewLabels", () => {
  it("regression: carries the argument-values copy /help and the / menu draw (F1)", () => {
    const labels = composerCommandWebviewLabels();
    expect(labels["app.commandValues"]).toBe("{name} values:");
    expect(labels["app.commandOpenValue"]).toBe("or another value");
    expect(labels["app.commandOpenPath"]).toBe("or a file or folder path");
  });
});
