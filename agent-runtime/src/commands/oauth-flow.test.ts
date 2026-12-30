import { describe, expect, it, vi } from "vitest";
import { createVpsAwareOAuthHandlers } from "./oauth-flow.js";

type Params = Parameters<typeof createVpsAwareOAuthHandlers>[0];

function handlers(isRemote: boolean, answer: string | undefined) {
  return createVpsAwareOAuthHandlers({
    isRemote,
    prompter: { text: vi.fn(async () => answer) } as unknown as Params["prompter"],
    runtime: { log: vi.fn(), error: vi.fn(), exit: vi.fn() } as unknown as Params["runtime"],
    spin: { update: vi.fn(), stop: vi.fn() },
    openUrl: vi.fn(async () => undefined),
    localBrowserMessage: "Complete sign-in in the browser",
  });
}

describe("createVpsAwareOAuthHandlers", () => {
  it("returns the pasted redirect URL on a remote host", async () => {
    const { onAuth, onPrompt } = handlers(true, "http://localhost/cb?code=1");
    await onAuth({ url: "https://auth.example" });
    await expect(onPrompt({ message: "Code" })).resolves.toBe("http://localhost/cb?code=1");
  });

  it('regression: a missing answer is never passed on as the code "undefined"', async () => {
    const remote = handlers(true, undefined);
    await remote.onAuth({ url: "https://auth.example" });
    await expect(remote.onPrompt({ message: "Code" })).resolves.toBe("");
    await expect(handlers(false, undefined).onPrompt({ message: "Code" })).resolves.toBe("");
  });
});
