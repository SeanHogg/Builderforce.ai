import { describe, expect, it } from "vitest";
import { HOST_MESSAGES, MODEL_STUDIO_HOST_MESSAGES } from "./bridgeProtocol";

describe("bridgeProtocol: Model Studio messages", () => {
  it("names the local-evaluation request once, in the Model Studio slice of the host vocabulary", () => {
    // The webview's `request('modelStudio.localEval', …)` compiles only against this union, and the
    // panel's `case` answers only a name here — the two cannot drift (see `bridgeProtocol.ts`).
    expect(MODEL_STUDIO_HOST_MESSAGES.filter((type) => type === "modelStudio.localEval")).toHaveLength(1);
    expect(HOST_MESSAGES.filter((type) => type === "modelStudio.localEval")).toHaveLength(1);
  });
});
