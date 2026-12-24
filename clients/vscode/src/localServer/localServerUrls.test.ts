import { describe, expect, it } from "vitest";
import { BFI_DEFAULT_PORT, localServerUrls, localServerUrlsClipboard } from "./localServerUrls";

describe("localServerUrls", () => {
  it("gives the /v1 root for OpenAI- and Anthropic-style tools and the bare root for Ollama-style tools", () => {
    expect(localServerUrls(11434)).toEqual({ openAi: "http://127.0.0.1:11434/v1", ollama: "http://127.0.0.1:11434" });
  });

  it("uses the port the server announced, not the default", () => {
    expect(localServerUrls(11437).openAi).toBe("http://127.0.0.1:11437/v1");
  });

  it("defaults to bfi's own port, 11434", () => {
    expect(BFI_DEFAULT_PORT).toBe(11434);
  });

  it("copies one labelled address per line", () => {
    expect(localServerUrlsClipboard(localServerUrls(11434), { openAi: "A", ollama: "B" })).toBe(
      "A: http://127.0.0.1:11434/v1\nB: http://127.0.0.1:11434\n",
    );
  });
});
