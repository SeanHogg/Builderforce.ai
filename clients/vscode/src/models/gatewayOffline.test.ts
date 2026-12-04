import { describe, expect, it, vi } from "vitest";

vi.mock("vscode", () => ({
  l10n: { t: (message: string, ...args: unknown[]) => message.replace(/\{(\d+)\}/g, (_m, i: string) => String(args[Number(i)])) },
}));

import type { BrainStreamFn } from "@seanhogg/builderforce-brain-embedded";
import { failGatewayWhenUnreachable, gatewayOfflineError } from "./gatewayOffline";

const call = (stream: BrainStreamFn, model?: string) => stream({ messages: [], ...(model ? { model } : {}) } as never, undefined);

describe("gatewayOfflineError", () => {
  it("names the model and a model that works without BuilderForce", () => {
    expect(gatewayOfflineError("gpt-5", "local/kimi-code/kimi-for-coding").message).toBe(
      "BuilderForce can't be reached, so gpt-5 can't run right now. Pick a model that works without BuilderForce, such as local/kimi-code/kimi-for-coding.",
    );
  });

  it("without a configured alternative it names the kinds of model that work", () => {
    const message = gatewayOfflineError(undefined, undefined).message;
    expect(message).toContain("automatic model routing can't run right now");
    expect(message).toContain("one that runs on this machine");
  });
});

describe("failGatewayWhenUnreachable", () => {
  it("regression: a gateway-only model offline fails with the localized message, not 'fetch failed'", async () => {
    const stream: BrainStreamFn = async () => { throw new TypeError("fetch failed"); };
    const wrapped = failGatewayWhenUnreachable(stream, { alternative: () => "local/kimi-code/kimi-for-coding" });
    const error = await call(wrapped, "gpt-5").catch((e: unknown) => e as Error);
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toContain("BuilderForce can't be reached, so gpt-5 can't run right now");
    expect((error as Error).message).toContain("local/kimi-code/kimi-for-coding");
    expect((error as Error).message).not.toContain("fetch failed");
    expect(((error as Error).cause as Error).message).toBe("fetch failed");
  });

  it("regression: a platform already known unreachable fails before the call is made", async () => {
    const stream = vi.fn<BrainStreamFn>();
    const wrapped = failGatewayWhenUnreachable(stream, { model: "gpt-5", alternative: () => undefined, knownUnreachable: () => true });
    await expect(call(wrapped)).rejects.toThrow("so gpt-5 can't run right now");
    expect(stream).not.toHaveBeenCalled();
  });

  it("passes a refusal (the platform answered) through untouched", async () => {
    const refused = Object.assign(new Error("forbidden"), { status: 403 });
    const wrapped = failGatewayWhenUnreachable(async () => { throw refused; }, { alternative: () => undefined });
    await expect(call(wrapped, "gpt-5")).rejects.toBe(refused);
  });

  it("passes a successful answer through", async () => {
    const result = { text: "ok" } as never;
    const wrapped = failGatewayWhenUnreachable(async () => result, { alternative: () => undefined });
    await expect(call(wrapped)).resolves.toBe(result);
  });
});
