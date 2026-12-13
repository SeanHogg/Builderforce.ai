import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { bindSessionClose } from "./sessionClose";

/** A native chat session ending releases what the run host kept for the chat (`BrainRunHost.chatDisposed`, the SOFT close), once. */
describe("bindSessionClose", () => {
  it("regression: a session disposed by the editor softly closes its chat on the run host, once", () => {
    const closer = { chatDisposed: vi.fn() };
    const dispose = bindSessionClose(closer, 12);
    expect(closer.chatDisposed).not.toHaveBeenCalled();
    dispose();
    dispose();
    expect(closer.chatDisposed).toHaveBeenCalledTimes(1);
    expect(closer.chatDisposed).toHaveBeenCalledWith(12);
  });

  it("regression: a cancelled content request is NOT a session close - the binding takes no token and closes nothing until dispose", () => {
    const closer = { chatDisposed: vi.fn() };
    // The content provider's token is passed nowhere: cancelling it cannot reach `chatDisposed`.
    expect(bindSessionClose.length).toBe(2);
    bindSessionClose(closer, 12);
    expect(closer.chatDisposed).not.toHaveBeenCalled();
  });

  it("regression: the content provider never hangs the session close on its cancellation token", () => {
    const source = readFileSync(join(__dirname, "chatSessions.ts"), "utf8");
    expect(source).not.toMatch(/onCancellationRequested/);
    expect(source).toMatch(/provideChatSessionContent: async \(resource: vscode\.Uri\) =>/);
  });

  it("a brand-new session with no chat id closes nothing", () => {
    const closer = { chatDisposed: vi.fn() };
    bindSessionClose(closer, undefined)();
    expect(closer.chatDisposed).not.toHaveBeenCalled();
  });
});
