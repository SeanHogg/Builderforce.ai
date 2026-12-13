import { afterEach, expect, it, vi } from "vitest";
import { nativeStreamSimple } from "../builderforce/agent-loop/stream.js";
import { readSynapseEndpoint } from "../infra/synapse-endpoint.js";
import { configureSynapse } from "./auth-choice.apply.local.js";
import { createWizardPrompter } from "./test-wizard-helpers.js";

vi.mock("../infra/synapse-endpoint.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../infra/synapse-endpoint.js")>()),
  readSynapseEndpoint: vi.fn(),
}));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

it("discovers native models and streams using the current server announcement", async () => {
  vi.mocked(readSynapseEndpoint)
    .mockResolvedValueOnce({ baseUrl: "http://127.0.0.1:11435", token: "first" })
    .mockResolvedValueOnce({ baseUrl: "http://127.0.0.1:11436", token: "next" });
  const fetchMock = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ data: [{ id: "installed", owned_by: "bfi" }] }))
    .mockResolvedValueOnce(
      new Response('data: {"choices":[{"delta":{"content":"hello"}}]}\n\ndata: [DONE]\n\n'),
    );
  vi.stubGlobal("fetch", fetchMock);
  const prompter = createWizardPrompter({}, { defaultSelect: "installed" });
  const next = await configureSynapse({ config: {}, prompter });
  expect(next.modelRef).toBe("bfi-serve/installed");
  expect(fetchMock.mock.calls[0][0]).toBe("http://127.0.0.1:11435/v1/models");
  expect(JSON.stringify(next.config)).not.toContain("first");
  const provider = next.config.models!.providers!["bfi-serve"];
  const stream = await nativeStreamSimple(
    {
      ...provider.models[0],
      provider: "bfi-serve",
      api: "openai-completions",
      baseUrl: provider.baseUrl,
    },
    { messages: [] },
    { apiKey: "stale" },
  );
  const reply = await stream.result();
  expect(reply.content).toContainEqual({ type: "text", text: "hello" });
  const [url, init] = fetchMock.mock.calls[1];
  expect(url).toBe("http://127.0.0.1:11436/v1/chat/completions");
  expect(new Headers(init.headers).get("authorization")).toBe("Bearer next");
});

it("offers a native 4-bit pull when Synapse has not started", async () => {
  vi.mocked(readSynapseEndpoint).mockResolvedValue(null);
  const fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  const prompter = createWizardPrompter({}, { defaultSelect: "ternary-bonsai-1.7b-q4_k_m" });
  const next = await configureSynapse({ config: {}, prompter });
  expect(next.modelRef).toBe("bfi-serve/ternary-bonsai-1.7b-q4_k_m");
  expect(prompter.note).toHaveBeenCalledWith(
    "bfi pull Anonyme843/Ternary_Bonsai_1.7b_Multi-GGUF:Q4_K_M",
    expect.any(String),
  );
  expect(fetchMock).not.toHaveBeenCalled();
});
