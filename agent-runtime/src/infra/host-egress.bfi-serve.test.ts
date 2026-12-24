import { describe, expect, it } from "vitest";

import { rejectEgressTarget, resolveBfiServeOrigin } from "./host-egress.js";

/**
 * This machine's own `bfi serve` (the `bfi-serve` BYO runtime) is the third local carve-out
 * from "https + static allowlist": its loopback origin comes from the host's discovery file,
 * and only the one OpenAI-compatible path is reachable on it — exactly the rule Ollama and
 * FreeToken already follow.
 */

const ORIGIN = "http://127.0.0.1:11435";

describe("bfi serve egress carve-out", () => {
  it("allows the announced origin on the chat-completions path", () => {
    expect(rejectEgressTarget(`${ORIGIN}/v1/chat/completions`, { allowedBfiServeOrigin: ORIGIN })).toBeNull();
  });

  it("regression: refuses every other path on the announced origin", () => {
    for (const path of ["/v1/models", "/api/chat", "/", "/v1/chat/completions/extra"]) {
      expect(rejectEgressTarget(`${ORIGIN}${path}`, { allowedBfiServeOrigin: ORIGIN })).not.toBeNull();
    }
  });

  it("regression: refuses another port, and the origin when nothing was announced", () => {
    expect(rejectEgressTarget("http://127.0.0.1:11436/v1/chat/completions", { allowedBfiServeOrigin: ORIGIN })).not.toBeNull();
    expect(rejectEgressTarget(`${ORIGIN}/v1/chat/completions`)).not.toBeNull();
  });

  it("does not widen the Ollama or FreeToken carve-outs", () => {
    expect(rejectEgressTarget(`${ORIGIN}/api/chat`, { allowedBfiServeOrigin: ORIGIN })).not.toBeNull();
  });
});

describe("resolveBfiServeOrigin", () => {
  it("returns what the discovery resolver reads", async () => {
    await expect(resolveBfiServeOrigin(async () => ORIGIN)).resolves.toBe(ORIGIN);
  });

  it("is undefined with no resolver or no running server", async () => {
    await expect(resolveBfiServeOrigin(undefined)).resolves.toBeUndefined();
    await expect(resolveBfiServeOrigin(async () => undefined)).resolves.toBeUndefined();
  });

  it("regression: a failed discovery read is reported and closes the door instead of throwing", async () => {
    await expect(resolveBfiServeOrigin(async () => { throw new Error("EACCES"); })).resolves.toBeUndefined();
  });
});
