import { beforeEach, describe, expect, it, vi } from "vitest";

const showWarningMessage = vi.fn();
vi.mock("vscode", () => ({
  l10n: { t: (message: string, ...args: unknown[]) => message.replace(/\{(\d+)\}/g, (_m, i: string) => String(args[Number(i)])) },
  window: { showWarningMessage: (...args: unknown[]) => showWarningMessage(...args) },
}));
vi.mock("../host/hostLog", () => ({ hostLog: vi.fn() }));

import { confirmToolCall } from "./confirmToolCall";

beforeEach(() => {
  showWarningMessage.mockReset();
  showWarningMessage.mockResolvedValue("Apply");
});

/** The options the modal was opened with (the second argument). */
const optionsOfLastPrompt = (): { modal: boolean; detail?: string } => showWarningMessage.mock.calls.at(-1)?.[1];

describe("confirmToolCall: the modal's detail", () => {
  it("has no detail when the call carries neither a Auto reason nor evidence", async () => {
    await confirmToolCall({ label: "edit a.ts" });
    expect(optionsOfLastPrompt()).toEqual({ modal: true });
  });

  it("regression: the Auto reason is the detail for a destructive command that still asks", async () => {
    await confirmToolCall({ label: "run git reset --hard", autoPauseReason: "Auto is on, but this is destructive." });
    expect(optionsOfLastPrompt().detail).toBe("Auto is on, but this is destructive.");
  });

  it("the ship gate's evidence is the detail of a gated publish", async () => {
    await confirmToolCall({ label: "push", evidence: "tests passed" });
    expect(optionsOfLastPrompt().detail).toBe("Checks: tests passed");
  });

  it("regression: reason and evidence both show, the reason first, one per line", async () => {
    await confirmToolCall({ label: "push", autoPauseReason: "Auto is on, but this is destructive.", evidence: "tests passed" });
    expect(optionsOfLastPrompt().detail).toBe("Auto is on, but this is destructive.\nChecks: tests passed");
  });

  it("answers apply, skip or cancelled by the button pressed", async () => {
    showWarningMessage.mockResolvedValueOnce("Apply");
    expect(await confirmToolCall({ label: "x" })).toBe("apply");
    showWarningMessage.mockResolvedValueOnce("Skip");
    expect(await confirmToolCall({ label: "x" })).toBe("skip");
    showWarningMessage.mockResolvedValueOnce(undefined);
    expect(await confirmToolCall({ label: "x" })).toBe("cancelled");
  });
});
